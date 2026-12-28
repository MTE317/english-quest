# Earned final-state investment sensitivity (2026-12-28 22:29 JST)
Baseline current production e0b3ab77a3144aa5bc10478431086e456a0f8592 (#942 changes only tests). Input is the actual synthetic fresh-start 100% MAP20 completion lineage (1,055 battles, 13,961 questions, Lv117, trip249); exact compressed input remains in `game/verification/night-audit-natural/results/map20-complete-checkpoints.json.gz`. No user save or production data was modified. Counterfactuals are disposable copies of this earned snapshot only; not three independent natural campaigns.

All 45 equipped items are ★12. Liquid 2,747,580G, 61 stored spare items, held 1★12 and 1★11 enhancement stone plus very small lower-star stock. All 45 otherwise valid next upgrades are blocked by stones, zero by G alone. Native `enhanceQuote`, `starStonePlan`, `enhance`, `dismantle` (seed 91283) execute legal payments and salvage; no extra stones or G. Keep 10% liquid reserve. Balanced mode prioritizes weapon/armor, then other slots per pass; weapon-only mode sacrifices same spare gear but invests only in weapons.

|Arm|Disassembled|Upgrade increments|G spent|G remaining|6 weapon enhancements|
|---|---:|---:|---:|---:|---|
|Current|0|0|0|2,747,580|5,5,5,5,2,5|
|Existing stones only|0|0|0|2,747,580|5,5,5,5,2,5|
|All spare items, balanced|61|36|1,014,165|1,733,415|6,6,6,6,3,6|
|All spare items, weapon only|61|20|2,040,450|707,130|9,9,8,8,5,8|

After extreme disassembly all 45 next upgrades still stone-blocked. Sacrificing entire spare inventory is not a recommended general player policy (alternative jobs/builds lose access to those pieces). The normal campaign policy capped enhancement at +5 and retained useful spare gear, so unused G is partly a policy/cap choice, and partly actually stone-limited. Do not increase prices simply to reduce liquid balances.

## Same-state battle sensitivity
12 matched enemy/combat seeds per arm at 100% and 80% accuracy, actual final boss, native current engine using standard action selection and explicit taunt diagnostic; HP/MP restored as in town, actual earned items, no free inventory. 72 battle rows, not an expedition or independently earned state. Same initial seed streams can diverge as actions differ. Small sample; not universal strength estimates.

|Accuracy|Current wins / median Q|Balanced after sacrifice|Weapon-only after sacrifice|
|---|---|---|---|
|100%|9/12, 46.5|8/12, 46.5|9/12, 45.5|
|80%|4/12, 50|4/12, 50|4/12, 50|

No robust win-rate gain despite expensive extra investment. Preserve existing rates pending larger paired samples and other gear/route/role optimizations. Not evidence enhancement has no value: fixed late boss, one earned party, small sample, only extra levels beyond actual progression, retained item constraints and mixed RNG effects.

Reproduce from repository root:
```sh
BATTLE_DIAGNOSTIC=1 node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-20261228/postgame-economy/earned-upgrade.mjs game/verification/night-audit-natural/results/map20-complete-checkpoints.json.gz
```
Raw JSONL includes investment next-step blockers and all individual battle results. No names or tactics in the summary; raw internal identifiers are developer evidence.

## Actual earned independent shared-policy cohorts, 00:17 JST
Six fresh 80%/90% starts (three per accuracy, b/c/d) are documented in `cohort-summary-bcd.json`, `earned-economic-summary-bcd.json.gz`, and `final-earned-upgrade-readiness-bcd.json`. All six reach a regional ★12 boss clear; each accuracy has two actual final-map clears and one final location not yet discovered at the battle cap. Four actual final clears have 0 next-step enhanced items affordable by available tier stones, despite 0.909–3.714M G; two censored late repeats have 294/511 ★12 stones and all individual quotes affordable, overwhelmingly +5-policy-capped. This is not evidence for an unconditional price or supply change.

Reproduce from the exact archived `economy-discovery{80,90}-{b,c,d}-trip*.tar.gz` terminal paths in the natural-cohort manifest, in checkpoint branch commit 6c9fc892fb2269201986be05e40ffb99f270f965:
```sh
python cohort-summary.py /path/to/six-terminal-archives/*.tar.gz > cohort-summary-bcd.json
python earned-economic-summary.py /path/to/six-terminal-archives/*.tar.gz > earned-economic-summary-bcd.json
# Extract the six archives independently, preserving matching .checkpoint.json and .jsonl files.
node final-earned-upgrade-readiness.mjs /path/to/game-checkout /path/to/extracted/*.checkpoint.json > final-earned-upgrade-readiness-bcd.json
```
Use only those six paths, not earlier snapshots or dependent forks. Quote affordability is individual, not simultaneous. Current engine source and cohort policy are pinned in archive metadata.

## Updated 80%/90% e cohort (00:45 JST)
The eight comparable terminal b/c/d/e cohorts are now in `cohort-summary-bcde.json`, `earned-economic-summary-bcde.json.gz`, `final-earned-upgrade-readiness-bcde.json`. Use their eight terminal archive paths in current natural-cohort manifest (checkpoint b5811b59d73c3862be8ac4143c6b67a579408c53). 80% 2/4 final clear, two caps (one undiscovered solved ★12 farm; one genuine attrition ★9 completed / ★10 entered). The latter reached 1,603 battles, 266 actual wipes, 13,905G, 40.61% gear retention overall, 51 of last 60 trips lost, zero individual next-tier stone-affordable upgrades. 90% 3/4 final clear, one undiscovered cap. All five actual final-clear endpoints have zero individually stone-ready next upgrades despite G; the two solved farm caps have ample reserves. This separates combat attrition and route-search cap; no blanket pricing or supply adjustment.

## Final b–f economic cohort subset (01:17 JST)
Ten independent terminal same-policy fresh starts, 80%/90% five each: 80% two final clears, three censors with distinct causes (one ★12 solved farm/undiscovered, one ★9 repeated real attrition, one still advancing with ★12 site clear/regional boss10); 90% four final clears, one solved farm/undiscovered. Complete subset medians and flows in the bcdef result files and final-bcdef-readme.md, source+results package economy-earned-final-bcdef.tar.gz at checkpoint branch a1fb5af0d798a26a9bc6559851b0092f3aa2dd78. All six actual final clear endpoints had no individually stone-affordable next upgrade despite 0.91–3.71M G; two solved farm caps held511/294 ★12 stones under +5 policy ceiling. Early ★4 median retention 38.76%/28.34%, town G3352.5/3202.5. This is a same-policy subset, not the full independent sample or a reason for universal G/stone change.
