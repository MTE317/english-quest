"""Serve the new-skill playtest on its own local origin."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = "/data/warrior_skill_refresh.json"


class PlaytestHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        if urlsplit(self.path).path != CONFIG_PATH:
            return super().send_head()
        config = json.loads((ROOT / CONFIG_PATH[1:]).read_text(encoding="utf-8"))
        config["enabled"] = True
        payload = json.dumps(config, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        return BytesIO(payload)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()
    handler = partial(PlaytestHandler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"http://127.0.0.1:{server.server_port}/game/party.html", flush=True)
        server.serve_forever()
