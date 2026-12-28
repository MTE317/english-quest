# All-job role substitution screen (verification only)

Baseline: `e0b3ab77a3144aa5bc10478431086e456a0f8592` (#941). No combat engine, master, balance, unlock requirement or save data changes in this work.

## Design and limits

* All 50 job IDs mapped to six analytical role slots (physical, defense, utility, magic, healing, support). In each trial only the selected slot is substituted; the other five companions, encounter draw, battle seed, answer RNG and shop budget are shared with that slot's reference job.
* ★6/Lv55, rare +3 ordinary gear, V4 affixes from the live roll function, category restrictions, level and weight validation through the live engine. Gear is deterministic per slot/category, not assumed equivalent across different weapon/armor archetypes. This is a **fixed synthetic legal fixture**, not a natural earned setup or a claim that all these jobs can be unlocked at Lv55. The fixture explicitly simulates prior arena clears and uses real `grantArenaJobs/changeJob`; no inheritance. AP budget 2,300 per member informed by a natural-run Lv26 checkpoint's per-member cumulative AP (~2,072–2,460), not a claim of earned ★6 AP. Actual learn/equip/upgrade costs, capacity, and fixture inventory are logged. Skill acquisition is a deterministic heuristic and is not an optimal loadout.
* Real current battle engine (`createBattle`, `nextTurn`, `prepareQuizAction`, `resolvePending`), 100% accuracy as a pure mechanics screen; full HP/MP at each start. Finite bought consumables from current shop, with hypothetical fixture budget. Uses current support-aware selector plus guard logic and role probes; no oracle knowledge of RNG. No actual player's save is accessed.
* Primary: 50 jobs x three encounter contexts x four paired seeds = 600 draws. Normal context is intentionally a ceiling/control; two boss contexts distinguish outcomes better. Held-out role and standard policies use the same new seed family. These are screening draws, not exhaustive job x ★ x gear x encounter x inheritance coverage. Normalize rejection and skill-choice coverage limitations before interpreting performance.
* Actual per-slot action usage and battle-hit telemetry are kept in JSONL; HP/MP recovery is credited during the slot's action window (may include triggered or reaction effects, not exclusive skill attribution); coverWindows counts scheduler windows containing cover-clock changes, not precise cover events; control count counts new status keys, not rate or duration. `legal` = option offered without a global reason, not necessarily all target conditions met. `alive` = engine's canAct predicate (includes non-actionable petrification), thus derived koMean is non-actionable count, not strictly HP-zero KO. Questions include rejected attempted commands in original screen. Both-win paired question delta compares only pairs where both won. Aggregate confidence intervals are descriptive; repeated references are not independent evidence and multiple-comparison winners are exploratory.
* Generic action AI cannot use every targeted/resource-conditioned support action, deliberately screens out many item/nature/civic choices, does not select move_blessing, and does not optimally select weapons, passives, resources or EX. 0 uses is not a claim of weak or nonfunctional skill. This test cannot establish actual inheritance synergy, sustained expedition viability, accessibility before arena unlock, exploration/economic roles or all-skill correctness.

## Primary results

* 50/50 jobs executed at least one skill in boss scenarios. 200/200 normal wins; boss 215/400 (reference 250/400 reused pairwise, not independent). 0 timeouts across 600. 12 blocked merchant AI input attempts on six boss draws (engine rejected safely). Root cause: recipient eligibility; a candidate may be globally legal while selected ally is at full MP, see `horizonTargetBlock`. Do not interpret those as combat failures due to merchant balance.
* Boss screens show 2–7 wins of eight draws per job. 7/8 overlord vs reference 5/8; 2/8 warrior_monk, puppeteer, apothecary each vs 5/8; 3/8 hexer, machinist, merchant, sage each vs 5/8. Samples are too small for balance conclusions. Validate holdout and tactical coverage first.
* Role-specific examples: knight used 4 distinct skills across 54 uses /61 measured turns, 8 cover windows and 14 newly-applied control keys. Paladin had only one skill chosen on this policy, no cover clock changes; this tests policy selection, not absence of its defensive capability. White mage healing recovery during own actions averaged 6,590 vs saint 8,336, with wins 5/8 vs 4/8; higher recovery does not guarantee more wins. Puppeteer two distinct skills (35 uses), machinist two (41 uses). Strategist one distinct skill, 15 uses /59 measured turns; cook two distinct skills, 9 uses /53 turns. Specialized abilities need explicit activation fixtures before performance conclusions.
* Keep production values unchanged. Use the paired data as follow-on scenario shortlist, not a class ranking. Prioritize valid target selection and resource loops before declaring a job underpowered.

## Reproduce

From repository root, using Node 24 and Python 3 (one process at a time):

```sh
DRAWS=4 node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > screen.jsonl 2> screen.log
export JOBS=overlord,warrior_monk,puppeteer,apothecary,machinist,merchant,cook,archaeologist,paladin,hexer,sage,strategist
export SCENARIOS=map5_central_elevator:boss,map10_frozen_lake:boss DRAWS=8 SALT=92853
POLICY=role node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > holdout-role.jsonl 2> holdout-role.log
POLICY=standard node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > holdout-standard.jsonl 2> holdout-standard.log
python game/verification/nightly-20261228/summarize-role-screen.py summary.csv screen.jsonl holdout-role.jsonl holdout-standard.jsonl
```

Raw JSONL/fixture logs are stored gzip-compressed, and CSV summaries include exact skill IDs, role-slot paired wins, Wilson intervals, usage and telemetry. Do not use enemy/site identifiers from developer-only data in player-facing reports.

## Held-out results

18 jobs (12 selected candidates plus 6 reference jobs) x 16 paired fresh boss draws x 2 policies = 576 additional battles; total 1,176, 673 wins, no timeout. Role probe vs standard selector: archaeologist 12/16 vs 7/16, puppeteer 5/16 vs 3/16 (standard chose no skill), machinist 5/16 vs 10/16. Cook 7/16 vs 6/16 (standard chose no skill), strategist 5/16 vs 6/16 (standard chose no skill). Warrior monk and apothecary each 4/16 under both selectors, corresponding reference 8/16. This warrants isolated skill/MP/support tests, not a numeric nerf/buff. Overlord 9/16 vs reference 8/16, not persuasive. Merchant 7/16 vs 6/16 with 24 extra blocked inputs in the role selector. The recipient affordance defect is investigated separately, with its own regression tests. All figures here use unmodified baseline mechanics and the baseline target-option contract.

## Recipient contract fix and same-seed replay

Separate commit `4edee7062413626fffccd044fe015625accb7184` shares the existing `horizonTargetBlock` execution eligibility with action-options for single-ally MP generation/transfer. Before the fix, the battle UI's target list was using empty allyTargetReasons and offered a full-MP target; actual resolution rejected it after selection/quiz. New native regression tests reproduced this for merchant A01/A02, then passed. Related target/horizon/view suites: 20/20 passed (one worker). No skill number, cost, MP budget, damage or balance change.

Post-fix merchant role policy, same 16 held-out pairs: rejected inputs 24→0, wins 7/16→7/16 with identical win/loss outcomes per seed, total attempted questions 709→684. Valid A01 use observed in 3→15 draws; paired bard reference was unchanged 8/16. This is a selection usability correction and an AI measurement validity improvement, not evidence of a balance change. Collected MP recovery event telemetry does not capture this skill's delivery amount; absence of hit events is not absence of MP delivery (native regression verifies actual recipient MP).

Memoization parity check (post-fix, same job pair, two draws per context): all 8 complete battle records byte-identical with and without verification-only memo hook. This is a smoke parity check, not a formal equivalence proof across all builds.

```sh
export JOBS=merchant SCENARIOS=map5_central_elevator:boss,map10_frozen_lake:boss DRAWS=8 SALT=92853 POLICY=role
node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > postfix-role.jsonl 2> postfix-role.log
DRAWS=2 node game/verification/nightly-20261228/role-screen.mjs > native-parity.jsonl 2> native-parity.log
DRAWS=2 node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > memo-parity.jsonl 2> memo-parity.log
cmp native-parity.jsonl memo-parity.jsonl
```
