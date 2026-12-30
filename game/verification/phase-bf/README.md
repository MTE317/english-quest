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

### 同一育成状態の装備比較

`MODE=gear` は **人工的な単戦用の合法装備** だけを変更する。標準（当★+1）、不足（前★+0、★1は★1+0）、良装備（当★+3）を同じ初期6職、Lv＝★×10−5、AP・習得・強化Lv・装着技能、魔石効果/等級/配置で比較する。既存 `pressure` はLv/AP/装備/魔石が同時に変わるため、この切り分けの代用にはならない。各試験で合法な固定装備の候補はその条件の★・品質だけを現行推薦処理に提供し、必要Lv・重量・装着条件・所有UIDの非重複を検査。専用魔石に対応する武器グループを優先し、同一グループの武器が合法でなければ同じ効果・等級・価値・容量の専用魔石へグループだけを変換する。配置/所有者は不変、脱落・値の変更はエラーとする。武器変更に伴う技能の装備条件変化は記録して、スキルIDの追加や削除は行わない。

`gearComparison` に各装備条件、メンバー別の武器グループ、魔石グループ変更、使用可能/不可になった装着技能を記録する。二条件の差には装備★と品質だけでなく、装備の銘柄・武器種・合法枠の変化による性能差を含む。「品質のみ」の影響を切り出す試験ではない。代表抽出と同じ固定シードの下で実エンジンを用い、各戦闘は満タン開始。自然なドロップ入手率、調合可能性、連戦の踏破率の測定ではない。`roles` は魔石配分だけ、`jobs` は初期6人の1枠職置換を比較するもので、6人全員の専門編成比較ではない。

```sh
MODE=gear DRAWS=1 ROLE_SCOPE=primary ROLE_SITES=1 ACCURACIES=.8 OUT=gear.jsonl KITS=gear-kits.jsonl FIXTURE_OUTPUT=gear-fixture.jsonl \
  node game/verification/phase-bf/native-comparison.mjs 1 2 3
python game/verification/phase-bf/compare-gear.py --input gear.jsonl --out gear-paired-summary.csv
```

同一シード・敵編成・公開改版が一致しない場合は集計を中止する。既存のペア比較と同様に勝率・消耗の差を出力し、使用不可になった技能数等の fixture 数（戦闘反復とは区別）を追記する。少数サンプルは動作確認であり、確率的なバランス結論を意味しない。

新規の生データには `skillUseCounts`（拒否されなかった技能選択）、`verifiedSkillUseCounts`（エンジンの実行マーカーを別途確認）、`slotTelemetry`（各枠の職、行動種類別・技能ID別回数、同上の実行確認回数、被ダメージ/敵由来被ダメージ/与ダメージ）を追加する。着装しただけの技能や不発技能の効果を発動済みとは見なさない。反射・継続ダメージ等はイベントに出所の味方枠が記録されていない場合に与ダメージ枠帰属から除外し、従来の行全体の集計値は変更しない。出所がないため、各枠の合計と全体表示値は一致しない場合がある。回復・支援の総貢献度や特殊効果の発火数は本テレメトリーだけで完全に測れない。

### 6人のジョブ構成比較（合成編成）

`MODE=parties` は標準初期6職の既存 balanced fixture を維持し、6人の実際の職を物理・魔法・防護支援・妨害の4編成へ変える。全条件は同じLv（★×10−5）、AP配布予算（各★×250）、当★+1装備候補、現行の合法重量・装着条件・容量・魔石の容量等級予算、同じ有限の初期消耗品を使用する。役割別の技能習得優先と魔石選択は職に合わせる。職、装備銘柄、技能構成、魔石効果の組合せをまとめて評価するため、職単体の因果効果ではない。戦闘AIは全条件で同じ standard 方策。技能発動件数/行動/被害は既存 raw telemetry を確認する。職固有の有効な戦術をAIが選択しない場合は未評価として扱う。

- 物理: warrior, monk, samurai, hunter, knight, white_mage
- 魔法: black_mage, elementalist, sage, astrologer, knight, white_mage
- 防護支援: knight, paladin, warrior_monk, white_mage, bard, shrine_maiden
- 妨害: thief, ninja, assassin, hexer, witch, apothecary

追加職は合成試験のため選択職だけ解放する（闘技場を攻略したことにはしない）。転職は正式処理を使用し、無料の他職技能は付与しない。自然進行でその★や時点までに実現可能という意味ではない。未解放職の実際の到達時期は別の自然進行/闘技場検証を使う。任意の現行職6IDを `PARTY_JOBS` で指定すると balanced と custom の2条件に限定する。存在しない職、未実装職、6人以外を拒否する。

```sh
MODE=parties DRAWS=1 ROLE_SCOPE=primary ROLE_SITES=1 ACCURACIES=.8 OUT=parties.jsonl KITS=parties-kits.jsonl FIXTURE_OUTPUT=parties-fixture.jsonl \
  node game/verification/phase-bf/native-comparison.mjs 2
MODE=parties PARTY_JOBS=warrior,monk,knight,white_mage,ninja,bard DRAWS=1 OUT=custom.jsonl \
  node game/verification/phase-bf/native-comparison.mjs 2
python game/verification/phase-bf/compare-parties.py --input parties.jsonl --out parties-paired-summary.csv
```

`partyComparison` はLv/AP予算/★/品質・職ID・合成解放職・編成ハッシュを記録し、集計と再開時に不整合を拒否する。全★・全編成の網羅ではなく、勝率の解釈にはAIの行動制約と試行数に注意する。

### 最新版の段階公開後の追試

同★・同品質の合成比較では元の初期装備を候補から外し、現★だけを正式推薦処理に渡す。通常プレイの推薦は前★/初期装備の継続使用を認めているので、ここでの制限は測定条件のみ。★6/12の全編成・全品質条件のfixtureで合法性を確認済み。

具体的な不具合を発見した際、`ONLY_CASES` に比較元の生JSONL（★/mode/正答率/地点/階/seedで照合）を指定し、`FIXTURE_OUTPUT` で旧版の合成編成を固定して修正後に `FIXTURE_INPUT` を使用する。選択漏れを検出し、全体勝率と混同しない。35技能の魔石適用修正では14抽出条件の旧結果を完全再現し、同じ編成/seedで修正後も測定した。
