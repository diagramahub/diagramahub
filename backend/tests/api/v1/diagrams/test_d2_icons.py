"""Embedding D2's icons: only from their site, bounded, and never fatal."""

import base64

import httpx
import pytest

from app.api.v1.diagrams import d2_icons
from app.api.v1.diagrams.d2_icons import D2IconEmbedder, is_d2_icon

pytestmark = pytest.mark.unit

ICON = "https://icons.terrastruct.com/essentials%2F073-add.svg"
SVG_TYPE = {"content-type": "image/svg+xml"}


def _image(url: str) -> str:
    return f'<svg><image href="{url}" x="1" width="46" /></svg>'


class _Site:
    """Fake icon site that records the requests it gets."""

    def __init__(self, respond=None):
        self.requests: list[httpx.Request] = []
        self._respond = respond or (
            lambda _: httpx.Response(200, content=b"<svg/>", headers=SVG_TYPE)
        )
        self.embedder = D2IconEmbedder(transport=httpx.MockTransport(self._handle))

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self._respond(request)


async def test_icon_is_embedded_and_fetched_once() -> None:
    site = _Site()
    data = "data:image/svg+xml;base64," + base64.b64encode(b"<svg/>").decode()

    assert await site.embedder.embed(_image(ICON) * 2) == _image(data) * 2
    assert await site.embedder.embed(_image(ICON)) == _image(data)

    assert len(site.requests) == 1
    assert str(site.requests[0].url) == ICON


@pytest.mark.parametrize(
    "url",
    [
        "http://icons.terrastruct.com/a.svg",
        "https://icons.terrastruct.com:8443/a.svg",
        "https://icons.terrastruct.com@169.254.169.254/a.svg",
        "https://user@icons.terrastruct.com/a.svg",
        "https://icons.terrastruct.com.evil.test/a.svg",
        "https://169.254.169.254/latest/meta-data",
        "http://mongodb:27017/",
        "//icons.terrastruct.com/a.svg",
        "file:///etc/passwd",
        "https://[broken/a.svg",
        "data:image/png;base64,AAAA",
    ],
)
async def test_any_other_address_is_never_requested(url: str) -> None:
    site = _Site()
    assert not is_d2_icon(url)
    assert await site.embedder.embed(_image(url)) == _image(url)
    assert site.requests == []


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(302, headers={"location": "http://mongodb:27017/"}),
        httpx.Response(403, content=b"denied", headers=SVG_TYPE),
        httpx.Response(200, content=b"<html>", headers={"content-type": "text/html"}),
        httpx.Response(200, content=b"x" * (d2_icons.MAX_ICON_BYTES + 1), headers=SVG_TYPE),
    ],
    ids=["redirect", "missing", "not-an-image", "too-big"],
)
async def test_unusable_answers_keep_the_link(response: httpx.Response) -> None:
    site = _Site(lambda _: response)
    assert await site.embedder.embed(_image(ICON)) == _image(ICON)
    await site.embedder.embed(_image(ICON))
    assert len(site.requests) == 1  # remembered, and the redirect not followed


async def test_number_of_icons_is_limited() -> None:
    site = _Site()
    many = "".join(_image(f"https://icons.terrastruct.com/{i}.svg") for i in range(100))
    result = await site.embedder.embed(many)
    assert len(site.requests) == d2_icons.MAX_ICONS_PER_DIAGRAM
    assert result.count("data:image") == d2_icons.MAX_ICONS_PER_DIAGRAM


async def test_without_internet_the_next_renders_do_not_wait() -> None:
    def offline(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route")

    site = _Site(offline)
    for _ in range(3):
        assert await site.embedder.embed(_image(ICON)) == _image(ICON)
    assert len(site.requests) == 1


async def test_memory_is_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(d2_icons, "MAX_CACHED_ICONS", 2)
    site = _Site()
    for i in range(5):
        await site.embedder.embed(_image(f"https://icons.terrastruct.com/{i}.svg"))
    assert len(site.embedder._cache) == 2
