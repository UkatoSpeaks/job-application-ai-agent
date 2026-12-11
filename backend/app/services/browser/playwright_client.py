from loguru import logger
from playwright.async_api import (
    async_playwright,
    Browser,
    Playwright,
)


class PlaywrightClient:

    def __init__(self):
        self.playwright: Playwright | None = None
        self.browser: Browser | None = None

    async def start(self) -> Browser:

        self.playwright = (
            await async_playwright().start()
        )

        try:
            self.browser = (
                await self.playwright.chromium.launch(
                    headless=True
                )
            )
        except Exception as e:
            # Installing here would block the server for minutes; install at build/setup time instead.
            await self.close()
            raise RuntimeError(
                "Browser is not available on the server. "
                "Run `playwright install chromium` in the backend environment."
            ) from e

        logger.debug("Playwright browser started.")

        return self.browser

    async def close(self):

        if self.browser is not None:
            await self.browser.close()
            self.browser = None

        if self.playwright is not None:
            await self.playwright.stop()
            self.playwright = None

        logger.debug("Playwright closed.")