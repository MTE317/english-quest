# ★2 P1 early-boss holdout
Candidate engine: production tree 5f431d1, audit baseline ea3e89948ac5b45af48af681d064202f95f1df11. Fixed source: real earned checkpoint trip60, Lv20×6, no target site clear, 14,005G, highest previously cleared ★2. Source is later than original trip53 Lv19 loss, not a claim of exact replay. No paid departure effects, free native equipment focus, no re-training/recommendation or equipment injection; optional bounty skipped uniformly. Natural routes pay for all supplies and departure, use actual current game route and settlement. Correctness 100%. One original route seed and two independent holdouts; same starting state and seeds in each route comparison.

| Route policy | original seed | holdout 1 | holdout 2 | outcome |
|---|---|---|---|---|
| Standard: one ether, 2,000G actual shop cost | Loss, boss MP214 | Loss, MP245 | Loss, MP170 | 0/3 |
| Six ethers, 5,000G actual shop cost, same native recovery and combat | Win, MP319 | Win, MP306 | Loss, MP180 | 2/3 |
| Six ethers + visible-warning guard policy | Win, MP319 | Win, MP306 | Loss, MP180 | 2/3 |
| Standard-route boss cloned with full MP only (all entered full HP) | Win | Loss | Win | 2/3 (diagnostic only) |
| Standard-route boss cloned with HP and MP full | Win | Loss | Win | 2/3 (diagnostic only) |
| Standard-route consumed state + visible-warning guard | Loss | Loss | Loss | 0/3 (diagnostic only) |

All boss entries on standard routes: HP3992/3992, MPmax476. First original-seed boss loss 36q; full-MP same snapshot/seed wins 34q; real additional ether purchase wins 39q. No enemy stat changes.

Third seed: the native automatic recovery spends five of six ethers after the first fight, the last after the second; enters boss with bard and black mage MP2/1. Controlled six-ether **reserve** route manually uses native field recovery commands, no item MP recovery until one emergency ether after battle2, then spends five at boss approach; MP292/476 versus earlier180. Still loses in 36q (enemy HP1485/7229 remaining, party MP111). Entry MP by member [51,60,59,70,41,11], so scarce MP is not directed enough to low-resource magic DPS. Do not claim 3/3 solvability; targeted role-specific MP allocation is a future candidate, not measured here.

Support survival independent of MP: holdout1 with full HP/MP still loses, enemy HP2806/7229, leftover MP215. Healer receives R1 displayed damage730 on HP505; has only two action opportunities, one heal. Existing bard defensive party buff did activate. One legal owned accessory substitution (UID18 replacing154, HP505→534, DEF144→152, STR−22, unchanged MP/RES/SPD) uses native equip transaction on a **separate isolated diagnostic** clone. Native boss rebuild from same actual pre-init enemy list and RNG1986760413 reproduces baseline loss27q; swap still loss30q, enemy HP2531, healer R1 damage705 exceeds HP534. This modest owned gear improvement does not eliminate initial one-shot exposure. No invented equipment or enemy adjustment.

## Recommended next investigation
1. Preserve reserve/effect value; change verification AI to prioritize caster/role-specific MP before high-risk battle and avoid spending all ethers after first fight. This is behavior, not a public balance rule. Check additional independent seeds.
2. Separate early survivability/initiative from MP attrition: test legal tank cover/taunt timing and support HP/DEF/SPD choices; source knight/healer are slower than several other party members. A single current inventory substitution is insufficient for holdout1.
3. Do not weaken the enemy automatically or declare a global balance flaw from three seeds. Actual skilled player tactics and naturally obtained alternative gear remain unmeasured, and current baseline fixed party/AI is not optimal.

## Reproduction
From the same source engine trees and committed game/verification/night-audit-current/early-boss-holdout.mjs (verification only):
- main paired trials: node .../early-boss-holdout.mjs source-checkpoint.json > measurements.jsonl
- gear probe: HOLDOUT_SEED_INDEX=1 HOLDOUT_GEAR=1 node .../early-boss-holdout.mjs source-checkpoint.json > gear-probe.jsonl
- reserve probe: HOLDOUT_SEED_INDEX=2 HOLDOUT_RESERVE=1 node .../early-boss-holdout.mjs source-checkpoint.json > reserve-probe.jsonl
Source/checksum, raw diagnostics, exact action/hit records, boss CSV and route JSON available in this directory. No production changes, no changes to the running campaign or actual user save.
