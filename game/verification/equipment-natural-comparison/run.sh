#!/bin/sh
# Same runner starts independent sessions and writes no game masters or profiles.
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$root"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
start=${SEED_START:-1}
end=$((start+${SAMPLES:-2}))
for arm in current refresh; do
  seed=$start
  while [ "$seed" -lt "$end" ]; do
    node --max-old-space-size="${HEAP_MB:-512}" game/verification/difficulty-design/campaign-play.mjs \
      --public-audit --public-branches --trace-entry --trace-sites=map5_sealed_corridor,map5_sector_zero \
      --case=public80 --battles="${BATTLES:-140}" --samples=1 \
      --seed-start="$seed" --equipment-audit="$arm" --progress > "$work/$arm-$seed.json"
    seed=$((seed+1))
  done
done
node game/verification/equipment-natural-comparison/summarize.mjs "$work"/*.json
