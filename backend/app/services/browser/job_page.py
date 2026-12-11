import asyncio
import sys
from urllib.parse import urljoin

from loguru import logger

from app.schemas.job_page import JobPage
from app.services.browser.playwright_client import (
    PlaywrightClient,
)
from app.services.browser.url_safety import (
    BLOCKED_MESSAGE,
    UnsafeURLError,
    check_url,
)


MAX_REDIRECTS = 10
REDIRECT_STATUSES = {301, 302, 303, 307, 308}


class RequestGuard:
    """
    Check every browser request (redirect hops, subresources, fetch/XHR,
    WebSockets) with the same SSRF rule as the submitted URL, so a public
    page can't redirect or call into private hosts. One per run: DNS
    results are cached per host.
    """

    def __init__(self):
        self.dns_cache: dict[str, bool] = {}
        self.blocked_navigation = False

    async def handle_route(self, route) -> None:
        request = route.request

        # data:, blob: etc. never reach the network.
        if not request.url.startswith(("http://", "https://")):
            await route.continue_()
            return

        url = request.url

        # Chromium follows redirects without routing the later hops (also for a
        # fulfilled 3xx), so follow them here and check every hop.
        for _ in range(MAX_REDIRECTS + 1):
            try:
                await check_url(url, self.dns_cache)
            except UnsafeURLError:
                await self._block(route, url)
                return

            # shortcut: keeps the request method across 301/302/303; job page loads are GETs.
            response = await route.fetch(url=url, max_redirects=0)
            location = response.headers.get("location")

            if response.status not in REDIRECT_STATUSES or not location:
                await route.fulfill(response=response)
                return

            url = urljoin(url, location)

        logger.warning("Too many redirects from {}", request.url)
        await route.abort("failed")

    async def _block(self, route, url: str) -> None:
        request = route.request
        logger.warning("Blocked browser request to {}", url)
        if request.is_navigation_request() and self._is_main_frame(request):
            self.blocked_navigation = True
        await route.abort("blockedbyclient")

    async def handle_web_socket(self, ws) -> None:
        # Same rule; ws/wss map to http/https.
        url = "http" + ws.url[len("ws"):] if ws.url.startswith("ws") else ws.url
        try:
            await check_url(url, self.dns_cache)
        except UnsafeURLError:
            logger.warning("Blocked browser WebSocket to {}", ws.url)
            await ws.close()
            return
        ws.connect_to_server()

    @staticmethod
    def _is_main_frame(request) -> bool:
        try:
            return request.frame.parent_frame is None
        except Exception:
            # Service worker requests have no frame; never the main navigation.
            return False


class JobPageExtractor:

    @classmethod
    async def extract(
        cls,
        url: str,
    ) -> JobPage:
        if sys.platform == "win32":
            try:
                loop = asyncio.get_running_loop()
                proactor_cls = getattr(asyncio, "ProactorEventLoop", None)
                if proactor_cls and not isinstance(loop, proactor_cls):
                    logger.debug("Selector loop detected on Windows. Offloading Playwright to Proactor thread.")
                    return await asyncio.to_thread(cls._extract_in_proactor_thread, url)
            except RuntimeError:
                pass

        return await cls._extract_async(url)

    @classmethod
    def _extract_in_proactor_thread(
        cls,
        url: str,
    ) -> JobPage:
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            return loop.run_until_complete(cls._extract_async(url))
        finally:
            loop.close()

    @classmethod
    async def _extract_async(
        cls,
        url: str,
    ) -> JobPage:

        logger.info("Extracting job page: {}", url)

        client = PlaywrightClient()

        try:

            # ---------------------------------
            # Start browser
            # ---------------------------------

            browser = await client.start()

            # ---------------------------------
            # Create page (every request checked)
            # ---------------------------------

            # Service workers would bypass request routing.
            context = await browser.new_context(service_workers="block")

            guard = RequestGuard()
            await context.route("**/*", guard.handle_route)
            await context.route_web_socket("**/*", guard.handle_web_socket)

            page = await context.new_page()

            # ---------------------------------
            # Navigate
            # ---------------------------------

            try:
                await page.goto(
                    url,
                    wait_until="domcontentloaded",
                    timeout=30000,
                )
            except Exception:
                # E.g. a public page that redirects to http://127.0.0.1.
                if guard.blocked_navigation:
                    raise UnsafeURLError(BLOCKED_MESSAGE)
                raise

            # ---------------------------------
            # Wait for page
            # ---------------------------------

            try:

                await page.wait_for_load_state(
                    "networkidle",
                    timeout=10000,
                )

            except Exception:

                logger.warning(
                    "Network idle timeout reached. "
                    "Continuing with current page."
                )

            # ---------------------------------
            # Page information
            # ---------------------------------

            page_title = await page.title()

            current_url = page.url

            logger.debug("Page title: {}", page_title)
            logger.debug("Current URL: {}", current_url)

            # ---------------------------------
            # Extract visible text
            # ---------------------------------

            page_text = await page.locator(
                "body"
            ).inner_text()

            page_text = page_text.strip()

            if not page_text:

                raise ValueError(
                    "No text could be extracted "
                    "from the job page."
                )

            # ---------------------------------
            # Authentication detection
            # ---------------------------------

            title_lower = page_title.lower()
            text_lower = page_text.lower()

            login_indicators = [
                "log in",
                "login",
                "sign in",
                "sign up",
            ]

            is_login_page = any(
                indicator in title_lower
                for indicator in login_indicators
            )

            if is_login_page:

                raise ValueError(
                    "Job page requires authentication. "
                    f"Redirected to: {current_url}"
                )

            # ---------------------------------
            # Basic content validation
            # ---------------------------------

            if len(page_text) < 300:

                raise ValueError(
                    "Job page contains insufficient "
                    "content to extract a job description."
                )

            # ---------------------------------
            # Success
            # ---------------------------------

            logger.info("Extracted {} characters", len(page_text))

            return JobPage(
                url=url,
                company=None,
                job_title=None,
                job_description=page_text,
            )

        finally:

            await client.close()
