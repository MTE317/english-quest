# Role insertion counterfactual — final independent verification

Scope: fixed test fixture, **not** earned natural progression. Current runtime baseline
e0b3ab77a3144aa5bc10478431086e456a0f8592; a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f
has no runtime/data/sim difference. Actual detached verification checkout is recorded in
head.txt and no runtime difference with this main in current-runtime-diff.txt. The
original role-screen from #947 is included; the only patch adds a validated
environment-variable slot mapping. Source SHA, exact command and logs are supplied.

Same two previously used ★6 boss contexts; independent SALT129853, 24 draws per
context, same encounter/battle/answer seed for matched comparisons. Accuracy100%,
Lv55, AP2300, ★6 rare+3 V4 fixed legal kit, same finite shop budget, same other five
party members for each comparison. Native job admission simulated with prior arena
clears in fixture, legal AP, capacity, gear level and weight checks remain enabled.
Gear and loadout follow the original role-dependent setup; thus the counterfactual
tests the **role + associated legal gear/loadout + composition** package, not a pure
one-variable stat effect. No numerical change to production. The companions and
actual gear/AP/skills appear in fixture logs. Standard and role are separate policies,
not independent samples; same random seeds across all modes. Inferences conditional
on two encounter contexts and these heuristics, not all jobs or all battles.

## Paired outcomes (each cell n48, two scenarios x24)
| Job | Original replacement (role policy): W/ref | Niche replacement: W/ref | Relative gap after niche (stratified paired 95% bootstrap) |
|---|---:|---:|---:|
| warrior_monk | sole healer 5/24 | physical 24/24 | 0.0pp [-8.33,+8.33] |
| apothecary | sole healer 6/24 | support 15/25 | -20.83pp [-33.33,-8.33] |
| puppeteer | tank 13/25 | utility 25/24 | +2.08pp [-14.58,+18.75] |
| machinist | tank 21/25 | physical 21/24 | -6.25pp [-16.67,+4.17] |

Standard policy original→niche job/reference wins: warrior_monk 5/24→24/24;
apothecary 6/24→15/24; puppeteer 16/24→22/24; machinist 25/24→27/24.
Niche paired standard differences 0.0, -18.75, -4.17 and +6.25pp respectively;
95% bootstrap intervals respectively [-8.33,8.33], [-31.25,-6.25],
[-16.67,8.33], [-6.25,18.75]. Relative gap improvements under role policy
+39.58, +16.67, +27.08 and +2.08pp (same-seed stratified 95% intervals
[31.25,45.83], [4.17,29.17], [8.33,45.83], [-12.5,16.67]).
Reference counts are reused; do not sum as independent evidence.

All 1248 rows completed (576 original, 672 niche; 512 wins, zero timeouts,
zero rejected actions), 48 paired seeds/job/slot/policy; no extra independent jobs
from the reference repeats. Raw JSONL compressed, paired CSV per scenario and
aggregate, relative contrast and source script included. Wilson win intervals
and exploratory paired bootstrap/McNemar/Holm in paired tables.

## Cause and observed action changes

- warrior_monk: with real healer preserved, attack uses A08 35→117, A01 self-heal
  274→179, A03 1 and U01 7→24. Own damage 1111→3900, native MP spent 66→84,
  survivors 0.33→2.85; actual HP recovered on own actions 1863→1140. The former
  healer mismatch explains loss in this fixture; no general buff warranted.
- puppeteer: knight retained; role deploy/command A01/A02 84/120→100/178.
  Own damage 1974→3063, MP63.75→81.08, survivors1.27→2.54.
  Control0, standard still chose zero V2 skills despite legal options;
  standard only measured a normal-attack/items policy and not its signature role.
  A meaningful support complement exists in this role fixture.
- apothecary: real healer retained, survivors0.54→1.58, own healing2738→2202
  (bard ref668), MP43.69→39.94 (bard129.40), residual party MP69.6% vs62.9%,
  only A01 233→213 uses, zero control; other equipped legal skills never chosen.
  Still weak compared with bard in this support fixture; explicit prevention,
  regen, low-HP heal and party ultimate tests required before any numeric buff.
  Lack of mana alone is not supported.
- machinist: retaining tank shows similar role-policy success; forced signature
  A01/A02 111/209 contrasted with standard A02=11 A05=217 A09=24 U01=39.
  Niche standard own damage5258 vs role3124, controls0.167 vs0;
  survivor2.73 vs2.13, mean MP85.06 vs80, party MP58.2% vs58.4%.
  Better tactics direction but confidence intervals overlap zero; no actual
  nonconforming skill behavior or definitive issue attributable to balance.

Next step: keep essential roles in all future composition benchmarks, add explicit
eligibility/coverage checks for all legally equipped support mechanisms, then
reevaluate apothecary independently under realistic party support conditions.
No blanket class-strength change, no main merge, no deployment. Developer-only
encounter identities and skill IDs retained for reproducibility; avoid spoilers
in owner-facing report.

Raw archive checkpoint branch commit 9110e38f73095860deeb152a90129b646932e5d5: game/verification/night-audit-natural/results/recovery-checkpoints/eq-role-niche-final.tar.gz. SHA256 019eba7d001da8c262780a9cd7f667d5f729a592e7c0c5b18bee1fd53729bb13. Exact original/niche source, flags, raw and fixture logs retained in this archive. The report's W/ref values both have denominator48.
