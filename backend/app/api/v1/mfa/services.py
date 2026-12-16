"""
MFA service layer implementing business logic for Multi-Factor Authentication.

Handles TOTP and email MFA setup, verification, recovery codes, and method management.
Depends on IMfaRepository (Dependency Inversion) and uses TotpService for TOTP operations.
"""

import hashlib
import logging
import secrets
import string
import time
from datetime import datetime, timezone

from fastapi import HTTPException, status
from jwt import PyJWTError

from app.api.v1.mfa.interfaces import IMfaRepository
from app.api.v1.mfa.totp_service import TotpService
from app.api.v1.users.interfaces import IUserRepository
from app.api.v1.users.repository import UserRepository
from app.api.v1.users.schemas import UserInDB
from app.core.security import (
    create_access_token,
    decode_mfa_temp_token,
    decrypt_totp_secret,
    encrypt_totp_secret,
    pwd_context,
)

logger = logging.getLogger(__name__)

# Constants
RECOVERY_CODE_COUNT = 8
RECOVERY_CODE_LENGTH = 10
EMAIL_CODE_EXPIRATION_SECONDS = 600  # 10 minutes
MAX_RESENDS = 3
RESEND_COOLDOWN_SECONDS = 60
# Wrong codes accepted per temporary MFA token before a new login is required
MAX_MFA_TOKEN_ATTEMPTS = 5


class MfaService:
    """Service class handling MFA business logic."""

    def __init__(
        self,
        repository: IMfaRepository,
        user_repository: IUserRepository | None = None,
    ):
        """
        Initialize MFA service with repository.

        All collaborators are injected for testability. When a collaborator
        is not provided, the production default is constructed so existing
        call sites keep working unchanged.

        Args:
            repository: MFA repository implementation
            user_repository: User repository implementation
                (defaults to UserRepository)
        """
        self.repository = repository
        self.user_repository = user_repository if user_repository is not None else UserRepository()

    # ------------------------------------------------------------------
    # Password confirmation
    # ------------------------------------------------------------------

    async def authorize_change(self, user: UserInDB, password: str | None) -> None:
        """Require the password for any MFA change on an account that has MFA on.

        The first activation needs no password, so accounts that only sign in
        with a provider can enable MFA.

        Args:
            user: The authenticated user.
            password: The password sent to confirm the change, if any.

        Raises:
            HTTPException 400: If the password is missing.
            HTTPException 403: If it is wrong, or the account has no password.
        """
        if user.mfa_enabled:
            await self._confirm_password(user, password)

    async def _confirm_password(self, user: UserInDB, password: str | None) -> None:
        """Raise unless ``password`` is the user's current password."""
        if password and await self.repository.verify_password(str(user.id), password):
            return
        if user.is_oauth_only:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Esta cuenta inicia sesión con un proveedor externo y no tiene contraseña. "
                    "Usa 'olvidé mi contraseña' para crear una y confirmar este cambio."
                ),
            )
        if not password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Confirma tu contraseña para cambiar la configuración MFA",
            )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Contraseña incorrecta",
        )

    # ------------------------------------------------------------------
    # TOTP setup & activation
    # ------------------------------------------------------------------

    async def setup_totp(self, user_id: str, email: str) -> dict:
        """Generate a TOTP secret and return QR code + secret key for setup.

        The encrypted secret is persisted in the user document so that the
        subsequent ``enable_totp`` call can retrieve it for verification.
        TOTP is **not** marked as enabled until the user verifies a code.

        Args:
            user_id: The user's ID.
            email: The user's email address (used in the QR URI).

        Returns:
            Dict with ``qr_code_base64`` and ``secret_key``.

        Raises:
            HTTPException 400: If TOTP is already active. Saving a new secret would
                replace the working one before the user proves they hold the new one.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if mfa_data and "totp" in mfa_data.get("mfa_methods", []):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La aplicación autenticadora ya está activa. Desactívala antes de configurar otra",
            )

        secret = TotpService.generate_secret()
        uri = TotpService.generate_qr_uri(secret, email)
        qr_base64 = TotpService.generate_qr_base64(uri)

        # Persist the encrypted secret so enable_totp can retrieve it later.
        # TOTP is NOT added to mfa_methods yet — that happens in enable_totp.
        encrypted_secret = encrypt_totp_secret(secret)
        await self.repository.save_pending_totp_secret(user_id, encrypted_secret)

        return {
            "qr_code_base64": qr_base64,
            "secret_key": secret,
        }

    async def enable_totp(
        self,
        user_id: str,
        code: str,
        secret: str,
        set_as_default: bool = True,
    ) -> dict:
        """Verify a TOTP code and activate TOTP MFA for the user.

        Args:
            user_id: The user's ID.
            code: 6-digit TOTP code from the authenticator app.
            secret: Plain-text TOTP secret (from the setup step).
            set_as_default: Whether to set TOTP as the default MFA method.

        Returns:
            Dict with ``recovery_codes`` list.

        Raises:
            HTTPException 400: If the TOTP code is invalid.
        """
        if not TotpService.verify_code(secret, code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Código TOTP inválido",
            )

        encrypted_secret = encrypt_totp_secret(secret)
        await self.repository.enable_totp(user_id, encrypted_secret)

        # Determine whether to set as default method
        mfa_data = await self.repository.get_mfa_data(user_id)
        is_first_method = (
            not mfa_data or len([m for m in mfa_data.get("mfa_methods", []) if m != "totp"]) == 0
        )
        if is_first_method or set_as_default:
            await self.repository.set_default_method(user_id, "totp")

        # Only generate recovery codes if user doesn't already have unused ones
        existing_codes = mfa_data.get("recovery_codes", []) if mfa_data else []
        has_unused_codes = any(
            not (entry.used if hasattr(entry, "used") else entry.get("used", False))
            for entry in existing_codes
        )

        if has_unused_codes:
            return {"recovery_codes": None}

        plain_codes, hashed_entries = self._generate_recovery_codes()
        await self.repository.save_recovery_codes(user_id, hashed_entries)

        return {"recovery_codes": plain_codes}

    # ------------------------------------------------------------------
    # Email MFA setup & activation
    # ------------------------------------------------------------------

    async def enable_email_mfa(self, user_id: str, email: str) -> dict:
        """Generate and store an email verification code for MFA activation.

        The caller (route layer) is responsible for sending the email with
        the returned plain-text code.

        Args:
            user_id: The user's ID.
            email: The user's email address.

        Returns:
            Dict with ``code`` (plain-text 6-digit code) for the route to send.
        """
        plain_code, hashed_code = self._generate_email_code()
        expires_at = time.time() + EMAIL_CODE_EXPIRATION_SECONDS

        await self.repository.save_email_code(user_id, hashed_code, expires_at)

        return {"code": plain_code}

    async def verify_email_activation(
        self,
        user_id: str,
        code: str,
        set_as_default: bool = True,
    ) -> dict:
        """Verify the email code and activate email MFA for the user.

        Args:
            user_id: The user's ID.
            code: 6-digit code the user received via email.
            set_as_default: Whether to set email as the default MFA method.

        Returns:
            Dict with ``recovery_codes`` list.

        Raises:
            HTTPException 400: If the code is invalid or expired.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if not mfa_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Datos MFA no encontrados",
            )

        stored_hash = mfa_data.get("email_mfa_code_hash")
        expires_at = mfa_data.get("email_mfa_code_expires")

        if not stored_hash or not expires_at:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No hay código de verificación pendiente",
            )

        if time.time() > expires_at:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El código de verificación ha expirado",
            )

        if not pwd_context.verify(code, stored_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Código de verificación inválido",
            )

        await self.repository.enable_email_mfa(user_id)

        # Refresh MFA data after enabling
        mfa_data = await self.repository.get_mfa_data(user_id)
        is_first_method = (
            not mfa_data or len([m for m in mfa_data.get("mfa_methods", []) if m != "email"]) == 0
        )
        if is_first_method or set_as_default:
            await self.repository.set_default_method(user_id, "email")

        # Only generate recovery codes if user doesn't already have unused ones
        existing_codes = mfa_data.get("recovery_codes", []) if mfa_data else []
        has_unused_codes = any(
            not (entry.used if hasattr(entry, "used") else entry.get("used", False))
            for entry in existing_codes
        )

        if has_unused_codes:
            return {"recovery_codes": None}

        plain_codes, hashed_entries = self._generate_recovery_codes()
        await self.repository.save_recovery_codes(user_id, hashed_entries)

        return {"recovery_codes": plain_codes}

    # ------------------------------------------------------------------
    # Disable MFA
    # ------------------------------------------------------------------

    async def disable_mfa(self, user: UserInDB, password: str, method: str) -> None:
        """Disable a specific MFA method after verifying the user's password.

        Args:
            user: The authenticated user.
            password: The user's current password for confirmation.
            method: MFA method to disable (``"email"`` or ``"totp"``).

        Raises:
            HTTPException 400: If the password is missing.
            HTTPException 403: If it is wrong, or the account has no password.
        """
        await self._confirm_password(user, password)
        await self.repository.disable_mfa(str(user.id), method)

    # ------------------------------------------------------------------
    # MFA code verification (login flow)
    # ------------------------------------------------------------------

    async def verify_mfa_code(self, user_id: str, code: str, mfa_method: str) -> bool:
        """Verify an MFA code for the given method.

        Args:
            user_id: The user's ID.
            code: The 6-digit code to verify.
            mfa_method: ``"totp"`` or ``"email"``.

        Returns:
            ``True`` if the code is valid, ``False`` otherwise.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if not mfa_data:
            return False

        if mfa_method == "totp":
            encrypted_secret = mfa_data.get("totp_secret_encrypted")
            if not encrypted_secret:
                return False
            try:
                secret = decrypt_totp_secret(encrypted_secret)
            except Exception:
                logger.exception("Failed to decrypt TOTP secret for user %s", user_id)
                return False
            return TotpService.verify_code(secret, code)

        if mfa_method == "email":
            stored_hash = mfa_data.get("email_mfa_code_hash")
            expires_at = mfa_data.get("email_mfa_code_expires")
            if not stored_hash or not expires_at:
                return False
            if time.time() > expires_at:
                return False
            return pwd_context.verify(code, stored_hash)

        return False

    # ------------------------------------------------------------------
    # Login-flow verification
    # ------------------------------------------------------------------

    async def verify_login_mfa(
        self,
        mfa_token: str,
        code: str,
        method: str | None,
        is_recovery_code: bool,
    ) -> dict:
        """Verify an MFA code during the login flow and issue a full token.

        Decodes the temporary MFA token, enforces the attempt limit,
        verifies the supplied code (TOTP, email, or recovery code) and
        returns a full access token on success.

        Args:
            mfa_token: Temporary MFA token issued at login.
            code: 6-digit code or recovery code provided by the user.
            method: Requested MFA method (falls back to the default
                method carried in the token).
            is_recovery_code: Whether ``code`` is a recovery code.

        Returns:
            Dict with ``access_token``, ``token_type`` and, when the last
            recovery code was consumed, ``recovery_warning``.

        Raises:
            HTTPException 400: If the requested method is not available.
            HTTPException 401: If the token or the MFA code is invalid.
            HTTPException 404: If the user does not exist.
        """
        # Decode the temporary MFA token
        try:
            payload = decode_mfa_temp_token(mfa_token)
        except PyJWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=(
                    "Token de verificación MFA inválido o expirado. " "Inicie sesión nuevamente"
                ),
            )

        email: str = payload.get("sub", "")
        available_methods: list[str] = payload.get("available_methods", [])

        # Get user from DB
        user = await self.user_repository.get_by_email(email)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado",
            )
        user_id = str(user.id)

        # Determine the method to use
        selected_method = method or payload.get("mfa_default_method")
        if not is_recovery_code and (
            selected_method is None or selected_method not in available_methods
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El método MFA solicitado no está activo",
            )

        from app.api.v1.users.audit_log import (
            EVENT_LOGIN_FAILED,
            EVENT_LOGIN_MFA_VERIFIED,
            EVENT_MFA_RECOVERY_USED,
            log_event,
        )

        # The token is a stateless JWT, so its use is tracked server side,
        # keyed by a hash of the token, and expires together with it. Each
        # verification reserves an attempt atomically *before* the code is
        # checked, so a burst of concurrent requests cannot exceed the limit,
        # and a token that already completed a sign-in is never accepted again.
        token_hash = hashlib.sha256(mfa_token.encode()).hexdigest()
        expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
        attempts, consumed = await self.repository.reserve_token_attempt(token_hash, expires_at)
        if consumed:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=(
                    "Token de verificación MFA inválido o expirado. " "Inicie sesión nuevamente"
                ),
            )
        if attempts > MAX_MFA_TOKEN_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Máximo de intentos alcanzado. Inicie sesión nuevamente",
            )

        recovery_warning = None

        if is_recovery_code:
            is_valid = await self.verify_recovery_code(user_id, code)
            if is_valid:
                # Check remaining recovery codes
                mfa_status = await self.get_mfa_status(user_id)
                remaining = mfa_status.get("recovery_codes_remaining", 0)
                if remaining == 0:
                    recovery_warning = (
                        "Has utilizado tu último código de recuperación. "
                        "Te recomendamos generar nuevos códigos desde la "
                        "configuración de seguridad."
                    )
        else:
            is_valid = await self.verify_mfa_code(user_id, code, selected_method)

        if not is_valid:
            if attempts >= MAX_MFA_TOKEN_ATTEMPTS:
                await log_event(
                    EVENT_LOGIN_FAILED,
                    email,
                    user_id=user_id,
                    details="mfa_max_attempts",
                )
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Máximo de intentos alcanzado. Inicie sesión nuevamente",
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Código MFA inválido",
            )

        # Single use: only the first successful verification of a token signs in
        if not await self.repository.consume_token(token_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=(
                    "Token de verificación MFA inválido o expirado. " "Inicie sesión nuevamente"
                ),
            )

        # Issue full access token with 5-day expiry (MFA enabled)

        if is_recovery_code:
            await log_event(EVENT_MFA_RECOVERY_USED, email, user_id=user_id)
        else:
            await log_event(
                EVENT_LOGIN_MFA_VERIFIED,
                email,
                user_id=user_id,
                details=f"method={selected_method}",
            )

        access_token = create_access_token(
            email,
            mfa_enabled=True,
            password_changed_at=user.password_changed_at,
        )

        await self.user_repository.update_last_login(user_id)

        response: dict = {
            "access_token": access_token,
            "token_type": "bearer",
        }
        if recovery_warning:
            response["recovery_warning"] = recovery_warning

        return response

    # ------------------------------------------------------------------
    # Recovery codes
    # ------------------------------------------------------------------

    async def verify_recovery_code(self, user_id: str, code: str) -> bool:
        """Verify a recovery code and mark it as used if valid.

        Iterates through unused recovery codes and checks each hash.

        Args:
            user_id: The user's ID.
            code: The plain-text recovery code (format ``XXXXX-XXXXX``).

        Returns:
            ``True`` if a matching unused code was found and marked used,
            ``False`` otherwise.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if not mfa_data:
            return False

        recovery_codes = mfa_data.get("recovery_codes", [])
        # Normalize: remove dashes for comparison
        normalized_code = code.replace("-", "")

        for index, entry in enumerate(recovery_codes):
            # entry can be a dict or a RecoveryCodeEntry model
            entry_hash = entry.hash if hasattr(entry, "hash") else entry.get("hash", "")
            entry_used = entry.used if hasattr(entry, "used") else entry.get("used", False)

            if entry_used:
                continue

            if pwd_context.verify(normalized_code, entry_hash):
                await self.repository.mark_recovery_code_used(user_id, index)
                return True

        return False

    async def regenerate_recovery_codes(self, user_id: str) -> list[str]:
        """Generate a new set of recovery codes, replacing all previous ones.

        Args:
            user_id: The user's ID.

        Returns:
            List of 8 plain-text recovery codes in ``XXXXX-XXXXX`` format.
        """
        plain_codes, hashed_entries = self._generate_recovery_codes()
        await self.repository.save_recovery_codes(user_id, hashed_entries)
        return plain_codes

    # ------------------------------------------------------------------
    # Email code resend (login flow)
    # ------------------------------------------------------------------

    async def resend_email_code(self, user_id: str, email: str) -> dict:
        """Generate a new email MFA code with resend limit enforcement.

        The caller (route layer) is responsible for sending the email.

        Args:
            user_id: The user's ID.
            email: The user's email address.

        Returns:
            Dict with ``code`` (plain-text) and ``resends_remaining``.

        Raises:
            HTTPException 429: If resend limit or cooldown is exceeded.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        resend_count = 0
        last_resend = None

        if mfa_data:
            resend_count = mfa_data.get("mfa_temp_resend_count", 0)
            last_resend = mfa_data.get("mfa_temp_last_resend")

        # Check resend limit
        if resend_count >= MAX_RESENDS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Límite de reenvíos alcanzado",
            )

        # Check cooldown
        if last_resend and (time.time() - last_resend) < RESEND_COOLDOWN_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Espere 60 segundos antes de reenviar",
            )

        # Generate new code
        plain_code, hashed_code = self._generate_email_code()
        expires_at = time.time() + EMAIL_CODE_EXPIRATION_SECONDS

        await self.repository.save_email_code(user_id, hashed_code, expires_at)

        # Update resend tracking
        new_resend_count = resend_count + 1
        await self.repository.save_mfa_temp_data(user_id, new_resend_count, time.time())

        return {
            "code": plain_code,
            "resends_remaining": MAX_RESENDS - new_resend_count,
        }

    # ------------------------------------------------------------------
    # Method switching & default management
    # ------------------------------------------------------------------

    async def switch_method(self, user_id: str, method: str, email: str) -> dict:
        """Switch to an alternative MFA method during login verification.

        If switching to email, generates and stores a new email code.
        The caller (route layer) is responsible for sending the email.

        Args:
            user_id: The user's ID.
            method: The MFA method to switch to (``"email"`` or ``"totp"``).
            email: The user's email address (used if switching to email).

        Returns:
            Dict with ``code`` key if switching to email (for the route to send),
            or empty dict if switching to TOTP.
        """
        if method == "email":
            plain_code, hashed_code = self._generate_email_code()
            expires_at = time.time() + EMAIL_CODE_EXPIRATION_SECONDS
            await self.repository.save_email_code(user_id, hashed_code, expires_at)
            return {"code": plain_code}

        # Switching to TOTP — no server-side action needed
        return {}

    async def set_default_method(self, user_id: str, method: str) -> None:
        """Change the user's default MFA method.

        Args:
            user_id: The user's ID.
            method: The MFA method to set as default (``"email"`` or ``"totp"``).

        Raises:
            HTTPException 400: If the method is not in the user's active methods.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if not mfa_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Datos MFA no encontrados",
            )

        active_methods = mfa_data.get("mfa_methods", [])
        if method not in active_methods:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El método MFA solicitado no está activo",
            )

        await self.repository.set_default_method(user_id, method)

    # ------------------------------------------------------------------
    # Status
    # ------------------------------------------------------------------

    async def get_mfa_status(self, user_id: str) -> dict:
        """Get the current MFA status for a user.

        Args:
            user_id: The user's ID.

        Returns:
            Dict with ``enabled``, ``methods``, ``default_method``,
            and ``recovery_codes_remaining``.
        """
        mfa_data = await self.repository.get_mfa_data(user_id)
        if not mfa_data:
            return {
                "enabled": False,
                "methods": [],
                "default_method": None,
                "recovery_codes_remaining": 0,
            }

        recovery_codes = mfa_data.get("recovery_codes", [])
        unused_count = sum(
            1
            for entry in recovery_codes
            if not (entry.used if hasattr(entry, "used") else entry.get("used", False))
        )

        return {
            "enabled": mfa_data.get("mfa_enabled", False),
            "methods": mfa_data.get("mfa_methods", []),
            "default_method": mfa_data.get("mfa_default_method"),
            "recovery_codes_remaining": unused_count,
        }

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _generate_recovery_codes() -> tuple[list[str], list[dict]]:
        """Generate a set of recovery codes with their BCrypt hashes.

        Each code is 10 alphanumeric characters (uppercase + digits),
        formatted as ``XXXXX-XXXXX`` for readability.

        Returns:
            Tuple of (plain_codes_formatted, hashed_entries).
            ``plain_codes_formatted`` contains codes in ``XXXXX-XXXXX`` format.
            ``hashed_entries`` contains dicts with ``hash`` and ``used`` keys.
        """
        alphabet = string.ascii_uppercase + string.digits
        plain_codes: list[str] = []
        hashed_entries: list[dict] = []

        for _ in range(RECOVERY_CODE_COUNT):
            raw = "".join(secrets.choice(alphabet) for _ in range(RECOVERY_CODE_LENGTH))
            formatted = f"{raw[:5]}-{raw[5:]}"
            plain_codes.append(formatted)
            hashed_entries.append(
                {
                    "hash": pwd_context.hash(raw),
                    "used": False,
                }
            )

        return plain_codes, hashed_entries

    @staticmethod
    def _generate_email_code() -> tuple[str, str]:
        """Generate a 6-digit email verification code with its BCrypt hash.

        Returns:
            Tuple of (plain_code, hashed_code).
        """
        plain_code = "".join(secrets.choice(string.digits) for _ in range(6))
        hashed_code = pwd_context.hash(plain_code)
        return plain_code, hashed_code
