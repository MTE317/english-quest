#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
out="$(mkdir -p "${1:?output directory required}" && cd "$1" && pwd)"
count="${2:-6}"
source=game/verification/difficulty-design/campaign-play.mjs
scratch="$(mktemp --suffix=.mjs "${source%.mjs}.map1-affinity.XXXXXX")"
trap 'rm -f -- "$scratch"' EXIT
python3 - "$source" "$scratch" <<'PY'
from pathlib import Path
from sys import argv
old='(snapshotSitesArg.includes(node.id)&&b.enemies.some(e=>e.boss&&!e.bounty)))'
new='(snapshotSitesArg.includes(node.id)&&!b.enemies.some(e=>e.bounty)))'
src=Path(argv[1]).read_text()
assert src.count(old)==1, 'campaign capture insertion point changed'
Path(argv[2]).write_text(src.replace(old,new))
PY
node "$scratch" --samples="$count" --battles=60 --seed-start=1 --case=base \
  --snapshot-sites=map1_grassland,map1_well,map1_woods,map1_old_road,map1_hill,map1_highway,map1_field,map1_valley,map1_castle \
  >"$out/earned.json"
node game/verification/map1-affinity-preview/replay.mjs "$out/earned.json" >"$out/results.json"
