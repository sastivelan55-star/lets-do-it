"""Unit tests for rate limiting and payload size protection in news-backend/main.py."""

import asyncio
import json
import sys
import unittest
from typing import Any, Dict, List, Tuple

from database import init_db
from main import (
    BRIEFING_RATE_LIMIT_MAX,
    MAX_QUERY_STRING_LENGTH,
    MAX_REQUEST_BODY_BYTES,
    NEWS_RATE_LIMIT_MAX,
    app,
    reset_rate_limits,
)


async def call_asgi(
    method: str,
    path: str,
    query_string: str = "",
    headers: Dict[str, str] | None = None,
    body: bytes = b"",
) -> Tuple[int, Dict[str, str], bytes]:
    raw_headers: List[Tuple[bytes, bytes]] = [
        (k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in (headers or {}).items()
    ]
    scope: Dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": query_string.encode("latin-1"),
        "headers": raw_headers,
        "client": ("127.0.0.1", 50000),
        "server": ("testserver", 80),
    }

    sent_messages: List[Dict[str, Any]] = []
    body_sent = False

    async def receive() -> Dict[str, Any]:
        nonlocal body_sent
        if not body_sent:
            body_sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message: Dict[str, Any]) -> None:
        sent_messages.append(message)

    await app(scope, receive, send)

    start_msg = next(m for m in sent_messages if m["type"] == "http.response.start")
    resp_headers = {
        k.decode("latin-1").lower(): v.decode("latin-1")
        for k, v in start_msg.get("headers", [])
    }
    resp_body = b"".join(
        m.get("body", b"") for m in sent_messages if m["type"] == "http.response.body"
    )
    return int(start_msg["status"]), resp_headers, resp_body


class NewsBackendRateAndPayloadTests(unittest.TestCase):
    def setUp(self) -> None:
        init_db()
        reset_rate_limits()

    def test_cors_and_payload_bounds(self) -> None:
        async def run() -> None:
            status_403, _, _ = await call_asgi(
                "GET", "/health", headers={"Origin": "https://evil.example"}
            )
            self.assertEqual(status_403, 403)

            oversized_query = "q=" + ("a" * (MAX_QUERY_STRING_LENGTH + 10))
            status_414, _, _ = await call_asgi("GET", "/news", query_string=oversized_query)
            self.assertEqual(status_414, 414)

            huge_body = b"x" * (MAX_REQUEST_BODY_BYTES + 10)
            status_413_header, _, _ = await call_asgi(
                "POST",
                "/fetch-now",
                headers={
                    "Content-Type": "application/json",
                    "Content-Length": str(len(huge_body)),
                },
                body=huge_body,
            )
            self.assertEqual(status_413_header, 413)

            status_413_stream, _, _ = await call_asgi(
                "POST",
                "/fetch-now",
                headers={"Content-Type": "application/json"},
                body=huge_body,
            )
            self.assertEqual(status_413_stream, 413)

        asyncio.run(run())

    def test_per_ip_rate_limit_and_retry_after(self) -> None:
        async def run() -> None:
            ip_headers = {"X-Forwarded-For": "198.51.100.42", "Origin": "http://localhost:5173"}
            for i in range(NEWS_RATE_LIMIT_MAX):
                status, hdrs, _ = await call_asgi("GET", "/health", headers=ip_headers)
                self.assertEqual(status, 200)
                self.assertEqual(hdrs.get("x-ratelimit-limit"), str(NEWS_RATE_LIMIT_MAX))
                self.assertEqual(
                    hdrs.get("x-ratelimit-remaining"),
                    str(NEWS_RATE_LIMIT_MAX - i - 1),
                )

            status_429, hdrs_429, body_429 = await call_asgi("GET", "/health", headers=ip_headers)
            self.assertEqual(status_429, 429)
            self.assertGreaterEqual(int(hdrs_429.get("retry-after", "0")), 1)
            self.assertEqual(hdrs_429.get("access-control-allow-origin"), "http://localhost:5173")
            parsed = json.loads(body_429.decode("utf-8"))
            self.assertIn("Too Many Requests", parsed.get("error", ""))

            status_other, _, _ = await call_asgi(
                "GET", "/health", headers={"X-Forwarded-For": "198.51.100.99"}
            )
            self.assertEqual(status_other, 200)
            self.assertEqual(BRIEFING_RATE_LIMIT_MAX, 20)

        asyncio.run(run())


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(NewsBackendRateAndPayloadTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    sys.exit(0 if result.wasSuccessful() else 1)
