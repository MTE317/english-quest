"""Loopback-only integration test origin; never used by the published game.

A dedicated test-context header selects existing opt-in loader flags. Public
control contexts receive byte-for-byte repository files. Static cache headers
avoid re-downloading every master on each navigation during the browser test.
"""
import argparse
import json
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
FLAGS = dict(fixedEquipmentPublicRelease=True, craftingLootV1=True,
             bossCraftingV1=True, craftingNoQualityV1=True)
ENTRY = re.compile(r"/game/js/pages/[a-z0-9-]+-page\.js$")

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        path = urlsplit(self.path).path
        self.send_header("Cache-Control", "no-store" if ENTRY.fullmatch(path) else "max-age=600")
        if ENTRY.fullmatch(path):
            self.send_header("Vary", "X-EQ-Crafting-Preview")
        super().end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        if ENTRY.fullmatch(path) and self.headers.get("X-EQ-Crafting-Preview") == "1":
            try:
                original = (ROOT / path.lstrip("/")).read_text(encoding="utf-8")
            except FileNotFoundError:
                self.send_error(404)
                return
            data = original.replace('loadGameData({fixedEquipmentPublicRelease:true})',
                                    'loadGameData(' + json.dumps(FLAGS, separators=(",", ":")) + ')').encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8765)
    args = p.parse_args()
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
