# 第5工程・現行エンジンのAP自然進行

**入力基準は main `2d64aa43542003c97151d2138eb6cfde5eb9b877`。** 公開本体・設定・マスターに変更なし。戦闘は既存の自然進行ハーネスの `finalAffinityMain` 方策。候補の敵性能変更・経験値上書きを使わず、mainで有効な4設定をハーネスに明示する。通常の戦闘／勝利報酬／習得・強化・保存処理を使用する。手動プレイ、全ルート、完全回避、水増ししたAPや架空の勝率ではない。

- 既定6人・新規メモリーセーブから、草原→井戸→グロンデル→森林の王門→海底宮殿→雷鳴→天空→零号封印区。通常の道具補給と役割別AP支出を認め、進行済み地点のみ再出撃。賞金首は辞退する。攻略方策は、プレイヤー全体の平均ではない。
- 65/80/95%は独立した正解判定の目標確率で、実現率は個票で確認できる。比較できる条件では同じ試行番号を揃えたが、経路／戦闘内分岐後に乱数や敵が完全に一致するわけではない。英語の出題・復習の実測ではなく、実際に戦闘エンジンへ渡した解答回数。日誌は80%で「2遠征開始を1モデル日、1日1時間、券は石」。APを直接付与せず、装備強化・生存・進行を経由する差だけ生じる。
- 戦闘数は試行回数（敗北含む）。累計獲得APは勝利後の実処理 `afterBattle().growth[i].ap` をキャラごとに加算し、開始APを含めない。現APは習得・強化・共通パッシブ投資後の残高。AP支給を受けないキャラを含む6人平均を系列ごとに計算。全滅時点の獲得APは0で、勝利処理後のAP残高差と当該支給値が一致することを点検する。
- 到達は当該★の最初の戦闘を開始した時点。到達時AP・問題数は当該戦闘「前」、累積チェックポイントは戦闘「直後」。p50は最近順位法。未到達・全ボス撃破・上限打ち切り後を0AP扱いせず、空欄、到達系列／全系列数で表示する。完走後に仮想戦闘を繰り返して500戦へ埋めない。
- 格下対照は同一プレイ方策80%を利用し、行き先だけ草原へ固定して100戦まで実際に繰り返す。AP/100問は解答回数基準、移動・補給・演出秒数を含まず。星別のAP/遠征は該当★を含む遠征のみを分母とした「寄与」であり、同じ遠征の複数★を足し合わせて遠征数とはしない。他★で戦った時の比較は編成・装備・解放・生存・進行の条件が揃わない観察比較。
- `goal_boss` と `scope=boss` は同地点の指定ボス存在判定。 `scope=other` はその他（中ボスを含みうる）であり、個別敵報酬のカテゴリ分けとは別。 `all` に限りその★の全敗北を含む。賞金首AP・戦闘時間比較には別測定が必要。

## AP収入の変更候補（感度のみ）

`ap-income-options.csv` は同じ観測ログ上に、(a)現行、(b)すでに基準ボスを撃破した最高★より2段階以上低い戦闘でAPを半減（切り上げ）、(c)★5以上で実支給の15%を追加（四捨五入）、を適用した計算。APが変わることによる習得・装備・勝率・ルート分岐は再現していない。最高★の基準ボスを先に倒したことを使う仮のトリガーであり、セーブ履歴への実装は確定していない。

草原の対照4系列は計400勝・1,985問・136遠征。**11.53 AP/勝でも、232.24 AP/100問**。★2の自然攻略より問題数当たりのAPは高くなり得る。格下対策を検討する際は、★別AP/戦だけでなく負担の小ささも見る。ただし草原固定系列は他★を撃破しないため、追加表の(b)の適用対象にならない。進行済みプレイヤーに仮に同じ草原結果を適用するなら、232.24の約半分（切り上げ分を別途含む）に近づくが、これは実測ではない。物資回収や図鑑埋めを不当に妨げないかも確認が必要。★5以上の一律増額は、終盤余剰をさらに増やすおそれがある。

## 再実行

レビュー用の別worktreeで実行。パッチは既存の検証実行器にAPの記録を足すだけで、ゲーム本体には適用しない。フル生データJSONが不要なら配布のCSVを参照。

```sh
git apply game/verification/ap-progression/campaign-trace.patch
LIVE="--live-late-boss-scope --live-orion-scope --live-thundercrest-scope --live-forest-gate"
node game/verification/difficulty-design/campaign-play.mjs --trace-ap --progress \
  --battles=500 --samples=1 --seed-start=1 --case=finalAffinityMain,finalAffinityMain95,finalAffinityMainDiary1 \
  $LIVE > /tmp/eq-ap-campaign-1.json
node game/verification/difficulty-design/campaign-play.mjs --trace-ap --progress \
  --battles=500 --samples=1 --seed-start=9 --case=finalAffinityMain65,finalAffinityMain,finalAffinityMain95 \
  $LIVE > /tmp/eq-ap-campaign-9.json
node game/verification/ap-progression/merge-ap-runs.mjs /tmp/eq-ap-campaign-1.json /tmp/eq-ap-campaign-9.json \
  > /tmp/eq-ap-campaign.json
node game/verification/difficulty-design/campaign-play.mjs --trace-ap --farm-grass --progress \
  --battles=100 --samples=4 --case=finalAffinityMain $LIVE > /tmp/eq-ap-grass.json
node game/verification/ap-progression/campaign-ap-report.mjs /tmp/eq-ap-campaign.json /tmp/eq-ap-report /tmp/eq-ap-grass.json
```

`ap-trace.csv` = キャラ別支給・累計・残、到達時点と全体集計の再計算用。 `ap-endpoints.csv` = 中止理由。 `ap-arrivals.csv` = 当該★初到達と基準ボス。 `ap-checkpoints.csv` = 10〜500戦。 `ap-reward-rates.csv` = ★別戦闘・勝利・問題・遠征当たりの実効AP。 `ap-income-options.csv` = 同じ実測結果に対する変更候補の事後計算。
