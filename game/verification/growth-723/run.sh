#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
policy="${1:-standard}"; rate="${2:-80}"; seed="${3:-1501}"; count="${4:-1}"; limit="${5:-220}"
out="${6:-/tmp/growth723-$policy-$rate-$seed.json}"
case "$policy" in
  beginner) profile=beginner;;
  standard|fast|normal-only) profile=standard;;
  tactical|collector) profile=expert;;
  *) echo "Unknown policy: $policy" >&2; exit 2;;
esac
mode="$policy"; [[ "$mode" != beginner ]] || mode=standard
mkdir -p "$(dirname "$out")"
EQ_GROWTH_BASELINE=723 EQ_GROWTH_POLICY="$mode" EQ_CAMPAIGN_COMMIT="$(git rev-parse HEAD)" \
  node game/verification/enemy-concepts-step2/natural-run.mjs current "$profile" "$seed" "$count" "$limit" "$rate" >"$out.tmp"
mv "$out.tmp" "$out"
