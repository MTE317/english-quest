# STEP1 runtime audit: legacy reference cleanup
Baseline: 6b5a10eebfc5036be1517190d1c0c4b3f015d95c (#892).

## Changes
- A first-release v5 expedition retains its pinned per-star enemy revision. If a newly published MAP6–20 site has placements missing from that revision, save a per-site override at entry / before the next newly generated encounter. Previously materialized battle, boss retry and bounty offer records are not rewritten. A newly encountered higher star remains pinned as before.
- Remove the invalid retired-rank debug action.
- Remove the two late-site rest schedules (seven checkpoints), their guide/notice and the one mid-site free return. Existing v5 rest-point records normalize atomically to ready (or after-loot ready); already received HP/MP, pending rewards and combat snapshots remain intact. Feather return and cleared-site free return retain their current rules.
- Public drop selection uses the authored current equipment rows; retired craft-derived mint values are captured as historical metadata only for older generations/definitions. The legacy source construction data is retained rather than deleting inputs still needed to build base equipment or compare old drops.
- Public loader requests the 22 world source templates instead of the complete old dungeon/old-floor/old-drop CSV masters; retains only 123 public playable records and 602 floor rows. The three old CSVs are explicitly fetched for legacy comparisons only.
- Old rank lookup, English composition material award and fame award functions are now verification-only; keep the legacy record initializer and current gear/skill migrations needed by the test and v5 contracts.

## Deterministic comparison
Run `node game/verification/step1-runtime-audit/snapshot.mjs` against the baseline and this branch (copy the script into the baseline worktree). All six SHA-256 outputs matched, including all public routes/floors/drop tables, 36 star/generation pool tables, 6,590 previews and 2,880 seeded item drops. The current ordinary-drop regression deliberately makes old craft metadata throw on access.

| Dataset | Baseline and revised SHA-256 |
|---|---|
| Routes (123) | 7abc58afe198f01ab83e786c9b016a7a4f7aae79f2d75e3ac3eb95c6a91f15ca |
| Floors (602) | cb01317c90b5865cffbfee22b0c3ac3ab27b730e1e784f5acbcc0a14b6f7e6df |
| Drop tables (123) | 5b8650536fde30ac4441d9630613cce7644943b5c316d31cd20cc2f03c075282 |
| Pools (36) | dce77ff61fb34a095fcbdb8ea21e1df9ea023a6f1e8c2c40fc0faaa0da635044 |
| Previews (6,590) | 4af04eb04273f839f62f82402e286881c80502b1b9992ffa80d2d96525459757 |
| Drop batches (72 × 40) | 6bb146cf7e56fbc8dd7b7e6b063d4c87079234fd2ea5950ab130abd010c73083 |

## Difficulty assessment procedure
Replay the late dungeon routes at both revisions with the same actual battle engine, seed, correct-answer rate (100%), policy (standard), job, supplies and gear settings:
`LATE_TRIALS=12 LATE_MODES=after,full node game/verification/gear-gap/late-route.mjs`.
The historical "after" label uses active stats and default stage-1 preparation; "full" uses same-star +5 equipment. No enemy stats, XP, items, or reward rates are retuned as a side effect of this rest removal.

### Observed paired run (12 seeds per row, 48 expeditions per revision)
| Site | Preparation | Clear before → after | Battles won/played before → after |
|---|---|---|---|
| ★6 (#36) | Standard | 0/12 → 0/12 | 13/25 → 11/23 |
| ★6 (#36) | Same ★ +5 | 0/12 → 0/12 | 37/49 → 32/44 |
| ★7 (#45) | Standard | 0/12 → 0/12 | 49/61 → 51/63 |
| ★7 (#45) | Same ★ +5 | 2/12 → 0/12 | 77/87 → 61/73 |

These are matched test seeds, not population win-rate estimates. Both routes were already very difficult for the tested party. No compensating stat nerfs have been made; further balancing is a separate decision. Also verified all 171 same-star habitat placements across 27 later sites: all base combat stats, action counts and star/gear-gap markers match freshly generated enemies.
