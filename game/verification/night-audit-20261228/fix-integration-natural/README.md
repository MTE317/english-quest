# Paired fresh-save natural regression for six bug-fix proposals
23:07–23:18 JST on 2026-12-28. Production baseline e0b3ab77 (#942 tests-only changes). Six exact unmerged repair heads #943/#944/#945/#948/#949/#950 applied together locally to a disposable checkout; the full combined suite previously passed 2,695/2,695. Combined production diff retained here (66 added/14 removed across 10 JS files), no main merge or deployment. Checkpoint is entirely synthetic.

Fresh 6-person seed a, standard route/frontier, 100% synthetic correct, standard paid effects, threshold recovery, recommendation every3, MAX_TRIPS60/MAX_BATTLES1100. Fixed arm frozen source `443c7e47...` replay `4ab45ff8...`; independent baseline used newer campaign `24308136...` with extra optional scout path and ENDGAME_FROM label handling; neither branch is used for default frontier. Verified baseline replay against original previously archived raw first60, and fixed arm against both. Both command exits 0. No user save.

|Observed stage|Baseline rerun|All six fixes|
|---|---:|---:|
|Trips|60|60|
|Battles|196|196|
|Questions|1,975|1,975|
|Loss expeditions|25|25|
|End level|24|24|
|Highest cleared ★|3|3|
|Town G|10,130|10,130|

All 60 paired rows matched exactly on 16 selected fields: site, outcome, q, correct, battles, won, lootGold, gold, lvs, weapon, discovered, regions, earnedParty, materials, effects, spentEffects. This is one deterministic fresh progression smoke—not proof that every fix is behavior-neutral; specific reproduced defects intentionally change behavior when their trigger occurs, tested separately. It does not establish global win rate or full natural regression over★1–12, nor a real human's play time.

Reproduce after checking out exact baseline and six repair heads in separate local tree, with appropriate preserved driver as described in source-hash.txt:
```sh
MAX_TRIPS=60 MAX_BATTLES=1100 CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT=/tmp/fix-compare.json node game/verification/night-audit-natural/campaign.mjs 1 a
```
Original reference prefix is `native-1-a.jsonl` caseFile from the MAP20 complete raw archive in night-audit-natural/results. All raw comparison output and synthetic checkpoints are compressed here.
