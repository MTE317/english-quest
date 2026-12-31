# STEP5 条件付き連続踏破の報酬・装備収集・資源収支

これは検証専用（ゲーム本体の変更なし）。`magic-b7/settle.mjs` の実精算フローと `magic-b7/economy.mjs` の実魔石制作API利用を、同じ町状態からの連続踏破に拡張する。公開データを使い、EXP/AP・宝珠・魔石素材・装備・ゴールドを `startRun → startNextBattle → afterBattle → flushPendingLoot → returnToTown` で精算する。戦闘だけを勝利に固定するので、**条件付き踏破精算であり、自然攻略、勝率、実際の消耗品使用を測ったものではない**。

各地点・seed・効果条件ごとに独立した6人・初期配布装備、対象★中央値相当 `10×★−5` の人工開始Lv、初期配布Gと素材ゼロから開始。到達済み地点／レシピ進行のみ人工設定し、以降は同じ町と実取得の資源を継続。初回報酬は一度だけ。賞金首をスキップ／挑戦する条件を選べる。戦利品探索は各素材4個保護を含む実ルールで毎出発に判定し、払えない時は使わない。他の追加効果、図鑑報酬、売却、戦闘消耗品は使わない。魔石制作・装備更新・AP消費は各観測点のコピーで独立に測定する（素材・装備・APを二重消費せず、実戦で育成したとは扱わない）。

## 実行

Node.js 22、追加パッケージ不要。リポジトリのルートで実行（本番データ・実装の未コミット変更がある場合は停止）。

```sh
# 1地点・5/10/20周、2効果条件、2系列
SITE=map1_grassland TRIALS=2 SEED=625802 node game/verification/economy-repeat/run.mjs 1 > /tmp/site.jsonl
# ★1〜12、全公開地点。途中成果を★ごとに保存する。各地点seedを共通に保つ。
mkdir -p /tmp/eco
for star in $(seq 1 12); do
  TRIALS=1 MODES=none,loot-search CHECKPOINTS=5,10,20 SEED=625802 \
    node game/verification/economy-repeat/run.mjs "$star" > "/tmp/eco/star-$star.jsonl"
done
node game/verification/economy-repeat/summarize.mjs /tmp/eco/star-*.jsonl > /tmp/eco/summary.csv
node --test game/tests/economy-repeat.test.js
```

`SEED` は全サイト共通のルート種から、サイト・系列・周回番号を組み合わせる。別条件で乱数のイベント消費順も変化し得るため同一イベントの抽選値や同一敵編成を約束するわけではない。`TRIALS`（地点ごとの系列数）、`CHECKPOINTS`、`MODES=none,loot-search`、`BOUNTY=skip|challenge`、`SITE`、引数の★1〜12を指定可能。`SNAPSHOT_ANALYSIS=0` なら装備充足・魔石制作・スキル習得のコピー評価を省略。JSONL は行ごとに基準SHA、seed、実行条件、周回、取得・消費・残量・装備分布を含む。異なるSHAの結果は混ぜず要約する。同じサイト・seed・条件・周回の重複は拒否される。

## 指標

- 装備充足率：6人×7必須枠（武器・頭・胴・腕・マント・装飾品2）に、本人の初期武器種を維持しつつ在庫から★／品質優先で合法に装着できた対象★以上の枠割合。重量・両手・アクセサリー系列重複・所有UIDを実処理で保証。初期装備込みと新規取得のみを分離。盾（片手武器だけ）は別集計。上位★装備も対象に含む。性能最適化ではない。
- 魔石制作可能数：解放済レシピ・所持素材・G・原石変換を実見積で確認し、カタログ順に1個ずつ取引した任意の実行可能な組み合わせ。全レシピの個別作成可能数の総和ではない。実素材の種類が足りない場合もゼロとなる。選択順の影響あり。
- スキル：得たAPをコピー上で安価な習得優先で使った実APIの結果。装着上限を考慮したスキル数／強化回数とAPを記録、攻略中の使用率ではない。
- 資金：実精算の純G（初期配布を除く）、全所持装備の売値参考（全売却と装着の同時達成不可）、HP回復薬5・MP回復薬7・蘇生薬3を各★の推奨店売り段階で全補給する参考費用。購入消費はせず収益を減算しない。
- 各★の結果は同じ地点に毎回踏破できた場合の比較であり、全★を通した資産累積、進行不能、適正レベルを意味しない。未測定の条件・少数seedの統計誤差は必ず区別する。

## 星帯内の資源分散・比較の再現

同じ★の複数地点を巡る条件（初回報酬は地点ごとに一度）。賞金首を挑戦する条件も分ける。

```sh
for star in $(seq 1 12); do
  for bounty in skip challenge; do
    ROUTE=rotate TRIALS=2 BOUNTY="$bounty" SEED=625802 \
      node game/verification/economy-repeat/run.mjs "$star" > "/tmp/eco/rotation-$star-$bounty.jsonl"
  done
done
```

`ROUTE=single` が既定・地点単独、`ROUTE=rotate` は当該★の全地点を登録順に周回する。rotateを自然に到達できたとみなさず、全地点開放済みの条件付き踏破精算として扱う。資産は同じ★の一系列内でのみ継続する。

```sh
# 現行 vs #1087直前、および探索なし vs 有り（全ペアを厳密照合）
node game/verification/economy-repeat/compare.mjs game/verification/economy-repeat/results/before.jsonl.gz game/verification/economy-repeat/results/current.jsonl.gz
node game/verification/economy-repeat/compare.mjs game/verification/economy-repeat/results/current.jsonl.gz game/verification/economy-repeat/results/current.jsonl.gz none loot-search
```

`compare.mjs` は同一地点・★・周回・乱数・賞金首方策のペアが完全一致することを求める。異なる対象条件を暗黙に加算しない。

再現用の `BASELINE_SHA`（省略時はcheckout SHA）は本体・マスター・共有検証依存のtreeがcheckoutと一致する別コミットを指定できる。測定記録へ実checkout、engineTrees、runnerSHAを追加済み。旧データの検証専用ローカルSHAは `results/manifest.json` の対応を確認し、魔石素材不足の見積再実行にだけ明示aliasを使用する（本体tree一致を必須とする）。

```sh
# 例：現行データの20周時点、魔石制作の不足種別。同じsource engineでのみ実行。
SOURCE_SHAS=a8309361e37299a4c74291ee0f1c88b30c677f30,908c5461eecc369492c0af4c0d35e8ff0e926d43 \
 SOURCE_SHA_ALIASES='{"908c5461eecc369492c0af4c0d35e8ff0e926d43":"4a7c1e203dc9669c1fed29a46f84ba1d7f4e4f4a"}' \
 node game/verification/economy-repeat/material-gaps.mjs game/verification/economy-repeat/results/current.jsonl.gz
```

既存 `results/` の結果は時点固定の証跡。別コミットにおける同じseedのサンプル数・測定条件・本体treeが一致しない限り、旧データを最新mainの結果として扱わない。現行結果の詳細は [RESULTS.md](RESULTS.md) を参照。
