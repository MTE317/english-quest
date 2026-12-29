# 戦闘計算監査 B〜F：同一条件比較計測

このディレクトリは検証用であり、実ゲームの数値・AI・マスターには変更を加えない。旧エンチャント／旧強化の装備は使用しない。対象となる baseline は `0dd5835dd67ca409977f7208fdbe636a65068643`（#989 統合時点）。本検証での変更後の SHA は最終報告に記載する。

## 定量検証の条件

- `loadLiveData({fixedEquipmentPublicRelease:true})` で公開版の実データを読込。`makeEncounter` / `makeWorldBountyOffer` による実編成抽選、遠征出発時の現行敵戦術・ボス適用範囲、`createBattle`、`actionOptions`、`nextTurn`、`prepareQuizAction`、`setPending`、`resolvePending` を使用。独自のダメージ式による勝敗判定ではない。
- 初期6職のパーティー。標準は同★、Lv＝★×10−5、指定AP＝★×250、固定装備品質+1。APは現行の習得・強化・容量条件に従って使用、装備は現行の推薦処理で組み、装着制約、必要Lv、重量、UIDの非重複を検査する。魔石は武器グループ・解禁★・容量・排他の正式条件を検査する。同★装備の全種類が候補として手に入る**人工的な比較用装備**であり、自然取得の到達状態ではない。初期有限道具を持つが追加の無料補給品は与えない。単戦ごとに新規複製し満タンから開始。
- 魔石は武器・通常攻撃、挑発・障壁、状態異常・付与率、回復・MP、強化・回復、魔法・MPという6人分の固定配分。★1〜4は下級2個、★5〜8は中級1・下級1、★9〜12は上級1・下級1。配分は JSONL の fixture に保存する。現行の作成素材・入手可能性の調査ではない。
- `MODE=matched DRAWS=2`：公開全地点を巡回し、非固定の階から各試行1編成、固定階全て、全賞金首の独立抽選。正答確率100/90/80%。固定ボス階、通常戦、賞金首と取り巻きを対象にする。強敵・中ボスの区別は現行の最高敵分類に従う。通常階には強敵混在の場合もある。全個体・全編成の網羅測定ではない。
- `MODE=roles`：同じ基準6人、同じ装備・Lv・AP・技能のまま魔石配分のみ6種類に変える。物理、魔法、防護、回復、状態異常、魔石なし。専門職編成・育成戦術の網羅評価ではなく、魔石配分だけを切り分ける比較。`ROLE_SCOPE=primary ROLE_SITES=1 DRAWS=1` で通常・ボス・賞金首の各★最初の候補地点を試行。各種魔石が発火可能な技能を実際に使ったかは actionCounts を確認し、装着だけを発動確認とみなさない。
- `MODE=pressure`：入口近くのLv＝★×10−9、指定AP＝★×40、前★（★1は★1）+0装備、下級魔石。勝率100%の天井効果を補う条件。役割試験と同様に代表地点を抽出する。
- いずれも固定初期シードを同じにし、回答用乱数列を戦闘用乱数列と分離。同じseed内で分岐後に乱数消費が異なり得る。既存の standard 方策は実行可能な選択肢を使うが、実プレイヤーの最適戦術を保証しない。300問で打ち切り、timeoutは勝利に数えない。拒否された行動は `blocked` に明記し、質問数に含める。
- `incoming` は collectBattleHits の味方側ダメージ表示イベント合計。オーバーキル分を含み得る。`incomingEnemy` は敵由来タグ付き表示イベントのみ（タグなし持続等を除く）。`hpSpent` は各処理境界での実HP減少を加算し、同じ処理内の回復との相殺があり得る。`mpSpent` は各処理境界のMP減少（総支払・返還を区分した会計ではない）。回復前の被弾を取りこぼさない前者と実損失の後者は別指標。結果は勝敗を選別せず集計、勝率は Wilson 95%区間を併記するが地点抽選・同一PTの反復で独立性は限定的である。試行数が少ない区分には解釈の留保が必要。

## 実行

保存済み fixture・生データは gzip 形式。実行用 fixture は `gzip -dc results/primary-frozen-fixtures.jsonl.gz > frozen.jsonl` のように解凍する。`FIXTURES_ONLY=1` は戦闘を行わず fixture 保存だけ行う。`REPRESENTATIVE=1 ROLE_SCOPE=primary ROLE_SITES=1` は matched の主条件を代表地点に限定する。代表条件は全地点試験の部分集合なので合算しない。

```sh
# 例: 4★ずつ分割して実行
MODE=matched DRAWS=2 OUT=before-1-4.jsonl FIXTURE_OUTPUT=before-fixture-1-4.jsonl KITS=before-kit-1-4.jsonl \
  node game/verification/phase-bf/native-comparison.mjs 1 2 3 4
# 修正後は同じ保存fixture（装備、技能、Lv、AP、魔石、道具）を読み込み、現行最大HP/MPに設定
MODE=matched DRAWS=2 OUT=after-1-4.jsonl FIXTURE_INPUT=before-fixture-1-4.jsonl KITS=after-kit-1-4.jsonl \
  node game/verification/phase-bf/native-comparison.mjs 1 2 3 4
# 代表役割・低育成の追加試験（少数試行）
MODE=roles ROLE_SCOPE=primary ROLE_SITES=1 DRAWS=1 ACCURACIES=.8 OUT=roles.jsonl FIXTURE_OUTPUT=role-fixture.jsonl \
  node game/verification/phase-bf/native-comparison.mjs $(seq 1 12)
MODE=pressure ROLE_SCOPE=primary ROLE_SITES=1 DRAWS=2 OUT=pressure.jsonl FIXTURE_OUTPUT=pressure-fixture.jsonl \
  node game/verification/phase-bf/native-comparison.mjs $(seq 1 12)
# 既に完成した行を再測定しない場合は同一条件で RESUME=1 を使用。
# FIXTURE_ALLOW_MISSING=1 は中断したbaseline用。変更後は未保存fixtureを生成せずエラーとする。
python game/verification/phase-bf/summarize.py --before before-1-4.jsonl before-5-8.jsonl before-9-12.jsonl \
  --after after-1-4.jsonl after-5-8.jsonl after-9-12.jsonl --out summary
node game/verification/phase-bf/stat-contributions.mjs before-fixture-1-4.jsonl before-fixture-5-8.jsonl before-fixture-9-12.jsonl >stats-before.jsonl
```

`summarize.py` のペア集計は戦闘分類・★・魔石モード・正答確率・地点・階・seedをキーとし、ケースの重複・欠落・敵編成の不一致をエラーにする。負担の差はペア内差の平均、勝率の変化は負け→勝ち／勝ち→負けを分ける。役割・低育成のテーブルでは試行の種類やサンプルの違いを混ぜない。`stat-contributions.mjs` は同じ実装で全装備／装備なし／パッシブなし／両方なしを計算する仮想分離であり、違法装備で戦闘を行わない。

## 注意・未検証

連戦、最適戦術、全職×全技能×全魔石の全組合せ、プレイヤーの実セーブの変更は本試験に含まない。自然進行由来の勝率と混同しないこと。敵固有IDを含む生データは開発者向け、ユーザー向け報告は分類別集計に限定する。
