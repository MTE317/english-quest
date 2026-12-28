#!/bin/bash
set -u
cd /tmp/eq-holdout-restart/repo
R=/tmp/eq-role-niche-final
export STAR=6 AP=2300 RARITY=2 ENH=3 ACC=1 DRAWS=24 SALT=129853 SCENARIOS=map5_central_elevator:boss,map10_frozen_lake:boss JOBS=warrior_monk,apothecary,puppeteer,machinist
export POLICY=$1
for mode in original niche; do
  if [ "$mode" = niche ]; then
    export SLOT_OVERRIDE='{"warrior_monk":0,"apothecary":5,"puppeteer":2,"machinist":0}'
  else
    export SLOT_OVERRIDE='{}'
  fi
  node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen-niche.mjs > "$R/$mode-$POLICY.jsonl" 2> "$R/$mode-$POLICY.log"
  echo $? > "$R/$mode-$POLICY.exit"
done
