# All-50 job role screen: independent larger fixed-kit holdout

## Scope and reproduction

Current main `a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f` (#942 test-contract merge) had **no runtime/data/sim file difference** from the audit's original main `e0b3ab77a3144aa5bc10478431086e456a0f8592` at execution. Exact verification driver from #947 head `242efbf11df6088dc3de3a93a465769c9fa3e8c4`, role-screen SHA256 `0dbfbef1da932210abd5221c6e9c3b1850f1f8ec8f1943899b83c29a7ad7b997`. No runtime/master/balance or user-save change. Current active V4 material generation, active encounter stat pin, current battle/turn/answer engine. Isolated PR #950 test separately, not merged.

This is a **synthetic fixed legal role substitution** screen, not organically earned progression, not a claim these jobs are naturally accessible at this level, and not all 50 jobs' optimal roles. Same six-member reference roster and five unchanged companions per substitution, one analytical slot, predetermined job's starter weapon/armor class, deterministic gear generation, ★6/Lv55 rare+3 V4 legal kit, AP2300, actual learn/equip/upgrade/weight, no inheritance, finite bought shop stock. Explicit simulated prior arena unlock in fixture. Every battle begins full HP/MP. Same encounter seed and response RNG paired with that slot's baseline job. 100% synthetic answers as pure engine comparison. No expedition depletion or economy access inference. Existing two ★6 boss contexts differ significantly in difficulty; use per-site CSV rather than combining all into one broad ranking. Source IDs in developer-only evidence are spoilers and should be omitted from user-facing report.

Primary DRAWS=32 per two fixed encounter contexts, SALT=129851 independent from previous 92851/92853, 64/job, exactly 50 jobs and 3,200 battle rows. Parallel disjoint role partitions (28/22 jobs, no duplicate reference rows), both exit0. Held-out repeat on 4 selected weak/AI-sensitive jobs (plus 2 references) at new SALT=129852, DRAWS=24 per context, 48/job, both role/standard policy=576 rows, both exit0. No performance tuning. Same old role-screen kit selection/pick logic unmodified. Current primary sample includes the merchant target issue on active main; isolated PR fix replay below.

```sh
# Run from repo checkout whose runtime/data/sim match a6c40a5/e0b3ab77.
export STAR=6 AP=2300 RARITY=2 ENH=3 ACC=1
export SCENARIOS=map5_central_elevator:boss,map10_frozen_lake:boss
DRAWS=32 SALT=129851 POLICY=role node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > role-all.jsonl 2> role-all.log
JOBS=warrior_monk,apothecary,puppeteer,machinist DRAWS=24 SALT=129852 POLICY=role node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > holdout-role.jsonl 2> holdout-role.log
JOBS=warrior_monk,apothecary,puppeteer,machinist DRAWS=24 SALT=129852 POLICY=standard node --import ./game/verification/champion-arena/memoize.mjs game/verification/nightly-20261228/role-screen.mjs > holdout-standard.jsonl 2> holdout-standard.log
python paired-analysis.py role-paired.csv role-all.jsonl --strict 32
python paired-analysis.py holdout-paired.csv holdout-role.jsonl holdout-standard.jsonl --strict 24
```

Primary per-job/site Wilson95% win intervals. Paired difference 95% bootstrap (4,000 deterministic resamples **within each authored encounter context**, resampling matched battle seeds). Paired exact McNemar test + Holm correction across each policy/site family of nonreference jobs (including aggregate two-context family). This is exploratory within fixed contexts and chosen gear/policy; no claim it captures cross-scenario uncertainty. Reference results reused across job comparisons, not independent new battle draws. Shorter mean questions can simply mean early wipes, not efficiency; paired both-winner median Q in CSV separately. Recovery attribution is HP/MP hit telemetry during role member's action (may include reactions, not exclusive skill causality); zero MP recovery event does not prove missing MP logic; control count new status keys not duration/rate; living count engine canAct not strictly HP>0. Rejected active-main attempts count attempted questions in this harness; separate native recipient contract tests.

## Primary results

3,200 rows, 1,549 wins (48.4% mixed analytical conditions; not population win rate), all50 jobs at least one actual skill use, 0 watchdog timeouts, 98 rejected inputs all merchant. Paired reference wins 1,732 reused across cohorts, not independent. Baseline role references: knight32/64, other reference roster35/64. One context reference3–5/32 wins vs 29–30/32 in the other; this context disparity explains why strong/weak role effect cannot be treated as universal.

Strongest exploratory **deficits surviving within-aggregate-family Holm correction**:

| Substituted job | Win n/64 | Paired reference n/64 | Delta pp | Stratified paired bootstrap95% pp | Better / worse seed pairs |
|---|---:|---:|---:|---:|---:|
| warrior_monk |10|35|-39.1|-50.0..-29.7|0/25|
| apothecary |11|35|-37.5|-48.4..-25.0|1/25|
| shrine_maiden |17|35|-28.1|-39.1..-17.2|0/18|
| machinist |17|32|-23.4|-34.4..-12.5|2/17|
| puppeteer |17|32|-23.4|-34.4..-12.5|1/16|
| dancer |21|35|-21.9|-34.4..-10.9|2/16|
| hexer |23|35|-18.8|-29.7..-9.4|0/12|

Smaller deficits strategist25/64 vs35, alchemist26 vs35, merchant26 vs35, ascetic27 vs35 etc exploratory; not corrected positive evidence. Strong positive candidates by observed effect: beastmaster46/64 vs35 (+17.2pp; paired bootstrap +6.25..+28.12), bounty_hunter45 vs35 (+15.6pp; +3.12..+28.12), archaeologist43 vs35 (+12.5pp; 0..+25). **No positive result survives Holm correction in aggregate family**. In one very hard context, beastmaster15/32 vs5, bounty_hunter14 vs5, archaeologist14 vs5; in other context near ceiling (these are not interchangeable general combat roles). No nerf/buff recommendation based solely on this screen.

## Repeated deficits: independent four-job holdout and actual actions

| Job | Role policy wins/ref of48 (paired delta) | Standard wins/ref of48 (paired delta) | Resolved distinct skill IDs role / standard | Draws with any skill role / standard |
|---|---|---|---:|---:|
| warrior_monk |7/26 (-39.6pp)|7/26 (-39.6pp)|3/3|47/47|
| apothecary |7/26 (-39.6pp)|7/26 (-39.6pp)|1/1|47/47|
| puppeteer |12/22 (-20.8pp)|18/26 (-16.7pp)|2/0|43/0|
| machinist |15/22 (-14.6pp)|19/26 (-14.6pp)|2/3|47/47|

48 trials per job/policy, reference differs by policy; do not compare raw reference delta without this adjustment. Direct role→standard same-seed paired differences for puppeteer +12.5pp (95% -4.2..+29.2), machinist +8.3pp (-8.3..+22.9), both intervals include zero; observed increase does not establish statistical superiority. All 576 holdout rows 192 wins, zero rejection/timeout. Warrior monk/apothecary outcomes and action records identical across two policies because role-specific tactical additions do not address their healing/medicine choice.

**Warrior monk:** healer-slot substitution is a poor representation of the hybrid's actual identity. The main chosen A01 is **self-only** recovery plus temporary next-weapon MP discount, not party healing. Holdout 250 A01 uses,19 A08 attack,7 ultimate; no use of several legal support/attack choices. A01 fixture Lv4, legitimate AP2265. Mean own-action HP recovery 1672 vs white mage6738; role MP use55 vs111; mean party residual MP70.5% vs63.6%; party mean actionable survivors0.58 vs2.73. More residual MP along with earlier defeat is **not efficiency** and does not indicate MP shortage. Healer slot lacks party heal/revive behavior. Test this hybrid in physical/support slot while retaining baseline healer before considering skill numbers.

**Apothecary:** sole resolved V2 skill A01 used232 (one ID; fixture Lv3), single-target recovery and poison treatment. Other legal options A04 prevention, A07 regeneration, A08 low-HP heal, ultimate party heal never chosen. Native source F2 scales A01 healing factor0.85; not pure white mage replacement. Own-action HP recovery2779 vs6738, role MP43.5 vs111.3, residual MP72.3% vs63.6%, actionable survivors0.69 vs2.73. Items per battle ~4 vs3.875 (finite same fixture stock). This shows selector/role coverage and recovery deficit under this slot assignment; next test explicit actual prevention/regeneration/rescue trigger and a second healer/utility slot, not arbitrary heal multiplier.

**Puppeteer:** role selector used deploy A01 78 and puppet attack A02 114; legal bind/status/support alternatives unused. Standard chosen zero V2 skills, no summon action under that selector. Role-control keys0/cover windows0 vs knight1.521 control keys/0.479 cover windows mean. Role damage1829 vs knight877, but incoming damage to this own role2923 vs5439 (knight absorbs more), total HP recovery7936 vs9954, actionable survivors1.33 vs2.38. A setup/damage specialist is being substituted into dedicated defense slot, and the role probe prioritizes deploy/shoot; it does not execute intended defensive/utility action mix. Better standard observed outcomes despite 0 use are an **AI validity warning**, not evidence skills are broken. Prioritize explicit summon/support decision fixtures, alternative utility slot with actual tank retained.

**Machinist:** role selector A01 deploy89/A02 command129; standard A02 27 + A05 attack/repair150 + ultimate28, no repeated initial deploy selected. Role damage2569 vs standard3959; control0 vs0.229; actionable survivors1.35 vs1.85. Role MP54.5≈53.6 standard, party residual MP67.1/67.9%, so no evidence pure MP cost is main issue. Replacing tank removes cover/control in either policy. Test machine maintenance/ultimate and damage assignment with actual tank retained. Do not nerf deploy or buff command merely to equal knight.

**Other primary deficits:** shrine maiden (role recovery2440 vs baseline6136 primary), dancer (2 chosen IDs,0 control, role recovery542), hexer (only A02 selected, 32/64 draws with any V2 skill,0 control). New role-policy shortlist; untested in the second independent holdout, should explicitly exercise their support/status/field roles.

No new actual functional mismatch established beyond known merchant recipient eligibility issue. A superficial raw master review can look like warrior monk A01 discount and apothecary A01 poison treatment/A07 resistance missing because those are applied by F2/live battle code, e.g. `game/js/f2.js` and `battle.js` special rules. Do not report missing effect based on raw description/empty generic rule alone. Full specific-effect audit is separate; these outcome tests observe legal resolved actions but don't establish all conditions or secondary effects.

## Current active main vs isolated PR #950 merchant recipient fix

Isolated #950 exact head `dc3241cfc58a2a6881a92c5c2c3574734f447427` (relative current main battle.js+7 lines and regression test; no data/numeric change). Same exact driver/dependency hashes, stronger primary SALT129851/DRAWS32×2 role condition, merchant plus reference bard. 128 case rows, exit0. No merge or deploy. Same primary seeds and identical fixed legal kits.

| Metric | Active main | Isolated PR950 |
|---|---:|---:|
| Merchant wins /64 |26|26|
| Per-seed win/loss changed |0|0|
| Merchant rejected attempts |98|0|
| Merchant attempted questions |2515|2417|
| A01 valid uses |7|82|
| A01 used in draw |7/64|56/64|
| Reference bard wins /64 |35|35|
| Reference bard rows byte-equivalent |64/64|64/64|

Native regression `node --test game/tests/night-horizon-recipient.test.js`:2/2 passed at exact isolated PR head. This is a concrete input usability and measurement validity fix (recipient eligibility before quiz), **not** combat balance change. Fix should be reviewed/merged only by root/user procedure. Baseline memo hook parity: 8 complete exact records (merchant+bard, first2 draws per context of same salt) compared against no-memo run; all byte-equivalent by parsed row fields. Previous broader parity remains documented. Not formal proof every memo result is identical, but same hook unchanged and parity smoke passed.

## Deliverables

Raw primary/holdout/postfix JSONL (gzip), legal fixture manifests (stderr logs gzip), exit codes, source/flags hashes, native parity JSONL/fixture logs, PR950 native regression log, full per-job/all/context paired CSV, direct role↔standard and active→isolated merchant CSV, reproducible paired analysis/bootstrap scripts. Full primary n=3200+576 independent holdout rows+128 isolated merchant replay rows+8 duplicate parity rows=3,912 recorded rows; do not count replay/parity as independent game evidence. No production changes made in this assignment.

Raw package archived at checkpoint branch commit cad37fa948ac13daa754393732b94e4e6457f85b, path game/verification/night-audit-natural/results/recovery-checkpoints/eq-role-strengthen-final.tar.gz (SHA256 d99a96574d4d4ca7a7105f84d6831a7c9696dddf0a0f5d11c05da04cca2d61b6). The package contains raw JSONL, fixtures, exit status, sources/flags and reproduction scripts. Detailed output and names are developer-facing; player-facing summaries should not disclose enemy/site details.
