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
parser.add_argument("--stars", type=int, default=1, choices=range(1, 8))
parser.add_argument("--cloaks-accessories", action="store_true")
args = parser.parse_args()
if args.stars > 1 and not (ROOT / f"data/star{args.stars}_equipment_trial.json").is_file():
    parser.error("This branch does not contain the requested star")


class Trial(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        trial_paths = {"/data/intro_equipment_trial.json", *(
            f"/data/star{star}_equipment_trial.json" for star in range(2, args.stars + 1)
        )}
        if args.cloaks_accessories:
            trial_paths.add("/data/cloak_accessory_equipment_trial.json")
        if path not in trial_paths:
            return super().do_GET()
        data = json.loads((ROOT / path[1:]).read_text())
        config = {**data, "enabled": True}
        if path == "/data/intro_equipment_trial.json":
            config.update(maxStar=args.stars, decorators=args.cloaks_accessories, publish=False)
        payload = json.dumps(config).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


with http.server.ThreadingHTTPServer(("127.0.0.1", args.port), functools.partial(Trial, directory=ROOT)) as server:
    print(f"http://127.0.0.1:{args.port}/game/party.html", flush=True)
    server.serve_forever()
