"""
User repository implementation using Beanie ODM.
"""

from datetime import datetime, timezone
import time
from typing import Optional

from app.api.v1.users.interfaces import IUserRepository
from app.api.v1.users.schemas import UserCreate, UserInDB, UserRole, UserUpdate
from app.core.security import get_password_hash


class UserRepository(IUserRepository):
    """Concrete implementation of user repository using MongoDB."""

    async def create(self, user_data: UserCreate, role: UserRole = UserRole.USER) -> UserInDB:
        """Create a new active user in the database with the given role."""
        user = UserInDB(
            email=user_data.email,
            hashed_password=get_password_hash(user_data.password),
            full_name=user_data.full_name,
            role=role,
            has_usable_password=True,
        )
        await user.insert()
        return user

    async def count_users(self) -> int:
        """Count total number of users in database."""
        return await UserInDB.count()

    async def count_admins(self) -> int:
        """Count the number of admin users in the database."""
        return await UserInDB.find(UserInDB.role == "admin").count()

    async def delete_by_id(self, user_id: str) -> bool:
        """Delete a user document by ID."""
        user = await self.get_by_id(user_id)
        if not user:
            return False

        await user.delete()
        return True

    async def list_all(self) -> list[UserInDB]:
        """Return all users."""
        return await UserInDB.find_all().to_list()

    async def get_by_email(self, email: str) -> Optional[UserInDB]:
        """Retrieve user by email address."""
        return await UserInDB.find_one(UserInDB.email == email)

    async def get_by_id(self, user_id: str) -> Optional[UserInDB]:
        """Retrieve user by ID."""
        return await UserInDB.get(user_id)

    async def update(self, user_id: str, user_data: UserUpdate) -> Optional[UserInDB]:
        """Update user information."""
        user = await self.get_by_id(user_id)
        if not user:
            return None

        update_data = user_data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(user, field, value)

        await user.save()
        return user

    async def update_password(self, user_id: str, hashed_password: str) -> bool:
        """Update user password and stamp password_changed_at atomically.

        password_changed_at is set here (not by the caller on a stale in-memory
        copy) so JWT session invalidation cannot race with the hash update.
        ``has_usable_password`` is set here rather than by the caller, so it
        cannot be missed on the paths that change a password (change and reset).
        """
        user = await self.get_by_id(user_id)
        if not user:
            return False

        user.hashed_password = hashed_password
        user.password_changed_at = time.time()
        user.has_usable_password = True
        await user.save()
        return True

    async def mark_email_verified(self, user_id: str) -> bool:
        """Record that the owner of the mailbox proved it."""
        user = await self.get_by_id(user_id)
        if not user:
            return False

        user.email_verified = True
        await user.save()
        return True

    async def save_reset_token(self, email: str, token: str, expires_at: float) -> bool:
        """Save password reset token for user."""
        user = await self.get_by_email(email)
        if not user:
            return False

        user.reset_token = token
        user.reset_token_expires = expires_at
        await user.save()
        return True

    async def verify_reset_token(self, email: str, token: str) -> bool:
        """Verify if reset token is valid and not expired."""
        user = await self.get_by_email(email)
        if not user or not user.reset_token or not user.reset_token_expires:
            return False

        if user.reset_token != token:
            return False

        if time.time() > user.reset_token_expires:
            return False

        return True

    async def clear_reset_token(self, email: str) -> bool:
        """Clear password reset token after use."""
        user = await self.get_by_email(email)
        if not user:
            return False

        user.reset_token = None
        user.reset_token_expires = None
        await user.save()
        return True

    async def update_last_login(self, user_id: str, last_login_at: datetime | None = None) -> bool:
        """Persist the user's most recent successful login time."""
        user = await self.get_by_id(user_id)
        if not user:
            return False

        user.last_login_at = last_login_at or datetime.now(timezone.utc)
        await user.save()
        return True

    async def set_active(
        self,
        user_id: str,
        is_active: bool,
        blocked_by: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> Optional[UserInDB]:
        """Block (``is_active=False``, recording who and why) or unblock a user."""
        user = await self.get_by_id(user_id)
        if not user:
            return None

        user.is_active = is_active
        user.blocked_at = None if is_active else datetime.now(timezone.utc)
        user.blocked_by = None if is_active else blocked_by
        user.blocked_reason = None if is_active else (reason or None)
        user.updated_at = datetime.now(timezone.utc)
        await user.save()
        return user

    async def update_profile(self, user_id: str, user_data: UserUpdate) -> Optional[UserInDB]:
        """Update user profile (full_name, profile_picture)."""
        user = await self.get_by_id(user_id)
        if not user:
            return None

        update_data = user_data.model_dump(exclude_unset=True)
        if update_data:
            for field, value in update_data.items():
                if field != "email":  # Prevent email updates
                    setattr(user, field, value)
            await user.save()

        return user
