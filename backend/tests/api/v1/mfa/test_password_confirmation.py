"""Changes to an active MFA setup are confirmed with the password."""

from unittest.mock import AsyncMock, patch

import pyotp
import pytest
from httpx import AsyncClient

from app.api.v1.users.schemas import OAuthProviderEntry, UserInDB

MFA = "/api/v1/mfa"


async def _enable_totp(client: AsyncClient) -> str:
    """Activate TOTP as the first method and return its secret."""
    setup = await client.post(f"{MFA}/setup-totp")
    assert setup.status_code == 200
    secret = setup.json()["secret_key"]
    enable = await client.post(f"{MFA}/enable-totp", json={"code": pyotp.TOTP(secret).now()})
    assert enable.status_code == 200
    return secret


async def _enable_email(client: AsyncClient, **body: str) -> None:
    """Activate email MFA; ``body`` goes in both requests."""
    with patch("app.api.v1.mfa.routes._send_mfa_email", new=AsyncMock()) as send_email:
        start = await client.post(f"{MFA}/enable-email", json=body)
    assert start.status_code == 200
    code = send_email.await_args.args[1]
    done = await client.post(f"{MFA}/verify-email-activation", json={"code": code, **body})
    assert done.status_code == 200


@pytest.mark.integration
class TestMfaChangesNeedThePassword:
    async def test_recovery_codes(self, authenticated_client: AsyncClient, registered_user: dict):
        await _enable_totp(authenticated_client)
        before = (
            await UserInDB.find_one(UserInDB.email == registered_user["email"])
        ).recovery_codes
        url = f"{MFA}/regenerate-recovery-codes"

        missing = await authenticated_client.post(url)
        wrong = await authenticated_client.post(url, json={"password": "not-the-password"})

        assert missing.status_code == 400
        assert wrong.status_code == 403
        user = await UserInDB.find_one(UserInDB.email == registered_user["email"])
        assert user.recovery_codes == before

        right = await authenticated_client.post(url, json={"password": registered_user["password"]})
        assert right.status_code == 200
        assert len(right.json()["codes"]) == 8

    async def test_an_active_authenticator_is_never_overwritten(
        self, authenticated_client: AsyncClient, registered_user: dict
    ):
        await _enable_totp(authenticated_client)
        email = registered_user["email"]
        before = (await UserInDB.find_one(UserInDB.email == email)).totp_secret_encrypted

        for body in (None, {"password": registered_user["password"]}):
            response = await authenticated_client.post(f"{MFA}/setup-totp", json=body)
            assert response.status_code == 400

        after = (await UserInDB.find_one(UserInDB.email == email)).totp_secret_encrypted
        assert after == before

    async def test_adding_an_authenticator_to_email_mfa(
        self, authenticated_client: AsyncClient, registered_user: dict
    ):
        # Setup starts again once another method is on.
        pending = (await authenticated_client.post(f"{MFA}/setup-totp")).json()["secret_key"]
        await _enable_email(authenticated_client)
        password = {"password": registered_user["password"]}

        stale = await authenticated_client.post(
            f"{MFA}/enable-totp", json={"code": pyotp.TOTP(pending).now()}
        )
        assert stale.status_code == 400
        assert (await authenticated_client.post(f"{MFA}/setup-totp")).status_code == 400

        setup = await authenticated_client.post(f"{MFA}/setup-totp", json=password)
        assert setup.status_code == 200
        code = pyotp.TOTP(setup.json()["secret_key"]).now()
        enable = await authenticated_client.post(
            f"{MFA}/enable-totp", json={"code": code, **password}
        )
        assert enable.status_code == 200

    async def test_adding_email_to_an_authenticator(
        self, authenticated_client: AsyncClient, registered_user: dict
    ):
        await _enable_totp(authenticated_client)

        with patch("app.api.v1.mfa.routes._send_mfa_email", new=AsyncMock()) as send_email:
            start = await authenticated_client.post(f"{MFA}/enable-email")
        assert start.status_code == 400
        send_email.assert_not_awaited()
        confirm = await authenticated_client.post(
            f"{MFA}/verify-email-activation", json={"code": "123456"}
        )
        assert confirm.status_code == 400

        await _enable_email(authenticated_client, password=registered_user["password"])
        status = (await authenticated_client.get(f"{MFA}/status")).json()
        assert set(status["methods"]) == {"totp", "email"}

    async def test_account_without_a_password_is_told_how_to_create_one(
        self, authenticated_client: AsyncClient, registered_user: dict
    ):
        """Google-only accounts can turn MFA on; changing it needs a password first."""
        user = await UserInDB.find_one(UserInDB.email == registered_user["email"])
        user.oauth_providers = [OAuthProviderEntry(provider="google", provider_user_id="g-1")]
        user.has_usable_password = False
        await user.save()
        assert user.is_oauth_only

        await _enable_totp(authenticated_client)
        response = await authenticated_client.post(
            f"{MFA}/regenerate-recovery-codes", json={"password": "anything"}
        )
        assert response.status_code == 403
        assert "olvidé mi contraseña" in response.json()["detail"]
