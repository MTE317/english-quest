#!/usr/bin/env bash
# Disk-only synthetic game saves. No browser IDs, live player data or game changes.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
out="${1:-/tmp/eq-job-role-audit-output}"
profile="${EQ_JOB_PROFILE:-released}"
mkdir -p "$out"
node --max-old-space-size=650 game/verification/difficulty-design/campaign-play.mjs \
 --public-audit --public-branches --case=public80 --battles=140 --samples=1 --trace-entry \
 --snapshot-sites=map1_well,map2_stoneguard_pass,map2_forest_king_gate,map5_sealed_corridor,map5_sector_zero \
 --progress >"$out/arrival-input.json"
runner=game/verification/job-role-audit/measure.mjs
node --max-old-space-size=550 "$runner" --profile="$profile" --seeds=2 --capture="$out/arrival-input.json" >"$out/fixture-raw.json"
node --max-old-space-size=550 "$runner" --profile="$profile" --seeds=2 --natural-only --capture="$out/arrival-input.json" \
 --natural-jobs=dark_knight,berserker,druid,warrior_monk,shrine_maiden,saint,puppeteer,machinist >"$out/earned-raw.json"
node --max-old-space-size=520 "$runner" --profile="$profile" --seeds=2 --signature --context=boss --jobs=puppeteer,machinist >"$out/signature-raw.json"
if [ "$profile" = released ]; then
  node --max-old-space-size=520 "$runner" --profile="$profile" --seeds=2 --shield-probe --context=boss --jobs=knight,paladin >"$out/shield-raw.json"
fi
