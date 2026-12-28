#!/usr/bin/env bash
# Only one queue launcher. Native progress persisted in each case's checkpoint.
# Start from repo root. OUT argument is an external results directory.
set -u
OUT="$1"; export OUT; mkdir -p "$OUT"
run_case() {
  local tag="$1" accuracy="$2" seed="$3" cap="$4" effects="$5" recovery="$6" route="$7"
  local logs="$OUT/$tag.jsonl" cp="$OUT/$tag.checkpoint.json"
  if [[ -f "$OUT/$tag.exit" && "$(cat "$OUT/$tag.exit")" == 2 ]] && grep -q '"type":"blocked"' "$logs"; then
    printf 'Watchdog-blocked case %s preserved; investigate before retry.\n' "$tag" >&2
    return 2
  fi
  # Completed cases retain the existing summary. On resume, keep only
  # committed rows; remove old cumulative summaries before appending.
  if [[ -f "$cp" ]] && python - "$cp" "$cap" <<'PY2'
import json,sys
s=json.load(open(sys.argv[1]))
sys.exit(0 if s['trip']>=int(sys.argv[2]) else 1)
PY2
  then return 0; fi
  python - "$logs" "$cp" <<'PY2'
import json,pathlib,sys
p,c=map(pathlib.Path,sys.argv[1:]);trip=json.loads(c.read_text())['trip'] if c.exists() else 0
rows={}
if p.exists():
 for l in p.read_text().splitlines():
  try:r=json.loads(l)
  except json.JSONDecodeError:continue
  if r.get('type')=='trip' and r['trip']<=trip:rows[r['trip']]=l
assert len(rows)==trip,(p,trip,len(rows))
p.write_text(''.join(rows[i]+'\n' for i in sorted(rows)))
PY2
  if [[ $? != 0 ]]; then echo 'checkpoint mismatch' > "$OUT/$tag.exit"; return 1; fi
  MAX_TRIPS="$cap" MAX_BATTLES="${LONG_BATTLES:-1600}" MEMO=1 EFFECTS="$effects" RECOVERY_POLICY="$recovery" ROUTE_PREP="$route" CAMPAIGN_TACTICS=standard CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT="$cp" node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-natural/campaign.mjs "$accuracy" "$seed" >> "$logs" 2>> "$OUT/$tag.stderr"
  echo "$?" > "$OUT/$tag.exit"
}
# Campaign queue: two workers only, early policy diagnosis prioritized.
# Optional second argument extends 100/80 arms from earned checkpoints to
# cumulative 300 trips. Never run the first and second queues concurrently.
if [[ "${2:-}" == progressive-extend ]]; then
  ( run_case native-1-a 1 a "${LONG_TRIPS:-500}" standard threshold frontier ) &
  (
    if [[ -f "$OUT/progressive-route-1-a.checkpoint.json" ]]; then
      run_case progressive-route-1-a 1 a "${LONG_TRIPS:-500}" standard threshold progressive
    else
      BRANCH_FROM="$OUT/prepared-branch-source/prepared-route-1-a.checkpoint.json" MAX_TRIPS="${LONG_TRIPS:-500}" MAX_BATTLES="${LONG_BATTLES:-1600}" MEMO=1 EFFECTS=standard RECOVERY_POLICY=threshold ROUTE_PREP=progressive CAMPAIGN_TACTICS=standard CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT="$OUT/progressive-route-1-a.checkpoint.json" node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-natural/campaign.mjs 1 a >> "$OUT/progressive-route-1-a.jsonl" 2>> "$OUT/progressive-route-1-a.stderr"
      echo "$?" > "$OUT/progressive-route-1-a.exit"
    fi
  ) &
  wait
  exit
fi
if [[ "${2:-}" == prepared-extend ]]; then
  ( run_case native-1-a 1 a "${LONG_TRIPS:-500}" standard threshold frontier ) &
  ( run_case prepared-route-1-a 1 a "${LONG_TRIPS:-500}" standard threshold prepared ) &
  wait
  exit
fi
if [[ "${2:-}" == extend ]]; then
  ( run_case native-1-a 1 a "${LONG_TRIPS:-500}" standard threshold frontier
    run_case prepared-route-1-a 1 a "${LONG_TRIPS:-500}" standard threshold prepared
    run_case native-.9-a .9 a "${LONG_TRIPS:-500}" standard threshold frontier
  ) &
  ( run_case native-.8-a .8 a "${LONG_TRIPS:-500}" standard threshold frontier
    run_case native-.7-a .7 a "${LONG_TRIPS:-500}" standard threshold frontier
  ) &
  wait
  exit
fi
( run_case native-1-a 1 a 60 standard threshold frontier
  run_case prepared-route-1-a 1 a 30 standard threshold prepared
  run_case native-.9-a .9 a 60 standard threshold frontier
  run_case native-1-b 1 b 60 standard threshold frontier
  run_case native-recovery-1-a 1 a 30 standard native frontier
) &
( run_case native-.8-a .8 a 60 standard threshold frontier
  run_case no-effects-1-a 1 a 30 none threshold frontier
  run_case native-.7-a .7 a 60 standard threshold frontier
  run_case native-.8-b .8 b 60 standard threshold frontier
) &
wait
