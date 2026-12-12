#!/bin/sh
# Same runner starts independent sessions and writes no game masters or profiles.
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$root"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
for arm in current refresh; do
  node game/verification/difficulty-design/campaign-play.mjs --public-audit --public-branches \
    --trace-entry --trace-sites=map5_sealed_corridor,map5_sector_zero \
    --case=public80 --battles="${BATTLES:-180}" --samples="${SAMPLES:-2}" \
    --seed-start="${SEED_START:-1}" --equipment-audit="$arm" --progress > "$work/$arm.json"
done
node game/verification/equipment-natural-comparison/summarize.mjs "$work/current.json" "$work/refresh.json"
