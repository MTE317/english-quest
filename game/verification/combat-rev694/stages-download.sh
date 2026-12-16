#!/usr/bin/env bash
# Recover the exact post-#694 four-revision corpus, independent of hosted fan-in.
set -euo pipefail
if (( $# != 2 )); then
  printf 'Usage: bash %s NEW_INPUT_DIR OUTPUT_DIR\n' "$0" >&2
  exit 2
fi
repo=MTE317/english-quest
input=$1
output=$2
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ -e "$input" || -e "$output" ]]; then
  printf 'Use fresh input and output directories (partial downloads cannot be reused).\n' >&2
  exit 2
fi
mkdir -p -- "$input" "$output"
gh run download 49672290401 --repo "$repo" --pattern 'rev694-stage-*' --dir "$input/original"
# Original jobs for these two shard-0 revisions did not publish data.
gh run download 49705063456 --repo "$repo" --pattern 'rev694-stage-recovery-live-*-0' --dir "$input/live0"
gh run download 49736286488 --repo "$repo" --pattern 'rev694-stage-recovery-fix-*-0' --dir "$input/fix0"
# Two seeds for the only remaining failed job are re-run independently.
gh run download 49768504940 --repo "$repo" --pattern 'rev694-stage-recovery-live-*-6' --dir "$input/live6"
# Fails on any missing or duplicate slice before accepting full coverage.
python3 "$script_dir/stages-aggregate.py" "$input" "$output"
