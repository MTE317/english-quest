# 2026-12-28 current named equipment and common comparator audit

Current production data baseline e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941); rerun on audit evidence branch d4668ba371b2f1cb3266c7d352ec13a05b0c337d, which adds evidence only. No gameplay change. Builds on the existing economy catalog.jsonl (238 named refs) and rarity/strengthening measurements; no high-volume duplicate sampling. Source/gear IDs are developer evidence, not user-facing spoilers.

From repository root:
```
node game/verification/night-audit-equipment/catalog.mjs > game/verification/night-audit-equipment/catalog.jsonl
node game/verification/night-audit-equipment/combat-pairs.mjs > game/verification/night-audit-equipment/combat-pairs.jsonl
```

## Source, category and eligibility

- All **238 currently obtainable named IDs** minted at least once in their specified source's actual V4 dedicated reward path, conditional on the selected rarity roll and victory. All were Rare at the lower roll, all had V4 and named generation marker; actual role, star, positive named identity and displayed definition matched. Ordinary extra drop rates and fixed enemy/base reward rates are recorded per reference. Full bounty roll simulations and ordinary drop distributions are already in the economy audit; guaranteed Rare floor and actual pity/availability are not natural acquisition guarantees.
- Named roles: 74 normal, 8 strong, 27 midboss, 77 boss, 52 bounty. Slots: 101 weapon, 35 shield, 64 accessory, 18 cloak, 8 head, 10 body, 2 arm. 1,096 current common definitions; category/subtype table includes weight, hand count, usable-job count and rank for every star.
- All 238 named and current common rows check legal equip at required player Lv; the named items are usable by all 50 professions in **one-slot isolation** (shield uses a legal lightest 1H weapon). This is not a claim that a complete kit fits weight, or that all 50 jobs are naturally unlocked at drop time. No aptitude reintroduced.
- The rarity floor folds Common/Uncommon into Rare on dedicated names; current named reward weights imply standard rare/epic/legendary/artifact/origin 81/11/5/2.5/.5%; bounty dedicated slots 55/30/10/4/1%. Existing empirical distributions and bounty guarantee samples are in `night-audit-economy`.

## Matched static comparison

Every named ID had actual obtainable ordinary comparator(s) with same star and exact same category/subtype (including armor weight class). 655 item-to-item pairs per configuration; six configurations Rare/Epic × +0/+5/+10 = 3,930 comparisons. Ordinary preview is the public mint definition, and named is current minted instance. Rarity gap fill matches each required rarity, remove random affixes on BOTH arms to isolate the identity, and report actual equipmentPerformance base / fixed values and actual equipment weight.

A conservative numeric partial order combines fixed stat increments with base stats, weights inversely, and compares other numeric fixed effects as separate dimensions. Different hand count or native additional element is incomparable (not evidence of dominance). It cannot determine the worth of multiple conditional effects, damage or healing caps, skill/job synergy, or differently rolled gear.

At all six configurations:
- **0/238** named were strictly dominated on all included dimensions by any same-subtype ordinary comparator.
- 176 named dominate at least one ordinary comparator, of which 14 dominate all their same-subtype candidates. Remaining 62 incomparable in this conservative partial order.
- Named advantage is expected to reflect dedicated acquisition value. The 14 raw-dominant rows are *not* proof of best builds; fixed effects have conditional utility and rare random affixes, acquisition burden/weight+other slots may reverse ranking. No global equipment nerf or star-gap adjustment warranted on this evidence.

## Real native engine action sample

6 representative named-vs-ordinary pairs, stars1/4/8/12, 5 slots/types (weapon, accessory, armor, shield; physical and magical weapon separately). Same character level, legal slot, same hand category where applicable, Rare +0 and +5; each arm holds the same two legal common affixes at sampler midpoint. Four fixed seeds × matching/control conditions × two enhancement levels × six item pairs = **96 paired actions /192 native executions**, with a same-★ and same-Lv curated enemy; single native `resolvePending` or `nextTurn`, not simplified formula. Empty non-test slots isolate the named item's effect; source drop rarity/strength are deliberately forced; no natural progression or complete win measurements. Incoming values are HP loss (lower better). Representative averages at +0:

| Comparison | Matching ordinary→named | Control ordinary→named |
|---|---:|---:|
| ★1 physical weapon (same 2H type, different weight) | 74.50→95.50 | 74.50→81.25 |
| ★1 resistance accessory, different incoming physical element | 60.75→44.50 | 60.75→68.00 |
| ★4 magic weapon, different authored attack attribute | 231.00→263.00 | 231.00→227.00 |
| ★8 physical weapon, matching/nonmatching species | 487.50→602.50 | 487.50→502.00 |
| ★8 armor, actual physical-vs-magic incoming | 128.25→119.25 | 169.00→169.00 |
| ★12 shield, actual matching/nonmatching incoming attribute | 194.75→147.50 | 138.00→138.00 |

+5 pairs retain the expected directional behavior. In particular resistance gear trades off increased incoming damage in the wrong attribute; magic specialist weapon beats a higher-spell common in matching element, but loses in unrelated element. These prove genuine conditional value rather than catalog-only efficacy, but do not exhaust all weapon/armor archetypes or fixed effects. No confirmed defect; keep current values. Next step if requested: natural earned gear + actual matching stage encounters for representative roles, track complete-kit weight pressure and measured battle/expedition outcomes.
