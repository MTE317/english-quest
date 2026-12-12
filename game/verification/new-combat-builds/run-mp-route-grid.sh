#!/usr/bin/env bash
# Run from a disposable, clean checkout; production files are not modified.
set -euo pipefail
out="${1:?pass a new directory for the trial logs}"
workers="${2:-6}"
[[ "$workers" =~ ^[1-9][0-9]*$ ]] || exit 2
mkdir "$out"
out="$(cd "$out" && pwd)"
root="$(git rev-parse --show-toplevel)"
cd "$root"
verification=game/verification/new-combat-builds
campaign=game/verification/difficulty-design/campaign-play.mjs
patch="$verification/early-route.patch"
[[ "$(git hash-object "$campaign")" == 52fb3e7a53565c2ec6126a7e64d0303d183837ee ]]
git diff --quiet HEAD -- "$campaign"
python3 game/verification/combat-stage7/master.py --output "$out/master-1.json"
for scale in 0 .5; do
  node "$verification/scale-early-mp-master.mjs" "$out/master-1.json" "$scale" >"$out/master-$scale.json"
done
git apply --check --unidiff-zero "$patch"
git apply --unidiff-zero "$patch"
trap 'git apply -R --unidiff-zero "$patch"' EXIT
export out campaign
for scale in 0 .5 1; do
  for rate in 65 80 95; do
    for seed in 1 2 3; do printf '%s %s %s\n' "$scale" "$rate" "$seed"; done
  done
done | xargs -P "$workers" -n 3 bash -c '
  scale=$1 rate=$2 seed=$3
  case=finalAffinityMain
  [[ "$rate" = 80 ]] || case="$case$rate"
  EQ_STAGE7_ROUTE=three EQ_STAGE7_MASTER="$out/master-$scale.json" node "$campaign" \
    --live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate \
    --battles=60 --samples=1 --seed-start="$seed" --case="$case" --progress \
    >"$out/case-$scale-$rate-$seed.json" 2>"$out/case-$scale-$rate-$seed.log"
' trial
node "$verification/summarize-mp-route-grid.mjs" "$out" >"$out/summary.json"
