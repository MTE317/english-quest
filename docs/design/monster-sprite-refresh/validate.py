"""Validate new review sprites (never writes production assets). Requires Pillow."""
import argparse
import json
from pathlib import Path
from PIL import Image

P = argparse.ArgumentParser()
P.add_argument("manifest", type=Path)
P.add_argument("--repo", type=Path, default=Path.cwd())
opts = P.parse_args()
root = opts.repo.resolve()
obj = json.loads(opts.manifest.read_text(encoding="utf-8"))
rows = obj if isinstance(obj, list) else obj["sprites"]
sizes = {"normal": 48, "strong": 64, "boss": 72}
seen, errors = set(), []
for r in rows:
    code = r["id"]
    if code in seen:
        errors.append(f"{code}: duplicate preview code")
    seen.add(code)
    for side in ("before", "after"):
        fn = (root / r[side]).resolve()
        if not fn.is_relative_to(root) or not fn.is_file():
            errors.append(f"{code}: missing or external {side} image")
            continue
        try:
            with Image.open(fn) as im:
                im.verify()
            if side != "after":
                continue
            with Image.open(fn) as im:
                n = sizes[r["tier"]]
                if im.format != "PNG" or im.mode != "RGBA" or im.size != (n, n):
                    errors.append(f"{code}: expected RGBA PNG {n}x{n}, got {im.format} {im.mode} {im.size}")
                    continue
                alpha = im.getchannel("A")
                hist = alpha.histogram()
                if not (hist[0] > 0 and hist[255] > 0 and sum(hist[1:255]) == 0):
                    errors.append(f"{code}: opaque/transparent binary alpha required")
                bb = alpha.getbbox()
                if not bb or min(bb[0], bb[1], n-bb[2], n-bb[3]) < 2:
                    errors.append(f"{code}: need 2px clear margin")
                print(json.dumps({"code":code,"size":n,"bounds":bb,"opaque":hist[255],"partial_alpha":sum(hist[1:255])}))
        except (ValueError, OSError) as e:
            errors.append(f"{code}: cannot decode {side}: {type(e).__name__}")
if not rows:
    errors.append("No pilot sprites.")
if errors:
    raise SystemExit("\n".join(errors))
