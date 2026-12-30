# 敵再設計　正式実装の進捗

基礎能力／編成の本番基準は #1031。経験値・AP・装備・ドロップ率・敵基礎能力・命中回避の値はここでは変更しない。闘技場、出発済み遠征は従来の設定を保持する。

## 第2弾：通常／強敵、共通処理と表示

- 456通常＋27強敵＝483種、574出現★枠、1,312技を設計CSVから生成。2種類の反射構え、9溜め技も含む。技の付与率を旧調整で二重変換しない。
- 共通48種類の定義、通常側325パッシブ割当枠を生成。共通43種は反応処理、F04/G01〜04は特殊処理に分離。通常側のG04割当はなし。単体試験と実戦発動試験を分けて記録（全組合せ試験ではない）。
- 新規出発時 `enemyBehaviorRevision=1` を固定。通常戦の編成変更は #1031 と同一。ボス配置・神獣／異形の公開切替は次PRで行う。
- 特殊機構の共通基盤と通常側への適用（分裂・反射・吸収・復活・構え）。死亡、派生、報酬元、盗み、反射の1行動制限を分離。ボス33配置分の共通処理はこのPRでは未公開。
- UIは観測した能力・特殊状態だけを公開、既存絵を使用する暫定画像対応。新画像31枚は未制作。320/390/1280pxで検証し、派生個体の表示フィクスチャと実発動を区別。
- 573ではなく574出現★枠の基礎技キャスト＋味方入力、全1,312技の合法条件を作った実戦発動試験（ゲームバランスの試算ではない）。

## 再現

```sh
node game/verification/build-enemy-profiles.mjs --check
node game/verification/build-enemy-ordinary.mjs --check
python3 game/verification/build-enemy-redesign-passives.py --check
node --test game/tests/enemy-profile-v1.test.js game/tests/enemy-ordinary*.test.js game/tests/enemy-redesign-passives*.test.js game/tests/enemy-redesign-special.test.js game/tests/enemy-redesign-engine-boundaries.test.js game/tests/enemy-redesign-ui.test.js
```

## 工程別

| STEP | 状態 |
|---|---|
| 1/3 | #1031 本番統合済み、回帰確認 |
| 2 | 通常/強敵の全技を実装・機能試験、パッシブの共通機構を実装。全条件の発火の網羅は未達 |
| 4/5 | 個別/配置別データと条件処理は後続PR。現時点の公開切替なし |
| 6 | 共通処理を接続、通常側のみ公開対象。ボス33配置の実戦・回帰は後続 |
| 7 | 状態・観測・派生表示、暫定画像のUI整備。個別機構の発火は後続 |
| 8 | 全体CI・後続の統合後テスト待ち。大規模勝率比較は対象外 |

各PRのCIと後続作業はこの台帳を更新する。未接続の個別技・条件は同一名の既存技を流用しただけで完了としない。
