#!/usr/bin/env bash
# Rebuild source fixtures from an actual standard/natural campaign. Work only in a disposable clone.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
base=${1:-f5d145b6596f1fb69012dd4bc812313c2d8a4841}
out=${2:-/tmp/eq17-recommend-output}
script="$root/game/verification/step17-recommend/replay.mjs"
mkdir -p "$out"
out=$(realpath "$out")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone --quiet --shared --no-checkout "$root" "$tmp/game"
git -C "$tmp/game" checkout --quiet --detach "$base"
cd "$tmp/game"
mkdir -p game/verification/step17-recommend
cp "$script" game/verification/step17-recommend/replay.mjs
python3 - <<'PY'
from pathlib import Path
p = Path("game/verification/difficulty-design/campaign-play.mjs")
source = p.read_text()
def insert(old, new):
    global source
    assert source.count(old) == 1, old
    source = source.replace(old, new)
insert("import { readFileSync } from 'node:fs';", "import { readFileSync, appendFileSync } from 'node:fs';")
anchor = "  for(const m of g.party){\n   const id=m.job+'_A01', skill=data.skills.get(id);"
insert(anchor, "  if(process.env.EQ17_TOWN) appendFileSync(process.env.EQ17_TOWN,JSON.stringify({battle:a.battles,trip:a.trips,game:g})+'\\n');\n"+anchor)
p.write_text(source)
p = Path("game/js/character.js")
source = p.read_text()
needle = "preview.ref(member.equip.weapon, rules.hybrid_mag_rate ?? 0)"
assert source.count(needle) == 1, needle
p.with_name(".step17-old-character.js").write_text(source.replace(needle, "preview.ref(rules.hybrid_mag_rate ?? 0)"))
PY
for seed in 1 401; do
  : > "$out/town-$seed.jsonl"
  EQ17_TOWN="$out/town-$seed.jsonl" node game/verification/difficulty-step12/run.mjs A standard "$seed" 1 35 80 > "$out/campaign-$seed.json" &
  pids+=("$!")
done

: > "$out/town-late.jsonl"
EQ17_TOWN="$out/town-late.jsonl" node game/verification/difficulty-step12/run.mjs A standard 1 1 102 80 > "$out/campaign-late.json" &
pids+=("$!")
for pid in "${pids[@]}"; do wait "$pid"; done
node game/verification/step17-recommend/replay.mjs "$out" "file://$tmp/game/game/js/.step17-old-character.js" ${EQ17_SEEDS:-12} > "$out/replay.jsonl"
EQ17_LATE=86 node game/verification/step17-recommend/replay.mjs "$out" "file://$tmp/game/game/js/.step17-old-character.js" ${EQ17_SEEDS:-12} >> "$out/replay.jsonl"
python3 "$root/game/verification/step17-recommend/summarize.py" "$out/replay.jsonl" > "$out/summary.csv"
