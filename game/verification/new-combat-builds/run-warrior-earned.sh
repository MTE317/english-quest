#!/usr/bin/env bash
# Copy the campaign harness in its own directory so relative imports stay valid.
set -euo pipefail
out="${1:?pass a new directory for generated evidence}"
mkdir "$out"
out="$(cd "$out" && pwd)"
cd "$(git rev-parse --show-toplevel)"
original=game/verification/difficulty-design/campaign-play.mjs
scratch="$(mktemp --suffix=.mjs "${original%.mjs}.capture.XXXXXX")"
trap 'rm -f -- "$scratch"' EXIT
python3 - "$original" "$scratch" <<'PY'
from pathlib import Path
from sys import argv
old = '(snapshotSitesArg.includes(node.id)&&b.enemies.some(e=>e.boss&&!e.bounty)))'
new = '(snapshotSitesArg.includes(node.id)&&!b.enemies.some(e=>e.bounty)))'
source = Path(argv[1]).read_text()
assert source.count(old) == 1, "recheck capture insertion point"
Path(argv[2]).write_text(source.replace(old,new))
PY
python3 game/verification/combat-stage7/master.py --output "$out/master.json"
pids=()
for task in 1:finalAffinityMain 2:finalAffinityMain65 3:finalAffinityMain95; do
  seed="${task%%:*}"
  node "$scratch" --samples=1 --battles=100 --seed-start="$seed" --case="${task#*:}" \
    --snapshot-sites=map1_well,map2_stoneguard_pass,map2_forest_king_gate \
    --live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate \
    >"$out/natural-$seed.json" &
  pids+=("$!")
done
for child in "${pids[@]}"; do wait "$child"; done
node game/verification/new-combat-builds/warrior-earned-replay.mjs "$out/master.json" --compact \
  "$out/natural-1.json" "$out/natural-2.json" "$out/natural-3.json" >"$out/summary.json"
