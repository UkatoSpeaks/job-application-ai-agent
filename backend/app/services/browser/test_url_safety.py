"""
SSRF guard tests; DNS and the browser are mocked.

Run from backend/:
    python -m unittest app.services.browser.test_url_safety -v
"""

import os
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from app.services.browser import url_safety
from app.services.browser.job_page import RequestGuard
from app.services.browser.url_safety import BLOCKED_MESSAGE, UnsafeURLError, check_url


PUBLIC_IP = "93.184.215.14"

# Hostname → addresses, standing in for DNS.
DNS = {
    "jobs.example.com": [PUBLIC_IP, "2606:2800:21f:cb07:6820:80da:af6b:8b2c"],
    "internal.example.com": ["10.1.2.3"],
    "mixed.example.com": [PUBLIC_IP, "192.168.1.10"],
    "mapped.example.com": ["::ffff:169.254.169.254"],
}


async def fake_resolve(host):
    if host not in DNS:
        raise OSError("Name or service not known")
    return DNS[host]


class URLSafetyTestCase(unittest.IsolatedAsyncioTestCase):

    def setUp(self):
        for target in (
            patch.object(url_safety, "resolve", side_effect=fake_resolve),
            patch.object(url_safety.settings, "ALLOW_PRIVATE_JOB_URLS", False),
        ):
            target.start()
            self.addCleanup(target.stop)

    async def assertBlocked(self, url, message=BLOCKED_MESSAGE):
        with self.assertRaises(UnsafeURLError, msg=url) as ctx:
            await check_url(url)
        self.assertEqual(str(ctx.exception), message)


class CheckURLTest(URLSafetyTestCase):

    async def test_public_urls_are_allowed(self):
        for url in (
            "https://jobs.example.com/ai-engineer",
            "http://jobs.example.com:80/x",
            "https://jobs.example.com:443/x",
            "https://JOBS.example.com./x",
            f"https://{PUBLIC_IP}/x",
        ):
            with self.subTest(url=url):
                await check_url(url)

    async def test_private_and_local_addresses_are_blocked(self):
        for url in (
            "http://localhost/",
            "http://localhost:3000/sample-jobs/ai-engineer.html",
            "http://api.localhost/",
            "http://127.0.0.1/",
            "http://10.0.0.5/",
            "http://172.16.0.1/",
            "http://192.168.0.1/",
            "http://169.254.169.254/latest/meta-data/",
            "http://100.64.0.1/",       # carrier-grade NAT
            "http://0.0.0.0/",
            "http://224.0.0.1/",        # multicast
            "http://[::1]/",
            "http://[fe80::1]/",        # link-local
            "http://[fd00::1]/",        # unique local
            "http://[::ffff:127.0.0.1]/",
            "http://[::ffff:7f00:1]/",
            # Legacy IPv4 forms browsers read as 127.0.0.1.
            "http://2130706433/",
            "http://0x7f000001/",
            "http://0177.0.0.1/",
            "http://127.1/",
            # Hostnames resolving to a private address (any of them).
            "https://internal.example.com/",
            "https://mixed.example.com/",
            "https://mapped.example.com/",
        ):
            with self.subTest(url=url):
                await self.assertBlocked(url)

    async def test_other_ports_are_blocked(self):
        for url in ("https://jobs.example.com:8443/", "http://jobs.example.com:22/"):
            with self.subTest(url=url):
                await self.assertBlocked(url)

    async def test_credentials_and_bad_schemes_are_rejected(self):
        await self.assertBlocked(
            "https://user:pass@jobs.example.com/",
            "Job URLs with a username or password aren't supported.",
        )
        for url in ("ftp://jobs.example.com/", "file:///etc/passwd", "https://", "http://x:99999/"):
            with self.subTest(url=url):
                await self.assertBlocked(url, "Invalid job URL.")

    async def test_unknown_host_is_rejected(self):
        await self.assertBlocked(
            "https://no-such-host.example.com/",
            "Could not find this website. Please check the job URL.",
        )

    async def test_everything_allowed_with_allow_private_job_urls(self):
        with patch.object(url_safety.settings, "ALLOW_PRIVATE_JOB_URLS", True):
            for url in (
                "http://localhost:3000/sample-jobs/ai-engineer.html",
                "http://127.0.0.1:8000/",
                "http://169.254.169.254/",
                "http://[::1]/",
                "https://internal.example.com:8443/",
            ):
                with self.subTest(url=url):
                    await check_url(url)

    async def test_dns_results_are_cached_per_run(self):
        cache = {}
        await check_url("https://jobs.example.com/a", cache)
        await check_url("https://jobs.example.com/b", cache)
        self.assertEqual(url_safety.resolve.await_count, 1)
        self.assertEqual(cache, {"jobs.example.com": False})


def fake_route(url, responses, navigation=True):
    """A Playwright route whose fetch returns the given (status, location) pairs in turn."""
    route = MagicMock()
    route.request.url = url
    route.request.is_navigation_request.return_value = navigation
    route.request.frame.parent_frame = None
    route.abort = AsyncMock()
    route.continue_ = AsyncMock()
    route.fulfill = AsyncMock()

    def response(status, location=None):
        r = MagicMock(status=status)
        r.headers = {"location": location} if location else {}
        return r

    route.fetch = AsyncMock(side_effect=[response(*r) for r in responses])
    return route


class RequestGuardTest(URLSafetyTestCase):

    async def test_public_request_is_fetched_and_fulfilled(self):
        guard = RequestGuard()
        route = fake_route("https://jobs.example.com/job", [(200,)])
        await guard.handle_route(route)

        route.fetch.assert_awaited_once_with(url="https://jobs.example.com/job", max_redirects=0)
        route.fulfill.assert_awaited_once()
        route.abort.assert_not_awaited()
        self.assertFalse(guard.blocked_navigation)

    async def test_redirect_to_private_address_is_blocked(self):
        guard = RequestGuard()
        route = fake_route(
            "https://jobs.example.com/job",
            [(302, "http://127.0.0.1/admin")],
        )
        await guard.handle_route(route)

        route.abort.assert_awaited_once_with("blockedbyclient")
        route.fulfill.assert_not_awaited()
        self.assertTrue(guard.blocked_navigation)

    async def test_relative_public_redirect_is_followed_and_checked(self):
        guard = RequestGuard()
        route = fake_route(
            "https://jobs.example.com/old",
            [(301, "/new"), (302, "https://internal.example.com/")],
        )
        await guard.handle_route(route)

        self.assertEqual(
            [c.kwargs["url"] for c in route.fetch.await_args_list],
            ["https://jobs.example.com/old", "https://jobs.example.com/new"],
        )
        route.abort.assert_awaited_once_with("blockedbyclient")

    async def test_blocked_subresource_does_not_mark_the_navigation(self):
        guard = RequestGuard()
        route = fake_route("http://169.254.169.254/latest/meta-data/", [], navigation=False)
        await guard.handle_route(route)

        route.abort.assert_awaited_once_with("blockedbyclient")
        route.fetch.assert_not_awaited()
        self.assertFalse(guard.blocked_navigation)

    async def test_non_network_urls_pass_through(self):
        route = fake_route("data:text/plain,hi", [])
        await RequestGuard().handle_route(route)
        route.continue_.assert_awaited_once()

    async def test_websocket_to_private_address_is_closed(self):
        guard = RequestGuard()
        for url, allowed in (("wss://jobs.example.com/ws", True), ("ws://127.0.0.1:9000/", False)):
            with self.subTest(url=url):
                ws = MagicMock(url=url, close=AsyncMock())
                await guard.handle_web_socket(ws)
                self.assertEqual(ws.connect_to_server.called, allowed)
                self.assertEqual(ws.close.called, not allowed)


if __name__ == "__main__":
    unittest.main()
