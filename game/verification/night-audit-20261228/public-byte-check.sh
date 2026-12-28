#!/usr/bin/env bash
# Read-only public GitHub Pages asset comparison against an exact fetched Git ref.
# Run from repository root. No browser save or production write.
set -euo pipefail
ref="${1:-a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f}"
url=https://mte317.github.io/english-quest
dir=$(mktemp -d);trap 'rm -rf "$dir"' EXIT
paths="$(sed -n '2,$p' game/verification/night-audit-20261228/public-byte-check.csv | cut -d, -f1)"
echo "path,http_status,public_sha256,main_sha256,bytes_match"
while IFS= read -r p; do
  code=$(curl -L --max-time 35 -sS -w '%{http_code}' "$url/$p" -o "$dir/public")
  git show "$ref:$p" > "$dir/main"
  a=$(sha256sum "$dir/public"|cut -d' ' -f1); b=$(sha256sum "$dir/main"|cut -d' ' -f1)
  ok=false; if [[ "$a" == "$b" && "$code" == 200 ]]; then ok=true; fi
  printf '%s,%s,%s,%s,%s\n' "$p" "$code" "$a" "$b" "$ok"
done <<< "$paths"
