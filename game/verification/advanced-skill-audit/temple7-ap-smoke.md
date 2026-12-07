# 現行STEP6・新規セーブの神殿Lv6/Lv7到達試走

基準 `ac7aeab`。手元のAPを直接増減せず、ゲーム本体の進行・戦闘・購入・売却・学習記録を使用。パーティは基本6人、強敵への任意挑戦は見送り、1地点につき攻略試行2回。新規セーブの春・夏。正答率は乱数で入力し、実際のプレイ時間とは異なる。

| 設定 | 試行数 | 通過地点数 | 終了時ランク | 終了時AP（1人目） | 神殿Lv6/Lv7への到達 |
| --- | ---: | ---: | --- | ---: | --- |
| 80%・序盤技能を買って温存 | 4 | 10 | 全E+ | 1,070–1,367 | 0/4 |
| 80%・基本職へ継続投資 | 4 | 20 | 全D+ | 2,080–2,369 | 0/4 |
| 95%・投資と装備改善、学習支援あり | 4 | 14, 29, 29, 29 | D、C×3 | 1,336–5,390 | 0/4 |
| 同95%・夏・失敗時に実績ある周回先へ戻る | 2 | 21, 32 | D+、C | 2,622–6,877 | 0/2 |

早い技能投資を控える方策は、この編成・ルートではAPを残したまま先へ進みにくかった。一方、基本職へ投資する方策も、後半に基本職の買える技能を揃えるとAPが再び貯まる。これはC+/Bの解禁時AP、熟練プレイヤーの攻略限界、必要な敵数値の変更を示さない。本試走で到達しなかったLv6/Lv7は、APIで必要APと技能が成立すること、0/10/20AP付近の持越しを別に確認した。転職料や敵数値はこの試走結果だけでは変えない。

```bash
EQ_SEASONS=spring,summer EQ_ACCURACIES=.8 EQ_SAMPLES=2 EQ_BOUNTIES=0 \
EQ_AUDIT_AP=reserve node game/verification/world-progression-v2/measure.mjs /tmp/audit-ap.json
# 2行目の reserve を spent に変えると基本職へ継続投資。
EQ_SEASONS=spring,summer EQ_ACCURACIES=.95 EQ_SAMPLES=2 EQ_BOUNTIES=0 \
EQ_AUDIT_AP=spent EQ_ECONOMY_POLICY=build EQ_JOURNAL_EVERY=2 EQ_RECOVERY_RESERVE=party \
node game/verification/world-progression-v2/measure.mjs /tmp/audit-ap-build.json
# 最後の行の前に EQ_AUDIT_FARM=20 を付け、季節を summer のみにすると周回条件。
```
