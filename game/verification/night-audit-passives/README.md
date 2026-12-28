# 2026-12-28 passive activation gap closure (current public roster)

Original run base main `e0b3ab77a3144aa5bc10478431086e456a0f8592` (#941); public data via `loadLiveData()` with no legacy flags. #942 changed tests, not the tested production paths. After the audit host was reprovisioned, the identical probe was reconstructed and all sixteen rows reproduced on the #947 evidence branch `70e6301b41d217e1d0caf9f4253fcb2b98044ce0`. No production values or handlers altered. Synthetic mechanism fixtures only (unlocked through arena tier grants, AP reserved for real learn/upgrade, job change and legal weapon checks; fixed enemy and seed). No claim about natural acquisition, job balance or win rates.

```
node game/verification/night-audit-passives/remaining-passives.mjs
```

All nine IDs and 16 requested rank endpoints pass native trigger comparisons:

| ID | off | Lv1 | Lv5 | observation |
|---|---:|---:|---:|---|
| hero-P04 | ally HP0, ward0 | HP1, ward0 | HP1, ward10 | other ally saved on lethal direct hit; second fatal attack does not save |
| archaeologist-P03 | 296 | 370 | 407 | analyzed weakness damage, unscanned 289 both |
| archaeologist-P04 | 73 | 62 | 57 | direct incoming damage from analyzed foe, unscanned 73 both |
| machinist-P04 | 68 | 85 | 94 | real summoned machine's round-start hit |
| puppeteer-P03 | 124 | 99 | 87 | summoned unit's physical guard HP loss |
| puppeteer-P06 | ally58/unit0 | ally0/unit124 | — | autonomous cover at ally29% HP, without authored guard |
| berserker-P03 | 410 | 492 | 533 | single-target 2H weapon hit; all-target control371 both |
| black_mage-P10 | MP0 | MP5 (max104) | — | native post-victory recoverAfterBattle; dead member MP0 |
| ninja-P01 | followup147 | 177 | 191 | explicit clone consumption via real pending action; main340 unchanged; no-clone340 only |

The black mage test calls the exact exported recovery procedure used by actual victory settlement, not a full expedition simulation. The other eight passive IDs run actual resolvePending / nextTurn pathways, including actual enemy damage, clone consumption, summoned-device states and round transition. No data-presence-only assertion regarded as fired. Fixed seeds41/2027 and curated state isolate the mechanism; they do not test every matchup, every intermediate skill rank or all inherited/equipment interactions. Detailed ID/entity info is developer evidence, not user-facing spoilers.
