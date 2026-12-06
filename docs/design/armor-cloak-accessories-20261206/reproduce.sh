#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1
tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT
mkdir -p results
node snapshot.mjs "$tmpdir/source.json"
python3 catalog.py "$tmpdir/source.json"
node supply.mjs "$tmpdir/supply.json"
python3 farming.py "$tmpdir/source.json" "$tmpdir/supply.json"
node performance.mjs
node quality.mjs
node combat.mjs
node stress.mjs
node resource-probes.mjs
node selection.mjs
node bonus-economy.mjs
python3 review.py "$tmpdir/source.json"
