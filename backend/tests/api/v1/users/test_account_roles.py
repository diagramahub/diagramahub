"""Role and status of new accounts, and session tokens."""

import pyotp
import pytest
from httpx import AsyncClient

from app.api.v1.users.schemas import UserInDB, UserRole
from tests.utils import generate_test_password


@pytest.mark.integration
class TestNewAccountRole:
    """The server decides the role and status of a new account."""

    @pytest.mark.asyncio
    async def test_new_account_is_a_regular_user(self, client: AsyncClient, registered_user: dict):
        """New accounts are regular users."""
        email = "second@example.com"
        password = generate_test_password()
        response = await client.post(
            "/api/v1/users/register",
            json={"email": email, "password": password, "role": "admin"},
        )

        assert response.status_code == 201
        assert response.json()["role"] == "user"
        stored = await UserInDB.find_one(UserInDB.email == email)
        assert stored is not None and stored.role == UserRole.USER

        login = await client.post(
            "/api/v1/users/login", json={"email": email, "password": password}
        )
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        for path in ("/api/v1/mfa/admin/users", "/api/v1/admin/integrations/vendors"):
            assert (await client.get(path, headers=headers)).status_code == 403

    @pytest.mark.asyncio
    async def test_new_account_is_active(self, client: AsyncClient, registered_user: dict):
        """Only an admin changes an account's status."""
        response = await client.post(
            "/api/v1/users/register",
            json={
                "email": "inactive@example.com",
                "password": generate_test_password(),
                "is_active": False,
            },
        )

        assert response.status_code == 201
        assert response.json()["is_active"] is True

    @pytest.mark.asyncio
    async def test_first_user_is_still_the_admin(self, client: AsyncClient, user_data: dict):
        """Installing a new instance keeps creating its administrator."""
        response = await client.post("/api/v1/users/register", json=user_data)

        assert response.status_code == 201
        assert response.json()["role"] == "admin"


@pytest.mark.integration
class TestSessionTokens:
    """The token of the first sign-in step only works on the MFA endpoints."""

    @pytest.mark.asyncio
    async def test_each_token_works_on_its_own_endpoints(
        self, authenticated_client: AsyncClient, registered_user: dict
    ):
        """The session starts once the second step is done."""
        setup = await authenticated_client.post("/api/v1/mfa/setup-totp")
        secret = setup.json()["secret_key"]
        enabled = await authenticated_client.post(
            "/api/v1/mfa/enable-totp", json={"code": pyotp.TOTP(secret).now()}
        )
        assert enabled.status_code == 200
        authenticated_client.headers.pop("Authorization", None)

        login = await authenticated_client.post(
            "/api/v1/users/login",
            json={"email": registered_user["email"], "password": registered_user["password"]},
        )
        assert login.json()["mfa_required"] is True
        mfa_token = login.json()["mfa_token"]

        headers = {"Authorization": f"Bearer {mfa_token}"}
        for path in ("/api/v1/users/me", "/api/v1/projects", "/api/v1/mfa/status"):
            response = await authenticated_client.get(path, headers=headers)
            assert response.status_code == 401, path

        # The same token still completes the sign-in with the second factor.
        verified = await authenticated_client.post(
            "/api/v1/mfa/verify",
            json={"mfa_token": mfa_token, "code": pyotp.TOTP(secret).now(), "method": "totp"},
        )
        assert verified.status_code == 200
        session = {"Authorization": f"Bearer {verified.json()['access_token']}"}
        me = await authenticated_client.get("/api/v1/users/me", headers=session)
        assert me.status_code == 200
