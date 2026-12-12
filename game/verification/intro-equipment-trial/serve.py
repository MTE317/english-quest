"""Serve a fresh, local-only trial without changing the checked-in flag."""
import argparse
import functools
import http.server
import json
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=8892)
args = parser.parse_args()


class Trial(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path != "/data/intro_equipment_trial.json":
            return super().do_GET()
        data = json.loads((ROOT / "data/intro_equipment_trial.json").read_text())
        payload = json.dumps({**data, "enabled": True}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


with http.server.ThreadingHTTPServer(("127.0.0.1", args.port), functools.partial(Trial, directory=ROOT)) as server:
    print(f"http://127.0.0.1:{args.port}/game/party.html", flush=True)
    server.serve_forever()
