"""
Unit tests for the POST /api/v1/diagrams/render endpoint.

Tests cover:
- Happy path: valid request returns SVG with correct content-type
- Validation: empty source rejected (422 from Pydantic min_length)
- Validation: unsupported diagram_type returns 400 with supported types list
- Error mapping: KrokiRenderError → HTTP 502
- Error mapping: KrokiTimeoutError → HTTP 504
- Public access: no authentication required
"""

import pytest
from unittest.mock import AsyncMock

from httpx import AsyncClient

from app.main import app
from app.api.v1.diagrams.kroki_client import (
    KrokiClient,
    KrokiRenderError,
    KrokiTimeoutError,
)
from app.api.v1.diagrams.routes import get_kroki_client
from app.api.v1.diagrams.rate_limiter import render_rate_limiter

RENDER_URL = "/api/v1/diagrams/render"

SAMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text>Hello</text></svg>'


@pytest.mark.unit
class TestRenderDiagramEndpoint:
    """Tests for the render_diagram endpoint."""

    @pytest.mark.asyncio
    async def test_render_valid_plantuml_returns_svg(self, client: AsyncClient):
        """Valid PlantUML request returns SVG with image/svg+xml content-type."""
        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={
                    "source": "@startuml\nA -> B\n@enduml",
                    "diagram_type": "plantuml",
                },
            )
            assert response.status_code == 200
            assert "image/svg+xml" in response.headers["content-type"]
            assert response.text == SAMPLE_SVG
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_valid_d2_returns_svg(self, client: AsyncClient):
        """Valid D2 request returns SVG."""
        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={"source": "x -> y", "diagram_type": "d2"},
            )
            assert response.status_code == 200
            assert "image/svg+xml" in response.headers["content-type"]
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_empty_source_returns_422(self, client: AsyncClient):
        """Empty source string is rejected by Pydantic validation (min_length=1)."""
        response = await client.post(
            RENDER_URL,
            json={"source": "", "diagram_type": "plantuml"},
        )
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_render_missing_source_returns_422(self, client: AsyncClient):
        """Missing source field is rejected by Pydantic validation."""
        response = await client.post(
            RENDER_URL,
            json={"diagram_type": "plantuml"},
        )
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_render_unsupported_type_returns_400(self, client: AsyncClient):
        """Unsupported diagram_type returns 400 with list of supported types."""
        response = await client.post(
            RENDER_URL,
            json={"source": "some code", "diagram_type": "unsupported_type"},
        )
        assert response.status_code == 400
        detail = response.json()["detail"]
        assert "unsupported_type" in detail
        assert "Tipos soportados:" in detail
        assert "plantuml" in detail
        assert "d2" in detail

    @pytest.mark.asyncio
    async def test_render_kroki_error_returns_400(self, client: AsyncClient):
        """KrokiRenderError with status 400 maps to HTTP 400 with user-friendly message."""
        mock_client = AsyncMock()
        mock_client.render.side_effect = KrokiRenderError(
            status_code=400,
            detail="Error 400: SyntaxError: Could not parse input at line 5:3. Expected something.\n    at parse",
        )

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={"source": "bad code", "diagram_type": "plantuml"},
            )
            assert response.status_code == 400
            detail = response.json()["detail"]
            assert "⚠️" in detail or "Error" in detail
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_kroki_timeout_returns_504(self, client: AsyncClient):
        """KrokiTimeoutError maps to HTTP 504."""
        mock_client = AsyncMock()
        mock_client.render.side_effect = KrokiTimeoutError("Connection timed out")

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={"source": "some code", "diagram_type": "plantuml"},
            )
            assert response.status_code == 504
            assert "no respondió a tiempo" in response.json()["detail"]
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_no_auth_required(self, client: AsyncClient):
        """Endpoint is accessible without authentication."""
        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={"source": "A -> B", "diagram_type": "plantuml"},
            )
            # Should NOT be 401/403
            assert response.status_code == 200
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_all_supported_types_accepted(self, client: AsyncClient):
        """All types in SUPPORTED_DIAGRAM_TYPES are accepted."""
        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            for dtype in KrokiClient.SUPPORTED_DIAGRAM_TYPES:
                response = await client.post(
                    RENDER_URL,
                    json={"source": "test", "diagram_type": dtype},
                )
                assert (
                    response.status_code == 200
                ), f"Type '{dtype}' should be accepted but got {response.status_code}"
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("dtype", ["bytefield", "vega", "vegalite", "tikz", "excalidraw"])
    async def test_kroki_engines_the_app_does_not_offer_are_rejected(
        self, client: AsyncClient, dtype: str
    ):
        """Only the types the app offers are rendered."""
        mock_client = AsyncMock()
        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(RENDER_URL, json={"source": "test", "diagram_type": dtype})
            assert response.status_code == 400
            mock_client.render.assert_not_called()
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)


@pytest.mark.integration
class TestRenderAbuseProtection:
    """The public endpoint is bounded in payload size and request rate."""

    @pytest.mark.asyncio
    async def test_oversized_source_is_rejected(self, client: AsyncClient):
        """Sources above the cap are refused before any render is attempted."""
        response = await client.post(
            RENDER_URL,
            json={"source": "A" * 100_001, "diagram_type": "plantuml"},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_source_at_the_cap_is_accepted(self, client: AsyncClient):
        """The cap itself is allowed: only excess is rejected."""
        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            response = await client.post(
                RENDER_URL,
                json={"source": "A" * 100_000, "diagram_type": "plantuml"},
            )
            assert response.status_code == 200
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

    @pytest.mark.asyncio
    async def test_render_requests_are_throttled_per_ip(
        self, client: AsyncClient, monkeypatch: pytest.MonkeyPatch
    ):
        """Beyond the per-minute budget the endpoint answers 429."""
        monkeypatch.setattr(render_rate_limiter, "max_requests", 1)

        mock_client = AsyncMock()
        mock_client.render.return_value = SAMPLE_SVG

        app.dependency_overrides[get_kroki_client] = lambda: mock_client
        try:
            body = {"source": "A -> B", "diagram_type": "plantuml"}
            first = await client.post(RENDER_URL, json=body)
            second = await client.post(RENDER_URL, json=body)
        finally:
            app.dependency_overrides.pop(get_kroki_client, None)

        assert first.status_code == 200
        assert second.status_code == 429
        assert int(second.headers["Retry-After"]) >= 1

    def test_shipped_limit_is_pinned(self):
        """The production budget must not drift silently."""
        assert render_rate_limiter.max_requests == 60
        assert render_rate_limiter.window_seconds == 60


@pytest.mark.unit
class TestKrokiClientTypeGuard:
    """The diagram type is a URL path segment: the client only sends known types."""

    @pytest.mark.parametrize("dtype", ["../health", "plantuml/../d2", "d2?x=1", "PLANTUML", ""])
    async def test_unknown_type_is_refused_before_any_request(self, dtype: str, monkeypatch):
        def no_network(*args, **kwargs):
            raise AssertionError("Kroki must not be called for an unknown type")

        monkeypatch.setattr("httpx.AsyncClient", no_network)

        with pytest.raises(KrokiRenderError) as exc:
            await KrokiClient(base_url="http://kroki.invalid").render(dtype, "A -> B")

        assert exc.value.status_code == 400
