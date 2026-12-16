"""Tests for settings parsing (CORS origins, JWT secret)."""

import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def _settings(cors: str) -> Settings:
    """Settings with a fixed FRONTEND_URL and the given BACKEND_CORS_ORIGINS."""
    return Settings(
        JWT_SECRET="x" * 32,
        FRONTEND_URL="http://front.test",
        BACKEND_CORS_ORIGINS=cors,
    )


@pytest.mark.unit
@pytest.mark.parametrize("cors", ["", "   ", "[]", ",", '[""]'])
def test_cors_origins_fall_back_to_frontend_url(cors: str) -> None:
    assert _settings(cors).cors_origins == ["http://front.test"]


@pytest.mark.unit
def test_cors_origins_comma_separated() -> None:
    assert _settings("https://a.com, https://b.com ,").cors_origins == [
        "https://a.com",
        "https://b.com",
    ]


@pytest.mark.unit
@pytest.mark.parametrize(
    "cors",
    [
        '["http://localhost:5173","http://localhost:3000"]',
        '["http://localhost:5173", "http://localhost:3000"]',
        "['http://localhost:5173', 'http://localhost:3000']",
    ],
)
def test_cors_origins_accept_json_style_list(cors: str) -> None:
    """The format older .env templates shipped must not leak brackets or quotes."""
    assert _settings(cors).cors_origins == [
        "http://localhost:5173",
        "http://localhost:3000",
    ]


@pytest.mark.unit
@pytest.mark.parametrize(
    "secret",
    [
        "",
        "   ",
        "your-secret",
        "<your-secret-here>",
        "CHANGE_THIS_TO_A_SECURE_SECRET_MIN_32_CHARS",
        "your-super-secret-key-change-this-in-production-min-32-characters",
        "your-secure-jwt-secret-here-min-32-chars",
        "tu-secret-seguro-aqui-minimo-32-caracteres",
    ],
)
def test_published_jwt_secrets_are_refused(secret: str) -> None:
    """Template values are placeholders, not secrets."""
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(JWT_SECRET=secret)


@pytest.mark.unit
def test_short_jwt_secret_starts_with_a_warning(caplog: pytest.LogCaptureFixture) -> None:
    """Existing installations keep starting; the log never shows the secret."""
    with caplog.at_level(logging.WARNING):
        assert Settings(JWT_SECRET="Zq8rT2").JWT_SECRET == "Zq8rT2"
    assert "JWT_SECRET" in caplog.text
    assert "Zq8rT2" not in caplog.text


@pytest.mark.unit
def test_random_jwt_secret_is_accepted(caplog: pytest.LogCaptureFixture) -> None:
    secret = "k3J9vQ+0mZr7/xT1bN5cW8yLhGf2sDaPqUeRiOo4KjM="
    with caplog.at_level(logging.WARNING):
        assert Settings(JWT_SECRET=secret).JWT_SECRET == secret
    assert "JWT_SECRET" not in caplog.text
