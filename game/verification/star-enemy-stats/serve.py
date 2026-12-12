"""Local opt-in only; never edit the production balance.json."""
import argparse
import functools
import http.server
import json
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--stars", type=int, nargs="+", choices=range(3, 8), default=[3])
parser.add_argument("--port", type=int, default=8897)
args = parser.parse_args()
if len(set(args.stars)) != len(args.stars):
    parser.error("Specify each star once")
sources = [HERE / f"star{star}.json" for star in args.stars]
if not all(path.is_file() for path in sources):
    parser.error("A requested star is not implemented on this branch")
archives = [path for star in args.stars for path in sorted(HERE.glob(f"star{star}-v*.json"))]
profiles = [json.loads(path.read_text(encoding="utf-8-sig")) for path in sources]
profiles += [{**json.loads(path.read_text(encoding="utf-8-sig")), "enabled": False}
             for path in archives]


class TrialHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path != "/data/balance.json":
            return super().do_GET()
        balance = json.loads((ROOT / "data/balance.json").read_text(encoding="utf-8-sig"))
        payload = json.dumps({**balance, "encounter_stat_preview": profiles}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


with http.server.ThreadingHTTPServer(("127.0.0.1", args.port),
        functools.partial(TrialHandler, directory=ROOT)) as server:
    print(f"http://127.0.0.1:{args.port}/game/", flush=True)
    server.serve_forever()
