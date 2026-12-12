#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
out="$(mkdir -p "${1:?output directory required}" && cd "$1" && pwd)"
campaign=game/verification/difficulty-design/campaign-play.mjs
shared=game/verification/new-combat-builds
dir=game/verification/stage7-sylvan-route
git diff --quiet HEAD -- "$campaign" || { echo "Use an unmodified disposable worktree." >&2; exit 1; }
applied=()
trap 'for ((i=${#applied[@]}-1;i>=0;i--)); do git apply -R --unidiff-zero "${applied[i]}"; done' EXIT
for p in "$shared/early-route.patch" "$shared/route-mp-telemetry.patch" "$dir/natural-campaign.patch"; do
  git apply --check --unidiff-zero "$p"
  git apply --unidiff-zero "$p"
  applied+=("$p")
done
python3 game/verification/combat-stage7/master.py --output "$out/master.json"
node "$shared/scale-early-mp-master.mjs" "$out/master.json" .5 >"$out/half.json"
for profile in current authored; do
  EQ_SYLVAN_ROUTE="$profile" EQ_STAGE7_ROUTE=three EQ_STAGE7_MASTER="$out/half.json" \
    node "$campaign" --live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate \
    --battles=100 --samples=1 --seed-start=1 --case=finalAffinityMain --snapshot-sites=map2_forest_king_gate \
    >"$out/route-sylvan-$profile.json"
done
python3 "$dir/summary.py" "$out"
