# Dedicated passive intermediate levels

Production data/engine baseline: e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941); existing evidence checkout only changes verification. Run from repository root:

```sh
node game/verification/night-audit-passives/intermediate-passives.mjs > game/verification/night-audit-passives/intermediate-passives.jsonl
```

Seven max-Lv5 IDs that required a dedicated endpoint trigger were additionally tested at Lv2/3/4. All 21 native calls passed assertions against disabled-passive controls. Curated fixture, native arena grant/job change, learn/upgrade/equip and attack/reaction/round engine pathways; no production modifications, no actual personal save or natural-progression claim. Lv1-only P06/P10 excluded because they have no intermediate levels. This proves the specified mechanism and observed scaling, not every trigger combination/seed.

| Passive | Disabled | Lv2 / 3 / 4 evidence |
|---|---:|---|
| Puppeteer P03 | puppet damage 124 | 97 / 94 / 92 |
| Machinist P04 | autoattack 68 | 87 / 89 / 90 |
| Archaeologist P03 | analyzed outgoing 296 | 377 / 385 / 392; unscanned 289 unchanged |
| Archaeologist P04 | analyzed incoming 73 | 61 / 60 / 59; unscanned 73 unchanged |
| Hero P04 | lethal target HP0 | HP1 once, ward 2 / 4 / 6; second target HP0 |
| Berserker P03 | single targeted 410 | 500 / 508 / 516; all-target 371 unchanged |
| Ninja P01 | clone follow-up 147 | 180 / 183 / 185; main 340 unchanged, no clone = no follow-up |

No defect found in these fixtures.
