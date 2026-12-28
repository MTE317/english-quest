# 2026-12-28 independent earned-play holdouts (supplement)

Production baseline: e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941).
All campaigns start with real six-member new saves, except explicitly labeled earned-state continuations. No XP/AP/G/gear grants, debug saves, enemy edits, production balance changes, hidden unlock or teleport. Public battle/settlement, adventure discovery, paid effects, equipment/weight/required-Lv rules, actual shop/upgrade, mastery scheduler/picker and current learning EXP multiplier used. Synthetic Bernoulli answers with 180/day and 30s/answer; not human play or learning outcomes. Same initial jobs throughout; arena/transfer separately audited; this does not test legal multi-job builds. MAP20 actual main final clearance is not all 123 dungeons, jobs, events, optional bosses or complete encyclopedia. Each independent fresh seed is one campaign, not a large population or an accuracy-only controlled experiment. Do not sum cumulative fork rows with ancestors.

## Recovery and exact source

21:44 JST cloud transport failed and wiped local shared folder. Earlier combat results and natural scripts persisted remotely in #947 (head70e6301). Fresh 80%/90% conservative holdouts rerun from new saves using the observed progressive route block from prior source, applied as a verification-only patch to remote older campaign. Early checkpoints deterministically reproduced at multiple observed trips (80% trip6/59 and 90% trip12/31/63: level, battle/answer counts, wins and gold exact). Reconstructed script not byte-identical to lost script, explicitly distinguished by source SHA files. Every durable checkpoint compressed with raw settled trip prefix and exact patch/lineage as available; interrupted uncommitted battle excluded. Actual baseline data unchanged.

Exact standard fresh comparison source: #947 commit bc36ff113ed5c7084a46bf5a19dc3d936e330ffb, campaign SHA256 443c7e4779467a693bb9575cfbd6226a4837a072240fc06a09aef8dae929a9ab, replay-combat SHA256 4ab45ff870a7d998a60860abe52f73cdc043115dde23e162256e42a5a246a22c, memoize SHA256 43a7041668d8a18dfade0cba2c8a6d47b249b2ab4aae4cb5223a480261da07c7.
Shared alternate `discovery-frontier.mjs` SHA256 b918fe2b1e9629d71a8ed14c98bb9bb261081ef1cec9001ed4853d7c433c8b97 (same script independently used by economy/runtime/natural audit; verification route policy only). At old checkpoint requires actual settled trip history and byte-for-byte copied game/learning state; decay=8. Never infer a missing prefix.

```sh
# Exact standard, independent fresh:
MAX_TRIPS=800 MAX_BATTLES=3000 STOP_TARGET=map20-main MEMO=1 EFFECTS=standard RECOVERY_POLICY=threshold ROUTE_PREP=frontier CAMPAIGN_TACTICS=standard CAMPAIGN_RECOMMEND_EVERY=3 CHECKPOINT=/tmp/new/checkpoint.json node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-natural/campaign.mjs .8 combat-frontier80-b
# Shared candidate, fresh:
MAX_TRIPS=500 MAX_BATTLES=1600 STOP_TARGET=map20-main MEMO=1 EFFECTS=standard RECOVERY_POLICY=threshold ROUTE_PREP=frontier CAMPAIGN_TACTICS=standard CAMPAIGN_RECOMMEND_EVERY=3 CAMPAIGN_RETRY_DECAY=8 CHECKPOINT=/tmp/new/candidate-checkpoint.json node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-natural/discovery-frontier.mjs .7 combat-discovery70-c
```

## Completed fresh-lineage results

| Lineage | Final trips | Fights | Wins | True wipes | Cleared trips | Questions | Lv | Highest site★ | Highest regional boss★ | MAP20 | Town G |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 80%, combat-frontier80-b, standard entire trajectory |385|1614|1489|125|259|23937|120|12|12|Yes|4605775|
| 90%, combat-frontier90-c, standard through trip319 then shared discovery policy |373|1518|1445|73|299|19526|120|12|12|Yes|22211230|

80% full clear uses exact standard route policy without fork. 90% branch was necessary because original standard stopped trying lower-star main/region gates at Lv120, repeating same solved ★12 route >30 trips, never encountering MAP20. Original 90% checkpoint trip319 1289 fights,1216 wins,73 true wipes,16817 answers,Lv120,★12 site/★11 regional boss,39 discovered/7 regions,11016725G. Shared candidate copied state byte-for-byte; first trip opened +1 region/site. Fifteen trips 66 battles,810 questions,15 clears,0 new wipes,43 sites/8 regions,★12 boss. Full postfork54 trips,229 fights,2709 questions,54 clears,0 new wipes; final48 known/9 regions. This is a dependent route-policy diagnostic, not second independent full campaign. 80 final56 known/10 regions. No blanket game nerf or resource boost indicated by this specific policy failure.

80/90 full trajectory earned gross combat G31902930/46186550; shop6849100/3931300, enhancement10426740/16690410, adventure effects1543820/2049720, habitat purchase928100/598200. Six-party aggregate AP earned122010/111498, actual spent57560 each, final64570/54058. Fixed single-job rosters reach cost saturation; large residual AP does not establish supply adequacy for all 50 jobs. Large G, particularly 90%, includes repeated solved-route farming and is not a forecast for ordinary efficient human route. Actual generated learning ledger introduced807 both, mastered232/372, virtual133/109 learning days; answers-only30s corresponds to199.5h/162.7h; actual reading time, English transfer and complete selected vocabulary not measured.

## Conservative policy diagnostic, separate from above

Independent actual fresh seeds at 80% holdout-c and 90% holdout-d. Original progressive scout policy over-conservative because required earned level near previous★ upper end plus five matching weapons. 80 original through244 reached★5 site/★3 boss after948 fights/8488 questions, Lv38. 90 original trip391 (clean battle-limit exit, actual1603 due trip boundary),★7 site/★6 boss, Lv63 after17978 answers, G2498665. Both spent many solved low-tier routes with nearly zero XP. These are useful negative AI policy results, not impossible game progress.

- V2 branch from each exact town checkpoint changed only verification routePrep metadata, retaining game and learning hashes. Known legal route cap, cooldown, actual preceding-star weapons and near-Lv checks kept. Prioritized same/next★ normals without absolute end-of-band gate, close-level uncleared regional bosses, up to8 earned return-feather scouting retreats per★ after ≥2 victories and retained relevant gear. Original 80 ancestry includes six-trip excluded v1 policy pilot (archived, not counted).
- V2 advanced both to★9 site/boss, Lv92, then repeated solved★9 routes. 80 original v2 final trip469/F1900/Q21087, 90 v2 final trip502/F2092/Q24374. At this point four discovered★10 sites were fixed/boss routes, three with at least two normal opening floors. No normal next★ path could satisfy current policy.
- V3 fork: only known current rank-cap next★ fixed scout, ≥2 ordinary opening floors, five of six weapons at least previous★, paid reserve, placed mean≤Lv+6 and fixed max≤Lv+10, tightened by previous failed attempts; real feather retreat after ≥2 wins + appropriate gear, no generation. When scouting no longer necessary, actual boss permitted within Lv+5. Both immediately entered★10, obtained funded gear, but after8 scouting cap still below strict Lv threshold and reverted to no-XP lower routes. Deliberately stopped rather than unbounded overfarming. No MAP20 completion in these trajectories: 80 final trip523 Lv94 2146F/23463Q 2118W/28 wipes, 455 clears/40 scouts,★10 entered/★9 site+boss, final5684610G; 90 final trip561 Lv94 2363F/27009Q 2340W/23 wipes,511 clears/27 scouts,★10 entered/★9 site+boss,4823895G. Prefixes shared within each seed, do not sum. Actual state and code diffs in separate checkpoint archives.

This demonstrates measurement policy sensitivity dominates simple win rates. At identical game rules, timid thresholding yields low wipe risk but enormous low-XP loops and idle assets; aggressive frontier completes naturally with greater true wipe rate. Future balance validation should use both route tactics, verify recovery and retry after earned equipment, and avoid treating a heuristic gear/rank cap as a native entry restriction. No production gameplay adjustment justified from these policy-only results.

## Additional independent shared-policy cohorts

Both used exact b918fe2b discovery-retry-decay8 variant from fresh public start, configured answer accuracy and unique seed, no branch or free assets. Same standard tactics and paid-effects threshold; cap500 trips/1600 battles (trip-boundary). 80-d completed within cap; 70-c reached battle cap.

| Lineage | Trips | Fights | Wins | True wipes | Cleared trips | Q | Lv | Highest entered★ | Highest site★ | Highest regional boss★ | MAP20 | Town G |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 80% combat-discovery80-d shared fresh |291|1166|1057|109|181|16589|119|12|12|12|Yes|2807565|
| 70% combat-discovery70-c shared fresh |395|1602|1371|231|163|22137|94|10|9|9|No (battle cap)|10250|

The second independent 80% full clearance demonstrates feasibility without a late earned-state fork. The 80% standard earlier series differs in RNG seed, so shorter route here is not a causal policy estimate. 80-d answer ledger 13260 correct,807 introduced,253 mastered,93 virtual days; 70-c 15504 correct,807 introduced,448 mastered,123 virtual days. Do not interpret more synthetic scheduler mastery under slower/worse-performing run as proof of superior human learning.

70-c shows actual repeated high-stage loss/retention bottleneck: all 22 initial ★9 expeditions failed, despite 101 battles and 1405 questions, gross unbanked loot G1599200; actual final loss often boss stage after successful opening battles. It eventually cleared ★9 without parameter/route changes. At first cap ★9 totals 87 trips/82 wipes/5 clears, 1033 gear drawn/74 retained. ★10 11 trips/11 wipes,45 gear drawn/0 retained; last20 expeditions all losses. All six equipped★9 weapons; town G10250, not merely a stat-free victory suppression issue.

Same-earned-state scoped test at trip395: control unchanged exact shared source and paid-feather opt-in branch (one line `const scout=tactics==='scout'||process.env.CAMPAIGN_PAID_RETREAT==='1';`, with standard tactics unchanged, existing actual return rule, scoutLimit8). Both byte-identical source game+learning state and same seeds; 5 subsequent trips each, 20 fights,15 wins,294 questions,45 gear drawn/0 retained,5 true wipes, same routes and results. Paid candidate bought one actual feather5000G, never used: first next★10 battle lost immediately; subsequent same-cleared★9 expeditions excluded by original next-star-only scout eligibility. Candidate has 5250G vs control10250G. This is a negative **policy activation** result, not evidence that lawful retreat is ineffective if it actually banked equipment. No production change adopted.

Durable archives include exact generated save state, raw trip rows, source/lineage. Cap and paired test: `discovery-retry-decay8-.7-combat-discovery70-c-trip395.tar.gz`, `retention-control-.7-combat-discovery70-c-trip400.tar.gz`, `retention-paid-feather-.7-combat-discovery70-c-trip400.tar.gz`. Fresh 80-d completion `discovery-retry-decay8-.8-combat-discovery80-d-trip291.tar.gz`.

### Second paid retention candidate: actual carry achieved, not full breakthrough

From same trip395 earned state, second opt-in permits the actual existing feather action after at least two wins and relevant gear on the **current cleared★** as well as next★, if that site previously lost and town G is below max(8000,★×2500), with ≤8 scout returns/star. Standard action/recovery policy, discovery, rank-cap, cooldown, battle engine, reward and gear system otherwise unchanged. Exact diff in archive.

Matched initial five trips from same checkpoint:
- Control:20 fights/294Q,5 true wipes,0 returns,45 drawn/0 retained, final10250G.
- Second candidate:12 fights/167Q,3 true wipes/2 actual paid feather returns,28 drawn/14 retained, two feathers10000G, final23700G. Stock gear10 vs5, equipped current★ pieces39 vs37, enhancement sum60 vs56. Aggregate native maxHP17068 vs16968, MP2063 vs1972, DEF3317 vs3292, RES3654 vs3643, attack3760 vs3747 (some other attributes decreased; not uniformly stronger). Same initial seed, route/battle RNG naturally diverges after actual retreat; not identical fixed combat state paired beyond first retreat.
- Bounded 20 extra trips (25 total since fork), exit0 at cumulative trip420/Lv96; 78 fights/1104Q,65 wins,13 true wipes/11 paid scout returns/1 clear. 188 drawn/77 retained (including actual high-tier gear),11 feathers55000G. Final5/6 equipped weapons★10, prior all★9. Native attack sum4338, maxHP17423, maxMP2113, current G31375, inventory19. Still ★10 site/boss not yet clear, and extension has no matching 25-trip control. This is positive retention and preparation evidence, **not** proof of eventual completion or a production balance recommendation. Stopped at bounded cap.

Developer reproduction: `retention-current-tier-.7-combat-discovery70-c-trip400.tar.gz` and `...-trip420.tar.gz` include patch, exact source SHA and lineage. Native power comparison script `power-check-holdout.mjs` uses `computeStats/maxHp/maxMp`, paired checkpoint-derived `stats.jsonl` (trip400) archived separately. No user save or data. 

## Further independent same-shared-policy replication

| Fresh shared seed | Final status | Trips | Fights | True wipes | Clears | Q | Lv | Entered★ / cleared★ / regional boss★ | G |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|
| 80% combat-discovery80-f | MAP20 main clear |415|1568|166|248|25526|120|12 / 12 / 12|6511810|
| 70% combat-discovery70-e | Battle cap |417|1602|239|177|23148|96|10 / 9 / 9|66795|

Both independent starts use unchanged exact shared b918fe2b variant, cap500/1600 and actual map20-main criterion. 80-f clear under cap, no fork. 70-e stopped at cap rather than extend, following user's evidence scope. First22 ★9 expeditions all failed/zero gear carried in both independent 70-c and70-e. 70-e nevertheless eventually cleared★9; its full★9 totals 114 trips,101 wipes/13 clears,992 drawn/183 retained; ★10 11 expeditions all wipes/88 drawn/0 retained. 80-f ★9 totals104 trips,24 wipes/80 clears,1026 drawn/849 retained; ★10 12 trips,10 wipes/2 clears,186 drawn/44 retained. At least two low-accuracy fresh seeds replicate gear-retention pressure under this policy; no claim impossible human play or universal accuracy outcome. Count independent results from other agents (including failed/capped runs) before any cohort success rate; ours are not a universal sample.

Raw exact archives: `discovery-retry-decay8-.8-combat-discovery80-f-trip415.tar.gz`; `discovery-retry-decay8-.7-combat-discovery70-e-trip417.tar.gz`. Summaries in `80f-clear-70e-cap-summary.json`.

70-g third independent fresh shared sample (`combat-discovery70-g`) reached battle cap clean exit0 at trip386/Lv95,1604 fights (trip boundary),22761 answers,1422 wins/182 true wipes,203 cleared trips,★10 entered/★9 site+regional boss, MAP20 false,1690620G. This seed had stronger ★9 retention than c/e (110 trips,63 clears/47 wipes,1420 drawn/944 retained) and early ★9 clear, yet ★10 17/17 attempts wiped,40 drawn/0 retained. Thus three independent fresh70 shared lineages c/e/g all capped around ★10 entered / ★9 site+regional boss, but with widely different residual assets; money poverty alone does not explain progression friction. No global player or enemy parameter change adopted. Archive `discovery-retry-decay8-.7-combat-discovery70-g-trip386.tar.gz`. Do not extrapolate to universal 70% human outcome; experimental cap and fixed-role policy are explicit.

80-h further independent shared fresh seed (`combat-discovery80-h`) also reached first battle cap rather than MAP20 main completion: trip385/Lv120,1603 fights/24119 answers,1443 wins/160 true wipes,224 clears,★12 site and regional boss both cleared, MAP20 false,11804730G. Last20 settled trips all successful (18★12, one★7, one★9), discovered sites59→62/12 regions, indicating slow route exploration rather than terminal combat losses. Preserve as nonclear in exact cap cohort; do not treat regional★12 as MAP20 victory or exclude this sample to inflate success rates. No extension for this cap. Archive `discovery-retry-decay8-.8-combat-discovery80-h-trip385.tar.gz`.

## Final independent fresh cohort outcomes in this worker

Fourth fresh shared70-j capped at trip409/Lv96,1602 fights/23700 answers,1363 wins/239 true wipes,169 clears,★10 entered/★9 site+regional boss, MAP20 false,G50320. ★9 89 trips (11 clears/78 wipes),966 drawn/140 retained; ★10 24/24 wipes,118 drawn/0 retained. Fourth fresh shared80-k capped at trip395/Lv120,1601 fights/24241 answers,1447 wins/154 true wipes,240 clears,★12 site and regional boss, MAP20 false,G13147765. Last20 all successful, sites68→71, slow lawful discovery not terminal combat loss. These are explicit cap nonclears. No continuation counted as another sample.

Fresh mutually independent **shared-policy-only** rows in this worker: 70-c/e/g/j all four caps at ★10 entered / ★9 site+regional boss; 80-d/f two MAP20 clears, 80-h/k two caps (both reached★12 regional boss). Do **not** aggregate these as the whole team; other workers' 70% MAP20 clears and 80% cap/clear cases must be included in the full cohort. 80-b exact original frontier clear is separate policy; 90-c original+earned fork clear is single lineage, not an independent shared-policy run. Conservative c/d fresh lineages and their multiple forks are separate exploratory policy diagnostics, not same-policy cohort. Every completed/capped fresh terminal has an archive with raw settled trip prefix and generated checkpoint.

## Independent earned-state replication of gear-retention candidate (economy80-e source)

Other worker's fresh shared 80-e original cap archived at trip399/Lv94/F1603/Q22061,★10 entered/★9 site+boss,G13905,266 prior true wipes. Source exact b918fe2b, byte-identical generated checkpoint restored (SHA in lineage), native resources unchanged. Last60 original losses: ★9 boss30/33, ★10 strong7/midboss5/normal3/boss1 of16, plus other lower-tier failures. Original late boss often entered after four–six fights, high HP but depleted MP, 10–16 gear drawn then lost; no simple single-battle inference.

Identical source seed/accuracy, 10 subsequent trips per arm, same shared code/tactics/route and legal resource limits. Only candidate changes described:

| Arm | Fights | Questions | Wins | Wipes | Full clears | Paid returns | Drawn gear | Held gear | Final G | Shop | Enhancement | Adventure fee |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control unchanged |44|682|36|8|2|0|104|30|34005|94500|109500|30000|
| Current/next-tier paid retreat opt-in, as prior70-c |26|357|23|3|0|7|71|39|93755|134600|106450|26000|
| Every-trip native recommendation only |43|636|34|9|1|0|97|6|37205|40500|10000|13000|

Paid retreat arm used seven actual feathers35000G, not free items; held more equipment, fewer wipes and less answer load than control. End stock19 vs14; native aggregate attack4131 vs3834, RES3500 vs3356, HP15789 vs16394, DEF3244 vs3364, MP1907 vs1935. Both Lv95; actual ★10 site/boss still not cleared. This repeats **resource carry** benefit across independent earned-state sources, not a proof of full boss defeat or universal strategy. No production autoscout/forced popups added.

Every-trip recommendation candidate changes only `CAMPAIGN_RECOMMEND_EVERY=1` instead of3 (native recommender vs deterministic stock-only greedy interim policy). First common postbranch trip400 same site/85 questions/loss and same equipment summary. First equipment summary divergence at trip401 with same starting Lv/G/site: knight offhand rare+0→rare+1 and arm uncommon→common; healer offhand legendary→uncommon; bard accessory uncommon→common+1; mage accessory common+1→uncommon (all★9). Both lost (59 vs58Q); subsequent route RNG/equipment diverged. Final aggregate attack3719 vs3834, DEF3206 vs3364, RES3390 vs3356, HP16320 vs16394, MP1938 vs1935. Actual equipment changed, but no evidence that merely running recommendation more often improves progression; this small matched-source candidate is not adopted. No further extension after 10 trips.

Exact archives: `retention-control-.8-economy-discovery80-e-trip409.tar.gz`; `retention-current-tier-.8-economy-discovery80-e-trip409.tar.gz`; `recommend-every-trip-.8-economy-discovery80-e-trip409.tar.gz`. Source economy archive `economy-discovery80-e-trip399.tar.gz` separately retained by economy/root. All branch metrics count from source trip399, not a new independent campaign. Native power output in `retention-power/80e-stats.jsonl` and helper script.

**Overall working recommendation**: prioritize real carry/recovery affordance and a player-readable retreat choice, plus verification route policy that revisits lawful known gate after progress; don't manufacture assets or infer monster tuning from stale-route loops. Conservative policies reduce losses at cost of excessive no-XP battles; aggressive policies demonstrate full progress but some lower-accuracy cohorts experience severe repeated battle/gear loss. Need human play and further independent seed samples before production numbers. Keep valid game balance unchanged in this audit.
