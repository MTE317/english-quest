#!/bin/bash
# Run from repository root of 20e897d (before gold changes).
# Pass evidence directory and a new empty output path.
set -euo pipefail
source="$(realpath "$1")"
evidence="$(mktemp -d)"
trap 'rm -rf "$evidence"' EXIT
for f in "$source"/*.jsonl.gz; do gzip -dc "$f" > "$evidence/$(basename "$f" .gz)"; done
output="$(realpath -m "$2")"
mkdir -p "$output"
# Frozen fixture is intentionally synthetic: same current ★, quality 0,
# initial six jobs at mid-star Lv, real equip/weight/capacity rules, 2 candidate stones/member.
# Use exact rows from each measurement arm to replay only completed observations.
MODE=matched DRAWS=2 REPRESENTATIVE=1 ROLE_SITES=1 ACCURACIES=1,.9,.8 FIXTURE_INPUT="$evidence/fixtures-q0.jsonl" ONLY_CASES="$evidence/early-battles.jsonl" OUT="$output/early.jsonl" KITS="$output/early-kits.jsonl" node game/verification/phase-bf/native-comparison.mjs 1 2 3
MODE=matched DRAWS=1 REPRESENTATIVE=1 ROLE_SITES=1 ACCURACIES=.8 FIXTURE_INPUT="$evidence/fixtures-q0.jsonl" ONLY_CASES="$evidence/late-battles.jsonl" OUT="$output/late.jsonl" KITS="$output/late-kits.jsonl" node game/verification/phase-bf/native-comparison.mjs $(seq 3 12)
