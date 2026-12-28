# 2026-12-28 nightly V4 affix wiring audit

Baseline main e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941); actual public data assembled by loadLiveData() with no legacy flags. No gameplay change. The injected fixture equipment and enemy attributes are for effect isolation only, not legal natural progression, roll-frequency or difficulty evidence.

Run from repository root:
```
node game/verification/night-audit-affix/effects.mjs > effects.jsonl
node game/verification/night-audit-affix/action-pairs.mjs > action-pairs.jsonl
```

- All 43 active families / 144 target IDs are present in at least one common acquisition definition at EACH star 1–12, not just in retired registry. 144 gear reader/display rows all finite, at star1 origin high-end value. Matching registry support except explicitly grouped V4 aliases. All 144 catalog range displays for star1 finite; existing enchant-catalog.test.js checks every star, rarity, materials, and discovery boundary.
- Actual `computeStats` output increases for HP MP STR DEX MAG DEF RES SPD LUK MND CRT EVA ALL_STATUS_RES (13 IDs); actual allyElementMultiplier decreases for all 11 ELEM_RES IDs; actual allyStatusChance decreases for all four representative STATUS_RES groups. All 18 STATUS_ON_HIT IDs return positive pre-resistance proc rate, **not** actual landed proc observation. Existing public tests boss-taunt/adventure-v4-integration cover selected real application and proc gating.
- 66 controlled pairs/profile rows, with one fixed seed, not probability distributions. All 18 TYPE_BONUS, all four VS_STATUS groups, 7 additional direct effects (WEAK_DMG/NORMAL_DMG/WEAPON_SKILL_DMG/MAGIC_DMG/FIRST_HIT/DEF_PIERCE/RES_PIERCE) and 11 ELEM_DMG IDs increase actual HP damage through resolvePending. All 18 TYPE_RES decrease actual incoming HP damage on one controlled direct attack (131→105 with test 20%); first attempted enemy fixture killed party member in both arms, so lower strength was used to avoid HP-floor censoring. All 8 ELEMENT IDs have actual 0.08 share on 1H attack profile; this is not simultaneous all-element damage proof. Existing f2/combat-formula tests cover 2H and split cases.
- Remaining reader-only or partial effect verification: CRIT_DMG, HEAL_POWER, HIT, PARTY_BUFF_POWER, 18 STATUS_RATE, DOT_POWER, PHYS_CUT, MAGIC_CUT, EXTRA_HIT, COUNTER, SHIELD_POWER, HEAL_RECEIVED, MP_SAVE, LIFESTEAL, MP_ON_HIT. Static runtime consumers exist; historical tests include selected action checks (affix-combat-v2, player-reactions, boss-taunt, build-mechanics). Do NOT count every ID as battle-activation verified. Each ID is a row in effects.jsonl. Practical acquisition/weight/caps, multi-target, actual authored skill interaction, long-run effects and balance require separate cohorts.
- Candidate recommendation audit finding (no gameplay change): recommendation-roles.js uses `statuses.has(id)` for VS_STATUS groups; current row ID is group 'dot/lock/limit/weak', while skill profile tracks individual status IDs. A matching group therefore cannot get high synergy credit. Role score also reads legacy registry caps (TYPE_RES 20 vs current combat 40). These are heuristic mismatches, not confirmed gameplay failures; compare automated gear selection vs manual control with current real loot before changing recommendation weights, especially because previous auto-equip changes affected wipe rates. 
- Delayed special status paths (arcaneMark, specialized hooks) call inflictEnemy with their own statRate; current targeted STATUS_RATE values may not contribute in some special effects. Do not change without tracing each explicit exception and comparing against authored skill behavior. V4 extra skill proc explicitly remains a separate pre-resistance roll.

## Confirmed recommendation mismatch and narrow correction

`recommendation-pairs.mjs` uses current public loadLiveData, actual rollOrdinaryBattleGear with controlled same-category rarity, then substitutes only legal affix keys/values within the real mint range. Every unaffected roll remains identical; all other slots locked. `equipRecommended` is the production entry point, not just isolated roleScore. Gear combinations (including forced origin rarity) are earned-like synthetic, not natural acquisitions.

| Controlled comparison | Baseline recommendation | Corrected recommendation | Six paired real-engine actions |
|---|---|---|---|
| Thief with poison-setting active skill, two same-base rare dagger rolls | irrelevant lock 6% | matching dot 4% | against already poisoned enemy: 80–130 → 83–135 HP damage, +3–5 per hit; non-poisoned controls unchanged |
| Knight body, two same-base origin rolls, two other 11% species resistance pieces | body +10%, total32% | body +13%, total35% | matching species: 53–58 → 51–55 HP taken; unmatched species controls unchanged |

Both selected item UIDs change to the appropriate candidate and character stat sheets and skill loadouts remain identical. No damage formula, equipment value, balance weight or eligibility modification. Fix evaluates grouped status against individual IDs from loaded skills using the same group declaration as combat, and reads V4 combat caps when V4 gear is worn (rather than legacy registry caps). The old registry fallback is unchanged for historical fixtures. Because the recommendation is heuristic and does not know the enemy, matching-condition credit remains the existing weight, not a guaranteed globally optimal choice. The six seeds are isolated action pairs, **not** win-rate or natural progression evidence. New recommendation tests fail on baseline and pass on patch; related recommendation/auto-change tests also run.

Reproduction: `node game/verification/night-audit-affix/recommendation-pairs.mjs` with baseline or corrected recommendation-roles.js. Paired raw outputs retained.

## Supplemental current-engine action endpoints (December 29, 00:32 JST)

All 50 formerly reader-only or pre-resistance-only effect IDs were additionally activated in isolated current V4 action fixtures. These are synthetic, unlocked, legally equippable origin-range affix specimens; no free items were used in the natural campaigns. No production parameter changes.

```sh
node game/verification/night-audit-affix/status-actions-v4.mjs 256 > status-action-pairs-v4.jsonl
node game/verification/night-audit-affix/remaining-effects-v4.mjs 128 > remaining-action-pairs-v4.jsonl
```

- 18 targeted `STATUS_RATE` IDs × 256 paired authored skill actions at a controlled resistance tier: every ID increased actual landed status counts; zero blocked actions, zero base-only status outcomes. The fixture varies no enemy action, weapon base, skill level or caster build between arms.
- 18 `STATUS_ON_HIT` IDs × 256 seeds × five action conditions (23,040 actual action resolutions): all 18 landed on correctly answered attack skills (44–120/256 depending on the ID). Zero proc outcomes in the missing-affix, incorrect-answer, ordinary-attack, and immunity fixtures. This measures isolated proc eligibility and actual application, not real equipment distribution or boss probabilities.
- 14 additional IDs × 128 paired actions (3,584 resolutions): observed an actual outcome change in every ID. Critical damage increased on 19/128; extra hit on 20/128; counter on 14/128. HP absorption, MP recovery/discount, healing, received healing, party buff strength, shield creation, physical/magic mitigation each moved the intended value on 128/128. DOT tick increased on all 51 paired landed states (77 did not land, excluded from tick comparison), using an intentionally large fixture enemy HP so percent DoT cannot be clipped; the tick ratio, not the absolute amount, is meaningful.
- HIT compared 27→49 actual hits/128 at synthetic evasion 75%. The base path uses `!(roll < evasion)` and the positive-accuracy path uses `roll < (1-evasion+accuracy)`; same-seed individual flips in both directions when switching branch (27 base-only, 49 bonus-only) are expected from reversed roll orientation, not a negative accuracy probability. Do not read the 49/128 as a rate for real enemies or as per-seed monotonicity. No change to hit calculation.
- Aggregate prior 66 action/profile IDs and 28 direct-reader IDs plus these 50 action IDs = all 144 with a measured endpoint. 108 actual-action IDs (58 previous + 50 supplemental), eight profile-only elemental IDs, 28 stat/resistance direct-reader IDs. This is not full coverage of all multi-affix combinations, all targets, natural roll values, bosses, or interaction conditions. JSONL contains per-ID counts, concrete paired examples, explicit sample sizes, and deterministic seed reconstruction from the script.

The initial README scope above is historical for the first probe. These supplemental results replace the previous claim of 32 reader-only and 18 pre-resistance-only IDs; no further gameplay defect was demonstrated in the selected action fixtures.

## Additional elemental and incoming-status action coverage (December 29, 00:39 JST)

```sh
node game/verification/night-audit-affix/element-resistance-actions-v4.mjs 128 > element-resistance-pairs-v4.jsonl
```

- All 11 elemental resistance IDs reduced matching incoming HP damage in 128/128 controlled pairs each and left the unrelated element unchanged, no deaths. This is an actual single enemy action, not the prior multiplier-only test.
- All 8 added-element IDs were exercised in both a one-hand and a two-hand legal V4 gear fixture, 128 pairs per affinity condition. Actual added contribution on neutral/weak targets, 8%/12% profile values, immune added element leaves the original physical damage unchanged. No blocked actions.
- All 20 individual status IDs represented by the four status-resistance groups were exercised through an enemy action, with the group affix, all-status resistance affix, and unrelated-group controls, 128 pairs per status/condition. Every status had fewer actual inflictions with both matching group and all-status resistance, no inverse paired infliction, unrelated status unchanged, no deaths. The fixture explicitly asserts a single enemy action and snapshots before the target's next turn so immediately consumed control effects are not miscounted as failed application.
- 33,280 additional actual action resolutions (not battles): 11×128×4 + 8×2×3×128×2 + 20×128×6. Added to the earlier 50-ID and original probes, 132/144 IDs have actual action endpoints and the remaining 12 are ordinary ability stat readers. Full simultaneous builds and every authored enemy action remain outside this isolated coverage.

## Remaining ordinary stat-affix action endpoints (December 29, 00:42 JST)

```sh
node game/verification/night-audit-affix/stat-actions-v4.mjs 256 > stat-action-pairs-v4.jsonl
node game/verification/night-audit-affix/stat-actions-v4.mjs 2048 LUK > luk-flee-action-pairs-v4.jsonl
```

All 12 remaining stat-affix IDs were measured in current native battle actions with one legal origin-value effect changed. Each increases the matching actual battle stat. HP preserves more HP after the same direct attack; MP leaves more MP after a skill; STR/DEX/MAG increase damage, MND increases real healing, DEF/RES reduce damage. Each of those eight moves the intended outcome in 256/256 matched actions. SPD advances the ally before the enemy in 132→224/256, CRT increases damage on 18/256, EVA decreases enemy hits 234→210/256. LUK increases the actual escape chance 52.85%→53.26%; the first 256 pairs had identical escape counts, so the LUK-only sample was extended to 2048 pairs, 1067→1076 escapes, nine paired improvements and zero paired worsening. The first 256 are a subset of the extended sample, not another independent sample.

10,240 additional action resolutions including that repeated initial LUK subset. Together with the 35,840 and 33,280 supplemental resolutions above, all 144 effect IDs now have at least one real game-engine action endpoint showing the intended effect, with finite valid V4 legal-value specimens. No additional gameplay change or new defects established in this isolated verification. Probability examples, role coverage, all interactions and natural acquisition remain separate.
