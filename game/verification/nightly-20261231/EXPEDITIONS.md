# 実戦遠征シミュレーター / STEP4

この検証は新規セーブから育成する自然進行ではなく、合法な固定装備・技能・魔石・有限の消耗品を設定した人工比較である。実データを変更するゲーム用コードはない。比較対象は `phase-bf/native-comparison.mjs` と `magic-b7/campaign.mjs` にあった単戦用・実取得の自然進行用の資産を再利用した遠征連戦。出発は `startRun`、戦闘開始は `startNextBattle`、戦闘自体は既存 `runBattle`、精算は `afterBattle` / `returnToTown` に委ねる。戦闘間でHP・MPは満タンに戻さず、実際の回復と有限の道具だけを利用する。全滅は現行の精算・巻戻し。タイムアウトを勝敗・報酬に置き換えない。

## 実行

リポジトリルートから(Node 22以上、追加パッケージ不要)。

```sh
node game/verification/nightly-20261231/expeditions.mjs \
  --stars 1,2,3,4,5,6,7,8,9,10,11,12 --runs 2 --seed 20261231 \
  --accuracy .8 --quality 0 --stones standard --supplies 5,7,3 \
  --out /tmp/eq-expeditions.jsonl
node --test game/tests/nightly-expeditions.test.js
```

- `--site map1_grassland`: 地点を1つに絞る。
- `--runs N`: 地点ごとに独立した試行。スタート値は上記seedから地点・試行番号で導出し、別条件でも同じseed列を使う。ただし行動や戦闘経過の違いは乱数消費にも影響する。
- `--accuracy`: 1問ごとの正答確率（実現正答率は correct / questions）。独自教材・学習データは使用せず、練習補正1とする。
- `--quality 0〜3`: 同★で同一銘柄の合法装備、重さ・条件をチェック。基準の0で推薦された武具を品質だけ変える。空き部位を許す。
- `--stones standard|none`: 基準は役割別の最大2個（★1〜4低級、★5〜8中級＋低級、★9〜12上級＋低級）。装着容量で制約する。制作済みと仮定した人工fixtureであり、自然に制作できるとは主張しない。
- `--supplies 5,7,3`: HP回復、MP回復、蘇生の購入品数。記載の★以下のshopRankのうち回復量が最大の単体アイテムを選ぶ。店の実価格で購入する。標準攻略の例に合わせるための有限個数であり、自然入手できる金額の検証ではない。
- `--items '{"potion":4,"ether":2}'`: 正確な道具ID・個数を指定する。
- `--jobs warrior,knight,thief,white_mage,bard,black_mage`: 6職を指定。別職は人工解放して正規の転職APIを使う。自然攻略で解放される時期は別の検証対象。
- `--bounty skip|challenge`: 任意戦闘。既定はスキップ。固定ボスや中ボスを削除しない。
- `--profile beginner|standard|advanced|completionist`: 既存の実行可能な方策。最適プレイヤーではない。
- `--recovery native|threshold|none`: おまかせ回復でMP・道具を使う（60操作上限）/ 既存の閾値方策 / 戦闘間回復なし。戦闘中は同じAIの道具・回復判断を使う。
- `--max-questions 400`: 1戦あたりの停止監視。未終了は独立したtimeout。工程の強制成功やレベル補正なし。
- `--resume`: 同じHEAD、エンジン関連の木、スクリプトsha256、設定のJSONLだけ続行可能。試行番号・地点の重複を拒否する。試行数を増やしたり、測定★・地点を追加したりできる。各試行終了時に追記する。

## 固定条件と限界

- 各★の中央Lv(10×★−5)、AP250×★から優先順位つき正規習得・強化API。初期6職が既定。すべて発見済みと仮定した人工進行と、比較用資金で購入する有限の消耗品。装備は現行固定装備、一式が自然に揃うという仮定は置かない。
- 台帳は地点・seed・方策・全6人の装備ID/品質/技能/魔石・購買費・遠征費・各戦闘分類・勝敗・巡数・質問数・HP/MP・直接被害/与ダメージ・道具・帰還精算・経験値/AP・レベル・未終了を含む。到達時のHP/MPは帰還回復前、持ち帰り資源は精算済みのときだけ記録する。
- `--resume` の利用は途中記録保存用。基準コミットやコードを変えて継続してはいけない。過去結果は新コミットの実測値に混ぜない。
- 単戦勝率の基準値と遠征踏破率を同一視しない。1〜2seedの探索的値では確率の目標達成を断定できない。経済や育成の自然到達性、ブラウザー実機はこの遠征比較の範囲外。
- GitHub Actionsの Night Expedition Simulation は★別ジョブの結果をJSONL artifact化する。各行に実際の実行コミットと設定が含まれる。

## 集計

```sh
node game/verification/nightly-20261231/summarize-expeditions.mjs \
  game/verification/nightly-20261231/expedition-results/standard-star-*.jsonl.gz > /tmp/eq-route-summary.json
node --test game/tests/nightly-expedition-summary.test.js
```

集計はコミット・ランナー・設定が異なる列を別グループに分ける。★別・地点別の踏破率、Wilson 95%区間、実到達した分類別勝率、中央値/P90、消費と異常値の集計を出力する（小標本・異質な地点を合算した参考区間。連戦内の戦闘は独立ではない）。計測値は [EXPEDITION-RESULTS.md](EXPEDITION-RESULTS.md)。
