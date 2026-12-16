"""
Pydantic schemas for user-related data validation.
"""

from datetime import datetime
from enum import Enum
from typing import Optional

from beanie import Document
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from app.core.clock import utcnow
from app.core.security import BCRYPT_MAX_BYTES

# Set of allowed special characters for password policy
_SPECIAL_CHARACTERS = set("!@#$%^&*()_+-=[]{}|;:',.<>?/~")

# Tolerance used to recognise an OAuth *signup* in documents written before
# ``has_usable_password`` existed: a signup links the provider and stamps
# `created_at` inside the same request, so the two differ by milliseconds. Kept
# tight on purpose: every second of slack is a window where an account that
# registered with a password and linked minutes later looks like a signup.
OAUTH_SIGNUP_TOLERANCE_SECONDS = 5


def _validate_password_strength(password: str) -> str:
    """Validate password strength against the security policy.

    Checks: min 12 chars, max 128 chars and 72 bytes in UTF-8 (bcrypt's limit),
    at least one uppercase, one lowercase, one digit, and one special character.
    Does NOT check email comparison — that is handled by model validators.
    """
    if len(password) < 12:
        raise ValueError("Password must be at least 12 characters long")
    if len(password) > 128:
        raise ValueError("Password must be at most 128 characters long")
    if len(password.encode("utf-8")) > BCRYPT_MAX_BYTES:
        raise ValueError(
            f"Password must be at most {BCRYPT_MAX_BYTES} bytes long "
            "(accented letters and emoji take more than one byte)"
        )
    if not any(char.isupper() for char in password):
        raise ValueError("Password must contain at least one uppercase letter")
    if not any(char.islower() for char in password):
        raise ValueError("Password must contain at least one lowercase letter")
    if not any(char.isdigit() for char in password):
        raise ValueError("Password must contain at least one digit")
    if not any(char in _SPECIAL_CHARACTERS for char in password):
        raise ValueError(
            "Password must contain at least one special character "
            "(!@#$%^&*()_+-=[]{}|;:',.<>?/~)"
        )
    return password


class UserRole(str, Enum):
    """User role enumeration."""

    ADMIN = "admin"
    USER = "user"


class UserBase(BaseModel):
    """Base user schema with common attributes."""

    email: EmailStr
    full_name: Optional[str] = None
    profile_picture: Optional[str] = None  # Base64 encoded image
    timezone: Optional[str] = "UTC"  # User's preferred timezone


class UserCreate(UserBase):
    """Schema for user registration: only the fields a person fills in.

    The service sets the rest (role, status).
    """

    password: str = Field(..., min_length=12, max_length=128)

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        """Validate password strength."""
        return _validate_password_strength(v)

    @model_validator(mode="after")
    def validate_password_not_email(self) -> "UserCreate":
        """Ensure password is not equal to the user's email (case-insensitive)."""
        if self.password.lower() == self.email.lower():
            raise ValueError("Password cannot be the same as your email address")
        return self


class UserUpdate(BaseModel):
    """Schema for updating user information."""

    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    profile_picture: Optional[str] = None  # Base64 encoded image
    timezone: Optional[str] = None  # User's preferred timezone


class RecoveryCodeEntry(BaseModel):
    """Model for a hashed MFA recovery code."""

    hash: str
    used: bool = False


class OAuthProviderEntry(BaseModel):
    """Linked OAuth provider identity."""

    provider: str  # e.g., "google", "github"
    provider_user_id: str  # Provider's unique user ID
    linked_at: datetime = Field(default_factory=utcnow)


class UserInDB(Document):
    """User model for database storage using Beanie."""

    email: EmailStr
    hashed_password: str
    full_name: Optional[str] = None
    profile_picture: Optional[str] = None  # Base64 encoded image
    timezone: str = "UTC"  # User's preferred timezone (default UTC)
    role: UserRole = UserRole.USER  # User role (admin or user)
    is_active: bool = True
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    last_login_at: Optional[datetime] = None

    # Admin block: ``is_active=False`` rejects sign-in and every open session.
    # Set together by the admin "block" action and cleared on unblock.
    blocked_at: Optional[datetime] = None
    blocked_by: Optional[str] = None  # email of the admin who blocked the account
    blocked_reason: Optional[str] = None

    # Password reset fields
    reset_token: Optional[str] = None
    reset_token_expires: Optional[float] = None

    # Session invalidation: updated on every password change
    password_changed_at: Optional[float] = None

    # Whether the account holds a password the user can actually type. OAuth
    # signups get a random placeholder hash nobody knows, so they are marked
    # False at creation. The default is True on purpose: a document written
    # before this field existed belongs to an older release, where accounts were
    # created from a real password -- assuming "no password" instead would hide
    # the change-password form from a legitimate user.
    has_usable_password: bool = True

    # Set by an OAuth sign-in with a verified email, or by a code or link read
    # from the inbox.
    email_verified: bool = False

    # MFA fields (all with defaults for backward compatibility)
    mfa_enabled: bool = False
    mfa_methods: list[str] = []  # ["email", "totp"] — active methods
    mfa_default_method: Optional[str] = None  # "email" | "totp" | None
    totp_secret_encrypted: Optional[str] = None  # Encrypted with Fernet
    recovery_codes: list[RecoveryCodeEntry] = []  # Hashed recovery codes
    email_mfa_code_hash: Optional[str] = None
    email_mfa_code_expires: Optional[float] = None
    mfa_temp_resend_count: int = 0
    mfa_temp_last_resend: Optional[float] = None

    # OAuth linked providers
    oauth_providers: list[OAuthProviderEntry] = []

    class Settings:
        name = "users"
        indexes = [
            # NOTE: non-unique on purpose. Making this unique is a breaking upgrade:
            # existing deployments already have an index named email_1 and Beanie
            # cannot replace it (IndexKeySpecsConflict fails startup). It needs a
            # migration that drops the old index -- tracked for 0.7.0.
            "email",
        ]

    @property
    def is_oauth_only(self) -> bool:
        """True when the account certainly has no password the user can confirm.

        Three shapes reach this property:

        * An OAuth signup: ``has_usable_password`` is False and the stored hash
          is a random placeholder, so there is nothing to confirm.
        * An account registered with a password and later linked to a provider
          (auto-link by email): it keeps that password, so it must not be
          treated as OAuth-only.
        * A document written before ``has_usable_password`` existed. There the
          link timestamp separates the two: a signup links the provider as the
          account is created, while a later link happens afterwards.

        Anything that cannot be told apart is treated as "has a password":
        hiding the form from someone who has one is worse than showing it to
        someone who does not, and ``UserService.change_password`` verifies the
        password itself before refusing anything.
        """
        if not self.oauth_providers:
            return False
        if not self.has_usable_password:
            return True
        if self.password_changed_at is not None:
            # They have set a password at least once since.
            return False
        return self._providers_linked_at_creation()

    def _providers_linked_at_creation(self) -> bool:
        """Heuristic for legacy documents: was the provider linked at signup?"""
        try:
            first_link = min(entry.linked_at for entry in self.oauth_providers)
            return (
                abs((first_link - self.created_at).total_seconds())
                <= OAUTH_SIGNUP_TOLERANCE_SECONDS
            )
        except (TypeError, ValueError):
            # Mixed tz-aware and tz-naive timestamps, or no entries: fail safe.
            return False

    @property
    def email_ownership_proven(self) -> bool:
        """Whether the email of this account has been verified.

        Documents written before ``email_verified`` existed count as verified when
        they were created by an OAuth sign-in or have email MFA, whose activation
        code was read from the inbox.
        """
        return self.email_verified or "email" in self.mfa_methods or self.is_oauth_only

    @property
    def can_change_password(self) -> bool:
        """Whether the profile should offer the change-password form.

        Driven only by the explicit marker, never by ``is_oauth_only``. That
        predicate answers the right question for an *error message* ("can this
        user confirm a password?"), but it falls back to a timestamp guess for
        legacy documents, and a guess must not hide UI: a wrong "no" leaves a
        user with a working password no way to change it. The server verifies
        the password itself, so an unnecessary form costs nothing.
        """
        return self.has_usable_password


class UserResponse(BaseModel):
    """Schema for user response (excludes sensitive data)."""

    id: str
    email: EmailStr
    full_name: Optional[str] = None
    profile_picture: Optional[str] = None  # Base64 encoded image
    timezone: str = "UTC"  # User's preferred timezone
    role: UserRole = UserRole.USER  # User role (admin or user)
    is_active: bool
    created_at: datetime
    subscription: Optional[dict] = None  # Subscription info for premium badge
    oauth_providers: list[OAuthProviderEntry] = []  # Linked OAuth identities
    # False for OAuth-only accounts, which have no password to confirm. Drives
    # the profile UI: show the change form only when this is True.
    can_change_password: bool = True


class Token(BaseModel):
    """Schema for JWT token response."""

    access_token: str
    token_type: str = "bearer"


class TokenData(BaseModel):
    """Schema for decoded token data."""

    email: Optional[str] = None


class LoginRequest(BaseModel):
    """Schema for login request."""

    email: EmailStr
    password: str


class SimplifiedChangePasswordRequest(BaseModel):
    """Schema for authenticated password change.

    ``current_password`` is required for accounts that have a user-set password.
    OAuth-only accounts have nothing to confirm against, so the service rejects
    them and points at the password reset flow instead.
    """

    current_password: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Current password. Required unless the account signs in with OAuth.",
    )
    new_password: str = Field(..., min_length=12, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        """Validate password strength."""
        return _validate_password_strength(v)


class ResetPasswordRequest(BaseModel):
    """Schema for password reset request."""

    email: EmailStr


class ResetPasswordConfirm(BaseModel):
    """Schema for password reset confirmation."""

    email: EmailStr
    token: str
    new_password: str = Field(..., min_length=12, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        """Validate password strength."""
        return _validate_password_strength(v)

    @model_validator(mode="after")
    def validate_password_not_email(self) -> "ResetPasswordConfirm":
        """Ensure password is not equal to the user's email (case-insensitive)."""
        if self.new_password.lower() == self.email.lower():
            raise ValueError("Password cannot be the same as your email address")
        return self


class DeleteAccountRequest(BaseModel):
    """Schema for account deletion request. Requires a confirmation phrase."""

    confirmation_phrase: str


class AdminUserStatusRequest(BaseModel):
    """Block (``is_active=False``) or unblock a user from the admin panel."""

    is_active: bool
    reason: Optional[str] = Field(None, max_length=500)


class AdminDeleteUserRequest(BaseModel):
    """Delete a user from the admin panel; the admin retypes the user's email to confirm."""

    confirm_email: str = Field(..., min_length=3, max_length=320)
