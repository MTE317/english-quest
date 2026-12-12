#!/usr/bin/env bash
# Capture real naturally earned entries and replay without publishing combat changes.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [ -n "${CAPTURE:-}" ]; then
  node game/verification/final-sector-audit/isolate-bosses.mjs "$CAPTURE"
  exit
fi
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
node game/verification/difficulty-design/campaign-play.mjs --public-audit --public-branches \
  --case=public80 --battles=130 --samples=1 --trace-entry --snapshot-sites=map5_sector_zero --snapshot-repeat \
  --progress > "$dir/entries.json"
node game/verification/final-sector-audit/isolate-bosses.mjs "$dir/entries.json"
