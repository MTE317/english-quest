#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"/../../..
arm=${1:-standard}
start=${2:-1}
samples=${3:-4}
horizon=${4:-300}
out=${5:-"/tmp/growth-$arm-$start.json"}
mkdir -p "$(dirname "$out")"
EQ_CAMPAIGN_COMMIT="$(git rev-parse HEAD)" node game/verification/difficulty-design/campaign-play.mjs --public-audit --public-branches \
  --trace-entry --battles="$horizon" --samples="$samples" --seed-start="$start" --case="$arm" --progress > "$out.tmp"
mv "$out.tmp" "$out"
