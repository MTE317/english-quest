# Difficulty design: rerunning the evidence

These files are never imported by the game. Baseline: `b2377ba2375f8ae6bbe6f4f44b33f145bf2bd6d5`. No release switch, current master, or existing save is changed. Run with Node.js 24 from the repository root. The exact browser data loader is reused with file-backed fetch; the game UI is not started.

| Evidence | Inputs / outputs | What the result means |
|---|---|---|
| Fixed party | `fixed*.csv`, `fixed-profiles.json.gz` (full calibration and fixtures; generator writes plain JSON) | Real fight engine, fully simulated encounters, conditional on already having the listed gear/skills and provided policy. Not a claim of acquisition or actual play time. |
| Live progression | [Runbook and result interpretation](campaign-readme.md), `campaign-*.csv` | Real new saves and game transitions. Attempt counts include failures; unobserved later cells are not zero win rates. |
| Resource and XP counterfactual | `economy-*.csv` | Seeded encounter/reward sampling under all-win, no-route-restriction assumptions. Tested variants move payout/curve separately. Merge neither multiplier nor fitted curve into game masters. |
| Enemies, routes and catalogue | `roster-*.csv`, `encounter-candidates.csv` | Exact current roster plus sandbox-only per-placement candidate numbers. Most values are not calibrated per enemy; provisional candidates need a second pass in consecutive battles. |

```sh
node game/verification/difficulty-design/economy.mjs
node game/verification/difficulty-design/roster-audit.mjs --write-roster
node game/verification/difficulty-design/fixed.mjs --n=200 --sensitivity=64 --calibration=8 --alt=40 --out=game/verification/difficulty-design/fixed
node game/verification/difficulty-design/fixed.mjs --stages=game/verification/difficulty-design/fixed-stage
node game/verification/difficulty-design/fixed.mjs --pace=24 --out=game/verification/difficulty-design/fixed-pace
node game/verification/difficulty-design/encounter-candidates.mjs
node game/verification/difficulty-design/check.mjs
node --experimental-vm-modules scripts/check-game-modules.cjs
npm --prefix game test
```

The benchmark records quiz counts and battle rounds, not a timed English session. For a paper comparison only, an 80% fixed six-person party normally answers up to 30–48 questions across 5–8 complete allied rounds (fewer with KOs, status effects, or last-round kills; tactics may also change turns). At 5 seconds per answered question this is 2.5–4 minutes of answering alone, excluding UI, audio, management, and review. Use the measured question columns instead for each condition.

Known baseline test issue: on exact main, Game Tests reports 1,603 pass / 1 fail; one consistency assertion enumerates 13 versioned-import URL mismatches. The linker separately succeeds for 147 browser modules; the 48 focused drop/essence/star-stone tests all pass. This design PR does not modify production imports or bypass assertions.
