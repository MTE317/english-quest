# Earned arena / role transfer checkpoint replay

Pinned baseline e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941). All input checkpoints are the immutable simulated natural progressive lineage, not user save or personal learning history. Exact compressed source checkpoints with hashes in raw results are archived; only the progressive record is used. No gear, G, AP, materials, items, learning history, gates or job grants are injected. Job transfer and equipment recommendation uses the actual town function, retains every gear UID, verifies free fee and unchanged G/materials, and equips/upgrades with existing AP within current capacity. Purely diagnostic seeded fights at 100% answer accuracy, one lineage; no claim of independent campaign trials or all-role performance. Earlier gate stages may have been reached before these checkpoint sampling times.

## Native protocol and findings

Current review pool from archived simulated learning store and word catalog must be nonempty. Use same native gate checks, weight, recovery, session.enterDungeon, action-count/concept pin, makeEnemy/createBattle, current battle action resolution, GameSession save/reopen, endBattle/finishBattle, recordMonsterDefeats, settleJobArenaVictory/settleChampionVictory as challenge-page. This isn't DOM click automation; quiz answer outcome is seeded, question pool genuinely earned. No manual result assignments. Explicit real escape via normal flee command; defeat from normal combat. Both roll back to exact original inventory, levels, XP/AP and unlock flags. Actual winning arena does not grant experience, AP, gold or material beyond champion first reward. Repeat win grants no additional jobs/rewards. Save/reopen checked on each active battle before actions and after native endBattle before settlement. Equipment stock uniquely conserved on all five transfers.

Earliest archived adequate gates first sampled:
| Rank | Checkpoint trip | Level | Questions first win | Newly unlocked |
|---|---:|---:|---:|---:|
| 1 | 58 | 18 | 17 | 9 |
| 2 | 93 | 22 | 33 | 9 |
| 3 | 146 | 34 | 33 | 9 |
| 4 | 171 | 41 | 75 | 9 |
| 5 | 391 + two actual additional expeditions | 63 | 62 | 6 |

For each later checkpoint replay all preceding arena ranks natively, never carry artificial grant flags. Rank5 admission initially unavailable: gate site unseen/uncleared in every source checkpoint. The late checkpoint already had a legal accessible discovery source. Real source expedition (3 battles, 7 questions) naturally discovered the destination; real gate expedition (9 battles, 98 questions) cleared it. Rank5 then admitted and won, giving all 50 jobs. These routes use actual checkpoint supplies and unchanged engine. No enemy names or tactics are shared in player-facing report.

35 arena battles = 33 wins, 1 genuine escape (2 questions), 1 genuine champion defeat (62 questions at rank2), 0 timeout. All job-rank first victories grant exactly nine, nine, nine, nine, six and repeat grants zero. Champion first wins at ranks1/3/4/5 grant actual configured reward, repeats grant null. Rank2 loss properly rolls back. Higher champion ranks not tested.

## Same-seed transfer diagnostic

For each rank, preserve exact post-first-win earned state. Replay current jobs (including reward-idempotency check), restore that diagnostic branch using same snapshot, transfer one selected job through real town API and use own skill loadout from existing AP, then replay identical seed. Scope is one paired seed per rank, not job ranking. Accepted skill inputs ≠ verified effect for every specialized skill; the legacy verification callback's advanced-action evidence flag is false even on actual accepted skill use and is reported separately. No extrapolation from non-use.

| Job | AP spent | Original questions | Transferred questions | Accepted own-slot skill actions |
|---|---:|---:|---:|---:|
| Paladin | 90 | 18 | 20 | 3 |
| Spellblade | 150 | 30 | 32 | 5 |
| Summoner | 210 | 39 | 49 | 6 |
| Puppeteer | 1,890 | 76 | 76 | 0 |
| Sage | 10,170 | 66 | 59 | 10 |

Both sides won all five pairs. Puppeteer loadout had legal actions/passives but generic AI selected no skill; this is an AI coverage gap, not a gameplay bug or evidence of weak role. Four others accepted actual own-job commands. Additional real six-battle route at ★6 from exact pre/post-transfer rank5 state: original and Sage both clear (103 vs 110 questions), replaced actor accepted ten vs fourteen own-role skill actions. All rewards and costs follow real settlement. Build synergy and additional job access can affect future progression, but one lineage is too narrow for a general balance change.

Reproduce in repo root:
```sh
node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/earned-arena.mjs game/verification/nightly-20261228/earned-arena-results/checkpoints > raw.jsonl
```
Current production gameplay unchanged.

Related native suites: 18/18 successful with the already-merged #942 test correction from a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f (same production paths). On exact #941 the suite was 17/18 with actual images present; sole failure was stale raw taunt-affinity expectation corrected by #942, no new bug or duplicate change.
