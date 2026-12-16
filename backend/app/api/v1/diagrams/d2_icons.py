"""
Embeds D2's own icons in the SVG that Kroki returns.

Kroki leaves remote images as links. Links show on screen but not in PNG and PDF
exports. This fetches them from D2's icon site only: a fixed https host,
no redirects, with limits on size, number and time. Any other image stays a link.
"""

import asyncio
import base64
import html
import logging
import re
import time
from collections import OrderedDict
from urllib.parse import urlsplit

import httpx

logger = logging.getLogger(__name__)

ICON_HOST = "icons.terrastruct.com"
ALLOWED_TYPES = {"image/svg+xml", "image/png", "image/jpeg"}
MAX_ICON_BYTES = 128 * 1024
MAX_ICONS_PER_DIAGRAM = 30
MAX_CACHED_ICONS = 128
TIMEOUT_SECONDS = 5.0
# After a network failure (e.g. a server without internet access) renders skip
# the icons for a while instead of waiting for the timeout each time.
RETRY_AFTER_SECONDS = 300.0

_IMAGE_HREF = re.compile(r'(<image\b[^>]*?\shref=")([^"]+)(")')


def is_d2_icon(url: str) -> bool:
    """Whether ``url`` is on D2's icon site, with nothing that could send it elsewhere."""
    try:
        parts = urlsplit(url)
        return parts.scheme == "https" and parts.netloc == ICON_HOST
    except ValueError:
        return False


class D2IconEmbedder:
    """Replaces links to D2 icons with data URIs; keeps the icons in memory."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        """
        Args:
            transport: HTTP transport, replaced in tests.
        """
        self._transport = transport
        # None: the site answered, but there is no usable icon at that address.
        self._cache: OrderedDict[str, str | None] = OrderedDict()
        self._paused_until = 0.0

    async def embed(self, svg: str) -> str:
        """Return ``svg`` with its D2 icons embedded; the ones that fail stay links."""
        found = dict.fromkeys(html.unescape(match[2]) for match in _IMAGE_HREF.finditer(svg))
        urls = [url for url in found if is_d2_icon(url)][:MAX_ICONS_PER_DIAGRAM]
        if not urls:
            return svg

        icons = {url: self._cache[url] for url in urls if url in self._cache}
        missing = [url for url in urls if url not in icons]
        if missing and time.monotonic() >= self._paused_until:
            icons.update(await self._fetch_all(missing))

        def replace(match: re.Match[str]) -> str:
            icon = icons.get(html.unescape(match[2]))
            return f"{match[1]}{icon}{match[3]}" if icon else match[0]

        return _IMAGE_HREF.sub(replace, svg)

    async def _fetch_all(self, urls: list[str]) -> dict[str, str | None]:
        """Fetch the icons in parallel, within one time limit for all of them."""
        icons: dict[str, str | None] = {}

        async def fetch(client: httpx.AsyncClient, url: str) -> None:
            icons[url] = await self._fetch(client, url)

        try:
            async with asyncio.timeout(TIMEOUT_SECONDS):
                async with httpx.AsyncClient(
                    transport=self._transport, timeout=TIMEOUT_SECONDS, follow_redirects=False
                ) as client:
                    results = await asyncio.gather(
                        *(fetch(client, url) for url in urls), return_exceptions=True
                    )
            failure = next((r for r in results if isinstance(r, Exception)), None)
        except TimeoutError as exc:
            failure = exc
        if failure is not None:
            self._paused_until = time.monotonic() + RETRY_AFTER_SECONDS
            logger.warning("D2 icons unavailable, kept as links: %s", type(failure).__name__)

        for url, icon in icons.items():
            self._cache[url] = icon
        while len(self._cache) > MAX_CACHED_ICONS:
            self._cache.popitem(last=False)
        return icons

    async def _fetch(self, client: httpx.AsyncClient, url: str) -> str | None:
        """Download one icon as a data URI, or None if it isn't a small image."""
        async with client.stream("GET", url) as response:
            if response.status_code >= 500:
                response.raise_for_status()
            mime = response.headers.get("content-type", "").split(";")[0].strip().lower()
            if response.status_code != 200 or mime not in ALLOWED_TYPES:
                return None
            data = bytearray()
            async for chunk in response.aiter_bytes():
                data += chunk
                if len(data) > MAX_ICON_BYTES:
                    return None
        return f"data:{mime};base64,{base64.b64encode(data).decode()}"
