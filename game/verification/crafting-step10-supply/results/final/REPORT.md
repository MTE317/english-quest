# STEP10 supply/settlement: final integration measurement

- #1137 baseline 80fbf186, #1143 integration runtime 8129e4. Latest #1143 440499f only README/browser-test changes.
- All 123 sites, 12,300 forced-win native expeditions per version; 60,400 settled battles and 3,075 checkpoints per version; two independent ordinary trials/site/arm, one protected search trial/site; 1/3/5/10/20 checkpoints, seed salt 20270102. 15,375/15,375 paired records exactly matched, canonical SHA identical; no ledger failure.
- Both versions ran locally before a cloud environment outage. Baseline raw and aggregate are durably in ../preliminary. Duplicate final raw and additional trace files in temporary storage were lost on environment reconnect; comparison numbers and summary below were observed directly before outage, not fabricated. Since all semantic records match, the baseline raw archive is the final semantic evidence, excluding measured commit SHA/time labels. The draft-only audit workflow recreates final raw files, including candidate and source trace, as CI artifacts.
- Real native GameSession / startRun / startNextBattle / afterBattle / returnToTown, all fights forced wins. Synthetic discovery and recipe progress, only starter G and no synthetic mats. No battle supplies, equipment/stone production, or sales in retained stock arms. Optional separate sale uses actual shop selling, reserves four each + selected goal, no double-counting. No direct gear rewards. Actual victory and preparation costs are separate STEP10 combat/allocator questions.
- 246 matched ordinary 20-run pairs: mean uses 2.4512, spend 55.3252 materials, gross rare increase 5.0244, net rare change -6.5366, net total change -50.3008. 198 net rare declines, 26 rises,22 ties; all 12 stars show mean net rare decline. 123 protected goal series: first ready time 116 same, 6 neither, 1 earlier, 0 slower. Protected material consumption assertion passed throughout.
- 494 new material IDs / 869 placement enemy rows / 56 rare habitats / 27 legend sources. One material unobserved in broad sweep proved reachable: 200 additional successful native expeditions, 1,200 settled battles, 42 source appearances, 8 actual drops. Thus all 494 observed in union. Test trace internal developer-only; not a guarantee of natural acquisition pace.
- Cost hypotheses equal paired seeds, representative site each star, protected policy, 20 clears per site/arm (480 candidate trips, 2,760 battles). Current 20/30, candidate 15/25, candidate 10/15. Candidate loader replaces one exact expression in memory, no production changes.

| Search cost | Mean uses | Mean materials paid | Mean gross rare | Mean net rare | Mean total retained |
|---|---:|---:|---:|---:|---:|
|20/30|3.4167|72.5|55|34.1667|265.25|
|15/25|4.5833|73.75|60|36.75|269.0|
|10/15|6.75|72.9167|64.25|41.0833|274.0833|

No goal first-ready acceleration, 15/25 delayed one goal and 10/15 delayed none. Recommend retain current price pending actual shared-resource crafting/natural play. Lower price enables more uses but sample limited and no demonstrated first equipment benefit. No adoption.

## 20周条件付き比較

各数値は平均 / 中央値 / P90。各条件で各サイト2独立系列。Gは戦闘全勝条件付き、消耗品・制作支出・任意売却前。探索は素材払いのみのためG同一。各★の詳細な1/3/5/10/20周データは比較同値の基礎生データおよび `summary.json.gz` を参照。

|★|系列数/条件|素材残量：探索なし|素材残量：探索あり|レア残量：探索なし|レア残量：探索あり|純獲得G：探索なし／あり|
|--:|--:|--:|--:|--:|--:|--:|
|1|14|230.1 / 218.0 / 314.0|200.9 / 188.5 / 261.0|32.0 / 30.5 / 44.0|26.9 / 26.5 / 35.0|32,109.3 / 31,990.0 / 38,970.0|
|2|14|228.1 / 213.0 / 310.0|190.7 / 185.5 / 234.0|25.1 / 21.0 / 41.0|22.6 / 21.5 / 31.0|72,449.3 / 70,575.0 / 127,370.0|
|3|20|265.4 / 230.5 / 340.0|217.1 / 184.0 / 268.0|34.1 / 29.5 / 45.0|26.5 / 24.0 / 37.0|148,930.2 / 133,330.0 / 220,155.0|
|4|20|266.1 / 250.0 / 333.0|214.2 / 203.0 / 256.0|31.9 / 30.5 / 40.0|27.4 / 27.0 / 33.0|302,349.0 / 278,735.0 / 377,640.0|
|5|30|269.8 / 250.5 / 284.0|223.2 / 213.0 / 240.0|34.6 / 29.5 / 44.0|26.8 / 25.5 / 31.0|474,142.0 / 419,060.0 / 619,480.0|
|6|22|295.1 / 279.0 / 347.0|232.7 / 222.0 / 276.0|38.2 / 33.0 / 55.0|28.0 / 25.5 / 38.0|694,494.1 / 590,425.0 / 938,390.0|
|7|24|269.0 / 237.0 / 347.0|223.2 / 204.0 / 269.0|31.1 / 28.0 / 49.0|26.8 / 24.5 / 35.0|1,165,765.4 / 1,001,845.0 / 1,478,540.0|
|8|24|288.1 / 267.5 / 387.0|234.8 / 221.5 / 303.0|36.1 / 34.0 / 49.0|30.9 / 31.0 / 38.0|1,682,955.8 / 1,617,290.0 / 2,376,200.0|
|9|22|290.4 / 295.0 / 340.0|238.4 / 244.0 / 277.0|39.0 / 38.5 / 54.0|30.1 / 31.0 / 38.0|2,486,454.5 / 2,532,050.0 / 2,951,100.0|
|10|20|346.2 / 358.0 / 452.0|281.6 / 294.5 / 360.0|45.5 / 43.0 / 72.0|35.4 / 37.0 / 48.0|4,103,415.0 / 4,140,900.0 / 5,513,100.0|
|11|18|264.7 / 236.5 / 407.0|224.3 / 208.5 / 320.0|31.6 / 30.0 / 48.0|28.3 / 29.0 / 39.0|4,869,730.6 / 4,457,200.0 / 7,323,800.0|
|12|18|348.3 / 396.5 / 478.0|286.1 / 321.0 / 397.0|43.5 / 43.0 / 66.0|37.0 / 39.5 / 53.0|9,314,469.4 / 9,512,850.0 / 14,215,700.0|

