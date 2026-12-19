#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
out="$(realpath -m "${1:-./status-lab-output}")"
mkdir -p "$out"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
touch "$tmp/.status-design-scratch"
git -C "$root" archive 979ab73b4fa698f455ca6d75f1b9d29d0d538a91 game data sim | tar -x -C "$tmp"
mkdir -p "$tmp/game/verification/status-redesign"
cp "$root/game/verification/status-redesign/"{run.mjs,candidate.json,patch-engine.py} "$tmp/game/verification/status-redesign/"
python3 "$tmp/game/verification/status-redesign/patch-engine.py" "$tmp"
cd "$tmp"
node game/verification/status-redesign/run.mjs probe "$out/probe.json"
node game/verification/status-redesign/run.mjs verify "$out/verify.json"
for mode in battle stress bossstress battleB; do
  n=4; [[ "$mode" != bossstress && "$mode" != battleB ]] || n=2
  pids=()
  for shard in 0 1 2 3; do
    node game/verification/status-redesign/run.mjs "$mode" "$out/$mode-$shard.json" "$shard" 4 "$n" &
    pids+=("$!")
  done
  for pid in "${pids[@]}"; do wait "$pid"; done
done
