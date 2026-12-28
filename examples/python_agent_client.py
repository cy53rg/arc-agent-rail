"""Minimal Python x402 client helper for Circle Gateway USDC endpoints backed by arc-agent-rail.

Usage:
    python examples/python_agent_client.py http://localhost:8787/api/arc-insight
"""

import base64
import json
import sys
import urllib.error
import urllib.request


def probe_x402_endpoint(url: str) -> dict:
    """Send an initial request and decode the Circle Gateway x402 PAYMENT-REQUIRED challenge."""
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return {
                "status": resp.status,
                "paid": True,
                "body": json.loads(resp.read().decode("utf-8", errors="replace")),
            }
    except urllib.error.HTTPError as err:
        raw_body = err.read().decode("utf-8", errors="replace")
        header_val = err.headers.get("payment-required") or err.headers.get("x-payment-required")
        decoded_header = None
        if header_val:
            decoded_header = json.loads(base64.b64decode(header_val).decode("utf-8"))
        return {
            "status": err.code,
            "paid": False,
            "payment_required": decoded_header,
            "body": json.loads(raw_body) if raw_body.startswith("{") else raw_body,
        }


def main() -> None:
    target = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8787/api/arc-insight"
    result = probe_x402_endpoint(target)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
