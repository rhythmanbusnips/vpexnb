#!/usr/bin/env python3
# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""
SmartBin Wokwi Serial -> HTTP Telemetry Bridge
----------------------------------------------
Reads JSON telemetry lines emitted by Wokwi ESP32 (either from stdin/pipe
or from Wokwi's RFC2217 TCP serial port 4000) and POSTs them to the SmartBin
backend at http://localhost:3001/api/iot/telemetry.

Usage:
  1) Pipe Wokwi CLI output:
       wokwi-cli | python wokwi/bridge.py
  2) Connect to Wokwi RFC2217 / TCP serial server (port 4000):
       python wokwi/bridge.py --tcp 127.0.0.1:4000
"""

import argparse
import json
import socket
import sys
import time
import urllib.error
import urllib.request

DEFAULT_ENDPOINT = "http://localhost:3001/api/iot/telemetry"


def forward_json_line(line: str, endpoint: str) -> None:
    line = line.strip()
    if not line.startswith("{") or not line.endswith("}"):
        return
    try:
        payload = json.loads(line)
    except json.JSONDecodeError:
        return

    if "binId" not in payload:
        return

    payload.setdefault("source", "wokwi-live")
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            print(f"[BRIDGE] {payload['binId']} -> {payload.get('fillPct')}% ({resp.status})")
    except urllib.error.URLError as exc:
        print(f"[BRIDGE] Failed to send telemetry: {exc}")


def run_tcp(host: str, port: int, endpoint: str) -> None:
    print(f"[BRIDGE] Connecting to Wokwi serial socket {host}:{port} -> {endpoint}")
    buf = ""
    while True:
        try:
            with socket.create_connection((host, port), timeout=5) as sock:
                print("[BRIDGE] Connected to Wokwi serial stream")
                while True:
                    chunk = sock.recv(1024)
                    if not chunk:
                        break
                    # Filter RFC2217 telnet IAC bytes and decode ASCII safely
                    text = chunk.decode("utf-8", errors="ignore")
                    buf += text
                    while "\n" in buf:
                        line, buf = buf.split("\n", 1)
                        forward_json_line(line, endpoint)
        except OSError:
            time.sleep(2)


def run_stdin(endpoint: str) -> None:
    print(f"[BRIDGE] Reading JSON telemetry lines from stdin -> {endpoint}")
    for line in sys.stdin:
        sys.stdout.write(line)
        forward_json_line(line, endpoint)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SmartBin Wokwi Serial-to-HTTP Bridge")
    parser.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    parser.add_argument("--tcp", help="Host:port for Wokwi RFC2217/TCP serial (e.g. 127.0.0.1:4000)")
    args = parser.parse_args()

    if args.tcp:
        host, port_s = args.tcp.split(":", 1)
        run_tcp(host, int(port_s), args.endpoint)
    else:
        run_stdin(args.endpoint)
