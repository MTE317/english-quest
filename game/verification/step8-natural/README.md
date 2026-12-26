# STEP8 — 自然育成通しプレイ（STEP8-2・4条件★1〜12完了）

検証基準は PR #900 マージ後の `main` (`ade7284be4131471541127644d1b58dfeb40038a`、tree `9d31d543a633b6f30911f5d79f6ecba7f3ec4c41`)。本ディレクトリは検証のみ。ゲームの戦闘・報酬・成長・装備・調合・学習設定を変更していない。`RESULTS.md` は保存時点での結果であり、未完の★を完了扱いしない。

## 通しプレイの条件

- 現行公開データと初期6人、初期1万Gから開始。XP、AP、装備、素材、転移石、ジョブ解放権を外から与えない。実際の出発・戦闘・報酬・踏破・移動・転移石解放・帰還を繰り返す。各★について全員がLv(★×10)以上かつ当該★の地域ボス等を1体以上踏破した時点で次へ進む。**この完了条件は検証方針であってゲームの必須進行制限ではない**。全123地点の自然踏破を意味しない。
- 現行のスキル選択、戦闘、AI、装備おすすめ、強化、分解/売却、初回転職費用、調合、ギルド観測報酬、闘技場解放を呼ぶ。装備変更は街で行う。武器強化+5、防具+2への挑戦を基本とし、所持素材・予算が足りない場合は不可。上級職候補は6人に固定した試行であり、全50職の網羅ではない。
- `standard` 戦闘選択の単一シード（317）、正答率100/90/80%の乱数成功判定、お香あり/なし。実現正答率は標本誤差がある。分岐・ドロップ・獲得装備が変わるので、独立の自然育成過程を比較するものであり、同一装備・敵・行動の厳密A/B戦ではない。
- `baseline` は初期の経路ヒューリスティック、`adaptive` は現在配置される敵のレベル帯に沿う経路ヒューリスティック。どちらも全地図の接続情報を経路計画に使うが、実際の移動合法性と解放はゲーム処理に従う。初期の `baseline` は古い地点の `node.level` を目安にするため、低経験値地点の余分な周回があり、勝率・必要周回の主推定には不適切。**この現象は検証経路の選択差であり、ゲームの進行不能バグと断定しない**。
- `efficient` 回復は実際の自動回復（魔法優先・道具なし）と閾値ベースの道具使用。魔法・道具・MP・HPは遠征内で持ち越す。店では既存道具を購入。標準のお香は調合可能な実レシピで、通常は報酬系、ボス地点は攻勢/報酬/耐性系（最大3枠）。現行の任意の戦略を網羅しない。
- 実際の教材 `00`、QuestionPicker、LearningStore、Scheduler で回答履歴とXP重みを反映。1日180問・各回答間隔30秒の仮想学習時計。教材の切替、日誌・別画面の学習、実際のブラウザ操作時間は含めない。`BATCH_LEARNING=1` は検証中の単独書き込み環境だけに限定し、戦闘単位でフラッシュする加速。通常版と問題選択・単語/日次/初回/習得記録が一致するテストを追加。保存エラーや複数タブの実ブラウザ挙動はSTEP7のテスト対象。
- `row.battles` は遠征戦闘回数、`row.questions` は闘技場を含む回答数、`arena` は別区分。資源 `flow` は実際の街取引と遠征/闘技場の差分。各★で残高・増減・学習回答数の一致を検査。`blockGold/Mana/Stone` は各街で再評価した候補単位の延べ回数（不足個数ではない）。`stop=stage-complete` の行だけを原則完了とみなす。

## 実行・中断・再開

リポジトリルートで実行（Node 24）。`STATE_FILE` は**検証用**でありユーザーのゲームセーブではない。毎遠征後に町の正本、学習記録、乱数位置、進行中の集計を原子的に保存する。完成★の行は標準出力にJSONLとして出る。標準エラーに進捗を出す。ロード時に設定を検証し、上限 `MAX_RUNS` は増やせる。異なるゲームマスター・コードに移行する際は新規開始すること。

```sh
SEED=317 ACCURACY=1 INCENSE=standard ROUTE_POLICY=adaptive BATCH_LEARNING=1 \
STATE_FILE=/tmp/eq-step8-100.state.json MAX_RUNS=110 \
node --import ./game/verification/champion-arena/memoize.mjs \
  game/verification/step8-natural/campaign.mjs >> /tmp/eq-step8-100.jsonl
```

既存の検証用チェックポイントからは、`gzip -dc game/verification/step8-natural/checkpoints/adaptive-1.json.gz > /tmp/eq-step8-100.state.json` のように一時作業場所へ展開して、上と同じ条件を使う。ACCURACY=.9/.8、INCENSE=none は別ファイル。LAST_STAR=1 などで区切れる。完了行がすでにある場合はJSONLを連結し、異常終了・上限で同一★の途中行が複数あるときは最新完了行を採用する。中断した★の部分集計はチェックポイントの `row` にある。過去の基準経路結果は再開機能実装前に走らせたため、再開用の完全なゲーム状態を持たない。

```sh
node --test game/verification/step8-natural/*.test.mjs
node game/verification/current-difficulty/growth.mjs mixed
TRIALS=20 node game/verification/step5-economy/site-audit.mjs
```

最後の2コマンドは全★についての条件付き全勝XP/報酬検査。現行マスターの比較基準に使うが、勝利を仮定したモデルであり、通し実戦の代替ではない。

## STEP8-2：実績の集計と追加診断

`STEP8-2.md` が判断用の追補、`results/step8-2-generated.md` は4条件の実績から機械集計した全★表。`RESULTS.md` はSTEP8-1時点の履歴として残している。以下で再集計できる。

```sh
node game/verification/step8-natural/summarize.mjs
```

- `step8-2-stages.csv`: ★別に勝敗・質問数・素材・G・装備・AP・転職を集計。
- `step8-2-sites.csv` / `step8-2-regions.csv`: 実際の遠征経路から地点別の立入・踏破・最後の地点での全滅/撤退を集計。地点勝率と同一ではない。
- `phase-boundaries.json`: STEP8-2開始以降に観測できた★の終了直後の町の状態。開始前の★1〜4の等級別残高を事後に推測していない。`step8-2-material-boundaries.csv` は等級別の実測残高。
- `ap-budget.json`: 町の保存実績について、現職・全経験済み職の未習得/未強化スキルを最大まで購入するのに要するAP合計。実支出や同時装備を意味しない。
- `step8-2-enchant-budget.csv`: 現行の全再付与・個別再付与・数値再抽選の単価と、仮に同★の6武器に10回ずつ個別再付与する費用。実際の支出ではない。素材のうちGと粉だけの回数上限。
- `step8-2-gap-boundaries.csv`: 実測した各★の終了時装備について、次★へ持ち越した場合の現行武器係数・防具係数（被ダメージそのものではなく補正係数）。
- `step8-2-role-classification.json`: 旧分類との相違。旧分類を用いたログの通常/強敵だけで判断せず、道中戦を合算して比較する。
- `gear-counterfactual.json`: お香なしの★7第8遠征後の保存状態を複製し、残存する★5武器に対し、実際に所持する★6武器の強化・おすすめ適用を試した診断。自然育成の元の状態を変更していない。候補6件の試行であり、全武器・全職を網羅するものではない。

```sh
gzip -dc game/verification/step8-natural/checkpoints/gear-counterfactual-source.json.gz > /tmp/eq-step8-gear.json
node game/verification/step8-natural/gear-counterfactual.mjs /tmp/eq-step8-gear.json 6
node game/verification/step8-natural/ap-budget.mjs game/verification/step8-natural/checkpoints/adaptive-{1,0.9,0.8,none}.json.gz
# 各実行を step8-adaptive-{1,0.9,0.8,none}.state.json と命名する場合
python game/verification/step8-natural/capture-boundaries.py /path/to/campaign-working-directory
```


### 後半における合法な回復・経路方針の分岐

全条件の★1〜10は同じ購入/回復方針。80%の★11は第5遠征後の実際の町セーブを複製して `recovery-policy-variant.patch` の強回復道具購入方針を比較した。元条件の未完★11第84遠征後の保存は `baseline-0.8-interrupted.json.gz`、強回復方針の突破結果は `recovery-variant-star11.jsonl` と `recovery-variant-star11-complete.json.gz`。採用する80%系列は元の★1〜10と強回復方針の★11（第1〜5遠征は同一）、続く★12の実績を連結。90%の★11の第61遠征後に方針を切り替えたが、地域ボスは既に元方針で突破していた。第61遠征直後の保存と、切替後の町準備・闘技場からの集計を区別する。80/90%の★12には `continuation-policy.patch` を用いる。どちらも実際の合法な購入・出発・戦闘・攻略先の選択であり、元ゲームは変更しない。

```sh
# 必ずコピーした検証用保存のみを使用する。
patch -o game/verification/step8-natural/.recovery-variant.mjs \
  game/verification/step8-natural/campaign.mjs < game/verification/step8-natural/recovery-policy-variant.patch
patch -o game/verification/step8-natural/.continuation-variant.mjs \
  game/verification/step8-natural/campaign.mjs < game/verification/step8-natural/continuation-policy.patch
node game/verification/step8-natural/recovery-comparison.mjs \
  game/verification/step8-natural/checkpoints/recovery-variant-source.json.gz \
  game/verification/step8-natural/checkpoints/baseline-0.8-interrupted.json.gz \
  game/verification/step8-natural/results/baseline-0.8-through10.jsonl \
  game/verification/step8-natural/results/recovery-variant-star11.jsonl
```
