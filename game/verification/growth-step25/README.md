# STEP2.5：必要経験値の最終比較

基準 main `cc7068d2e925ed72894872c6a1add46437d39649`（#633）。プレイヤーの現行EXP式をAとして固定。敵Lv・能力・行動・報酬、ドロップ・全滅・帰還条件は変更しない。検証用の `P` は C'（Lv10の逆転を解消）、`P-prepared-feather` は同じ曲線で帰還の羽を現行レシピから1回だけ用意する方策。

[検証結果と採用判断](results.md) · [★別実測台帳](campaign-measurements.md)

## 試行

各方策の各条件を12独立シード、通常の6人、正答率80%、日誌なし、最大300戦。旧検証からAの3方策（36系列）と標準C（12系列）を同じ基準で再利用し、その他（96系列）は今回追加。遠征の進行が変わった後は、同じシードでも敵や問題が1対1で同じとは限らない。

まずC'単独が標準・熟練者の最終撃破または到達・再挑戦に意味のある改善を示すかを比較する。出題＋5%超、全滅中央値＋2回以上、序盤や通常戦の明かな悪化は要再検討。小差だけで本番適用せず、各★の装備更新、技能習得、勝敗、出題、遠征、下位★への再訪を確認する。出題合計には早期撃破／打ち切りの影響もある。羽の効果はC'単独との差で読み、XP式の採否を羽群の成績だけで決めない。

## 再現

```sh
node game/verification/growth-step25/ledger.mjs
bash game/verification/growth-step2/run.sh P standard observe 1 2 300 /tmp/p-standard-1.json --step25-reference
bash game/verification/growth-step2/run.sh P standard prepared-feather 1 2 300 /tmp/p-feather-standard-1.json --step25-reference
node game/verification/growth-step25/report.mjs <今回の計測SHA> /tmp/全アームの生データ/*.json > /tmp/step25-report.json
```

![現行・C・C'の必要経験値曲線](xp-curve-lv1-24.svg)

[Lv1〜99の必要・累計EXP](xp-ledger.csv)。累計はLv1からそのLvに達するまで。Lv99は上限のため次Lvの列が空欄。戦闘不能者やレベル差の既存処理を変えない。保存済みのキャラLv／EXPはロード時に変換しない。
