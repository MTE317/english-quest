#!/usr/bin/env bash
# Run from a disposable checkout.
set -euo pipefail
out="${1:?pass a new directory for trial logs}"
workers="${2:-6}"
[[ "$workers" =~ ^[1-9][0-9]*$ ]]
mkdir "$out"
out="$(cd "$out" && pwd)"
cd "$(git rev-parse --show-toplevel)"
verification=game/verification/new-combat-builds
campaign=game/verification/difficulty-design/campaign-play.mjs
early="$verification/early-route.patch"
telemetry="$verification/route-mp-telemetry.patch"
[[ "$(git hash-object "$campaign")" == 52fb3e7a53565c2ec6126a7e64d0303d183837ee ]]
git diff --quiet HEAD -- "$campaign"
python3 game/verification/combat-stage7/master.py --output "$out/master-1.json"
for scale in 0 .5; do
  node "$verification/scale-early-mp-master.mjs" "$out/master-1.json" "$scale" >"$out/master-$scale.json"
done
git apply --check --unidiff-zero "$early"
git apply --unidiff-zero "$early"
trap 'git apply -R --unidiff-zero "$early"' EXIT
git apply --check --unidiff-zero "$telemetry"
git apply --unidiff-zero "$telemetry"
trap 'git apply -R --unidiff-zero "$telemetry"; git apply -R --unidiff-zero "$early"' EXIT
export out campaign
for rate in 65 80 95; do
  for arm in '0 three' '.5 three' '1 three' '0 single' '.5 single' '1 live'; do
    echo "$arm $rate"
  done
done | xargs -P "$workers" -n 3 bash -c '
  scale=$1 mode=$2 rate=$3
  seed=1 case=finalAffinityMain
  if [[ "$rate" = 65 ]]; then seed=2; case="${case}65"; fi
  if [[ "$rate" = 95 ]]; then seed=3; case="${case}95"; fi
  EQ_STAGE7_ROUTE="$mode" EQ_STAGE7_MASTER="$out/master-$scale.json" node "$campaign" \
    --live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate \
    --battles=140 --samples=1 --seed-start="$seed" --case="$case" --progress \
    >"$out/route-$scale-$mode-$rate.json" 2>"$out/route-$scale-$mode-$rate.log"
' trial
node "$verification/summarize-route-mp-sustain.mjs" "$out" >"$out/summary.json"
