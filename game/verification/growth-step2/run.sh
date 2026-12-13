#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"/../../..
xp="${1:?A..E}"; profile="${2:?campaign profile}"; mode="${3:?gear policy}"; seed="${4:?seed}"; samples="${5:?samples}"; limit="${6:?limit}"; out="${7:?output}"
shift 7
mkdir -p "$(dirname "$out")"
EQ_CAMPAIGN_COMMIT="$(git rev-parse HEAD)" node game/verification/difficulty-design/campaign-play.mjs \
  --public-audit --public-branches --trace-entry --battles="$limit" --samples="$samples" --seed-start="$seed" \
  --case="$profile" --step2-xp="$xp" --step2-gear-flow="$mode" --progress "$@" > "$out.tmp"
mv "$out.tmp" "$out"
