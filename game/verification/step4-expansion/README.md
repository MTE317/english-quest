# STEP4 ⑤・⑦ 実装と戦闘検証

基準は PR #896 のマージ後のツリー（main ec7bd739fa7e07f0f21c35c2ea0bdaf680b3fe69）。配置候補は隣接ディレクトリの `step4-world-consistency/expansion-plan.json`。G倍率・価格、固定戦、賞金首、休息なし、装備差の共通補正は変更していない。

- 希少種：34地点に追加し56地点・12種。既存8%と報酬規則を共用。固定戦・強敵編成は対象外。初期HPの追撃試行（4倍率×8シード×34地点＝1,088試行）を基に14地点のHPを調整。`calibration.json` に履歴を保存。
- 強敵：地域専用の12種。編成の抽選重み・数は変えず、Lv上端−2、HP+15%、STR/MAG+8%、DEF/RES+5%をマスターに適用。既存技・耐性・手数は維持。図鑑・報酬分類・画像の64px規格も合わせる。固有装備3銘柄が通常（5%）から強敵（10%）になるため、既存の強敵装備2正効果以上の基準を満たすよう、元の効果を残した小さな補助効果1つを追加した。
- 試行はすべて実ゲームの戦闘処理・合法装備・英語正答率100%。固定方針によりAIが行動を選択し、未来の乱数は参照しない。装備は実際に存在し装着可能な基準セットだが、ドロップで獲得するまでの全キャンペーンの再現ではない。

## 記録
- `pilot.json`：初期HPでの通常・希少種入り（通常攻略・追撃優先）、強敵化前後、通常編成（34×3×6＋12×3×6＝828全戦闘）。同★育成済みでは全戦勝利。強敵化した同じ個体入り編成の平均問題数14.54→16.15（+11.1%）。希少種初期HPでは通常方針の撃破率54.4%、追撃優先75.5%。
- `chase.json`：最終HPで34地点×100シード＝3,400追撃試行。撃破率50〜90%、平均70.1%。19地点が目安30〜70%内。25地点が75%以下。追撃・拘束を用いる方針では一部が目安を上回るが、逃走と報酬は維持し、通常方針との差・全戦闘・遠征の比較を別途確認する。追撃試行は希少種の逃走または討伐で停止するため、全戦の勝率として扱わない。
- 強敵の勝率目標について、初期パイロットでは育成済み同★の勝率が100%で差が出なかった。旧装備差補正を変更するのではなく、同★未強化・1★不足・2★不足を別試行し、後続難易度精査の比較資料とする。
- 自然出現の連戦試行は代表地点に対し新旧・適正の攻勢の香を比較。報酬は勝利した戦闘の総取得量と完走時のみのGを分ける（全滅時の実際の保存・持ち帰り処理とは区別）。装備を売る場合の参考価格は別勘定。途中の消費・転職・装備更新を含むキャンペーンの検証はSTEP5で行う。

## 再現方法
リポジトリ直下から実行。比較用には基準ツリーを別worktreeに配置する。各シードで実際の敵編成を選び、希少種と強敵の条件付き検証では対象出現を保証して比較する。

```sh
git worktree add ../step4-expansion-before ec7bd739fa7e07f0f21c35c2ea0bdaf680b3fe69
node game/verification/step4-expansion/verify.mjs mode=chase kind=rare n=100
node game/verification/step4-expansion/verify.mjs mode=final kind=strong n=32 cases=before,strong,oneGap,twoGap
node game/verification/step4-expansion/verify.mjs mode=final kind=strong stage=1 n=16 cases=normal,before,strong
node game/verification/step4-expansion/verify.mjs mode=final kind=rare n=16 cases=normal,rare,hunt
node game/verification/step4-expansion/verify.mjs mode=routes n=3
```

負荷を分割する場合は `shards=8 shard=0` から `shard=7` を実行する。HP調整前の初期パイロットは初期HPを戻したデータでのみ再現可能。最終HPの追撃結果はそのまま再現可能。
