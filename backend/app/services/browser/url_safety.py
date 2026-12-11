"""
SSRF guard for job URLs: the server opens them in a real browser and returns
what it reads, so a URL must not reach private, local or cloud-metadata hosts.

Used twice: on the submitted URL (normalize_job_url) and on every request the
browser makes for it, redirects included (JobPageExtractor).
"""

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

from app.core.config import settings


BLOCKED_MESSAGE = "This URL points to a private or local address and can't be analyzed."

ALLOWED_SCHEMES = {"http", "https"}
ALLOWED_PORTS = {None, 80, 443}


class UnsafeURLError(ValueError):
    """The URL may not be fetched; str(e) is the message for the user (a 400)."""


def is_blocked_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return (
        not ip.is_global
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def literal_ip(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    """The IP a host string stands for without DNS, as browsers read it.

    inet_aton also accepts the legacy IPv4 forms browsers accept:
    "2130706433", "0x7f.1", "0177.0.0.1" are all 127.0.0.1.
    """
    try:
        return ipaddress.ip_address(host)
    except ValueError:
        pass
    try:
        return ipaddress.IPv4Address(socket.inet_aton(host))
    except OSError:
        return None


async def resolve(host: str) -> list[str]:
    """Every A/AAAA address for host."""
    infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    return [info[4][0] for info in infos]


async def check_url(url: str, dns_cache: dict[str, bool] | None = None) -> None:
    """Raise UnsafeURLError unless url is safe for the server to fetch.

    dns_cache maps host → blocked, so one browser run resolves each host once.
    """
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise UnsafeURLError("Invalid job URL.")

    if parts.scheme not in ALLOWED_SCHEMES or not parts.hostname:
        raise UnsafeURLError("Invalid job URL.")

    if parts.username is not None or parts.password is not None:
        raise UnsafeURLError("Job URLs with a username or password aren't supported.")

    if settings.ALLOW_PRIVATE_JOB_URLS:
        return

    if port not in ALLOWED_PORTS:
        raise UnsafeURLError(BLOCKED_MESSAGE)

    host = parts.hostname.rstrip(".").lower()

    if dns_cache is not None and host in dns_cache:
        blocked = dns_cache[host]
    else:
        blocked = await is_blocked_host(host)
        if dns_cache is not None:
            dns_cache[host] = blocked

    if blocked:
        raise UnsafeURLError(BLOCKED_MESSAGE)


async def is_blocked_host(host: str) -> bool:
    # Chromium maps these to loopback itself, whatever DNS says.
    if host == "localhost" or host.endswith(".localhost"):
        return True

    ip = literal_ip(host)
    if ip is not None:
        return is_blocked_ip(ip)

    try:
        addresses = await resolve(host)
    except OSError:
        raise UnsafeURLError("Could not find this website. Please check the job URL.")

    # Any private address blocks the host: the browser may connect to any of them.
    # Zone IDs (fe80::1%en0) are link-local anyway; strip them so they parse.
    return not addresses or any(
        is_blocked_ip(ipaddress.ip_address(address.split("%", 1)[0]))
        for address in addresses
    )
