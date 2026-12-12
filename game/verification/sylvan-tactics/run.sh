#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
dir=game/verification/sylvan-tactics
shared=game/verification/new-combat-builds
campaign=game/verification/difficulty-design/campaign-play.mjs
out="$(mkdir -p "${1:?output directory required}" && cd "$1" && pwd)"
workers=${2:-3}
git diff --quiet HEAD -- "$campaign" || { echo 'Use an unmodified disposable worktree.' >&2; exit 1; }
for patch in "$shared/early-route.patch" "$shared/route-mp-telemetry.patch" "$dir/campaign-tactics.patch"; do
  git apply --check --unidiff-zero "$patch"
  git apply --unidiff-zero "$patch"
  applied+=("$patch")
  trap 'for ((i=${#applied[@]}-1;i>=0;i--)); do git apply -R --unidiff-zero "${applied[i]}"; done' EXIT
done
python3 game/verification/combat-stage7/master.py --output "$out/master.json"
node "$shared/scale-early-mp-master.mjs" "$out/master.json" .5 >"$out/half.json"
export dir out campaign
for mode in baseline supply hold both; do
  printf '%s\n' "65 2 $mode" "80 1 $mode" "95 3 $mode"
done | xargs -P "$workers" -n3 bash -e -c '
  rate=$1 seed=$2 mode=$3 case=finalAffinityMain
  [[ $rate = 80 ]] || case="$case$rate"
  EQ_SYLVAN_ALL=1 EQ_SYLVAN_TACTICS="$mode" EQ_STAGE7_ROUTE=three EQ_STAGE7_MASTER="$out/half.json" \
    node "$campaign" --live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate \
      --battles=140 --samples=1 --seed-start="$seed" --case="$case" --snapshot-sites=map2_forest_king_gate \
      >"$out/$mode-$rate.json"
  if [[ $mode = baseline ]]; then
    node "$dir/replay.mjs" "$out/$mode-$rate.json" "$out/half.json" >"$out/replay-$rate.json"
  fi
' run
python3 "$dir/summarize.py" "$out"
