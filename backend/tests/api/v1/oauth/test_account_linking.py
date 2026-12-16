"""Linking a provider to an existing account, with and without a proven email."""

from unittest.mock import AsyncMock, MagicMock, patch

import pyotp
import pytest
from httpx import AsyncClient

from app.api.v1.api_tokens.repository import ApiTokenRepository
from app.api.v1.oauth.schemas import ProviderUserInfo
from app.api.v1.oauth.services import OAuthService
from app.api.v1.users.audit_log import AuditLogEntry
from app.api.v1.users.repository import UserRepository
from app.api.v1.users.schemas import UserInDB, UserRole
from tests.utils import generate_test_password

USERS = "/api/v1/users"


async def _google_sign_in(email: str) -> str:
    """Sign in with Google as the owner of ``email``; returns the session token."""
    service = OAuthService(integrations_repo=MagicMock())
    info = ProviderUserInfo(
        email=email, full_name="Owner", provider_user_id="g-1", email_verified=True
    )
    user = await service._find_or_create_user(info, "google")
    return await service._issue_jwt(user, "google")


async def _user(email: str) -> UserInDB:
    user = await UserInDB.find_one(UserInDB.email == email)
    assert user is not None
    return user


async def _login(client: AsyncClient, account: dict) -> int:
    body = {"email": account["email"], "password": account["password"]}
    return (await client.post(f"{USERS}/login", json=body)).status_code


@pytest.fixture
async def account(client: AsyncClient, registered_user: dict) -> dict:
    """A regular account (the first one registered is the administrator)."""
    data = {"email": "owner@example.com", "password": generate_test_password()}
    response = await client.post(f"{USERS}/register", json={**data, "full_name": "Someone"})
    assert response.status_code == 201
    login = await client.post(f"{USERS}/login", json=data)
    return {**data, "session": {"Authorization": f"Bearer {login.json()['access_token']}"}}


@pytest.mark.integration
class TestLinkingAnUnverifiedAccount:
    async def test_access_is_renewed(self, client: AsyncClient, account: dict):
        session = account["session"]
        setup = await client.post("/api/v1/mfa/setup-totp", headers=session)
        code = pyotp.TOTP(setup.json()["secret_key"]).now()
        enabled = await client.post("/api/v1/mfa/enable-totp", json={"code": code}, headers=session)
        assert enabled.status_code == 200
        user_id = str((await _user(account["email"])).id)
        await ApiTokenRepository().create(user_id, "key", "hash", "hint", {}, None)

        token = await _google_sign_in(account["email"])

        assert await _login(client, account) == 401
        assert (await client.get(f"{USERS}/me", headers=session)).status_code == 401
        assert await ApiTokenRepository().count_by_user(user_id) == 0
        owner = await client.get(f"{USERS}/me", headers={"Authorization": f"Bearer {token}"})
        assert owner.status_code == 200
        assert owner.json()["can_change_password"] is False
        user = await _user(account["email"])
        assert (user.mfa_enabled, user.mfa_methods, user.recovery_codes) == (False, [], [])
        assert user.totp_secret_encrypted is None
        entry = await AuditLogEntry.find_one(AuditLogEntry.event == "oauth_account_linked")
        assert "revoked" in (entry.details or "")

    async def test_it_happens_only_once(self, client: AsyncClient, account: dict):
        """A password created afterwards survives the next Google sign-ins."""
        await _google_sign_in(account["email"])
        repo = UserRepository()
        await repo.save_reset_token(account["email"], "reset-token", 9_999_999_999)
        new = {"email": account["email"], "password": generate_test_password()}
        reset = await client.post(
            f"{USERS}/reset-password-confirm",
            json={"email": new["email"], "token": "reset-token", "new_password": new["password"]},
        )
        assert reset.status_code == 200

        await _google_sign_in(account["email"])

        assert await _login(client, new) == 200


@pytest.mark.integration
class TestLinkingKeepsAProvenAccount:
    async def test_after_a_password_reset_by_email(self, client: AsyncClient, account: dict):
        await UserRepository().save_reset_token(account["email"], "reset-token", 9_999_999_999)
        new = {"email": account["email"], "password": generate_test_password()}
        reset = await client.post(
            f"{USERS}/reset-password-confirm",
            json={"email": new["email"], "token": "reset-token", "new_password": new["password"]},
        )
        assert reset.status_code == 200

        await _google_sign_in(account["email"])

        assert await _login(client, new) == 200

    async def test_with_email_mfa(self, client: AsyncClient, account: dict):
        """Its activation code was read from the mailbox."""
        with patch("app.api.v1.mfa.routes._send_mfa_email", new=AsyncMock()) as send_email:
            await client.post("/api/v1/mfa/enable-email", headers=account["session"])
        done = await client.post(
            "/api/v1/mfa/verify-email-activation",
            json={"code": send_email.await_args.args[1]},
            headers=account["session"],
        )
        assert done.status_code == 200

        await _google_sign_in(account["email"])

        user = await _user(account["email"])
        assert user.has_usable_password and user.mfa_enabled

    async def test_administrators_keep_their_password(
        self, client: AsyncClient, registered_user: dict
    ):
        """Linking never locks an administrator out."""
        assert (await _user(registered_user["email"])).role == UserRole.ADMIN

        await _google_sign_in(registered_user["email"])

        assert await _login(client, registered_user) == 200
