# STEP8-4 正式反映

本体変更は最新main c88f86daeb41977c6e93117f1846af7e95e02d5f 起点。検証専用の #901 の内容を前提に、同PRをマージせず独立した本体PRとする。

## 実装

- 気付け薬 10%/300G、上気付け薬 30%/1,000G、命の雫 100%/5,000G。同じ1種類10個の携帯上限。商人・道具選択は効果種別で判定。おまかせ回復は魔法優先。道具選択時は現時点の回復魔法・手持ち回復品による対象HP回復の見込みと品物の代替購入費を比較し、95%以上に届く見込み同士では費用を優先。複数の仲間間でMP・道具の最適配分を保証するものではない。道具なしモードは従来どおり。
- MAP6★10の地域ボスのみ HP×.85、STR/MAG×.90、MAP19★12の地域ボスのみ HP×.80、STR/MAG×.90。対象地点＋固定個体IDで限定。中ボス・取り巻き・闘技場・耐性・行動回数・技・報酬は変更しない。
- 精霊招きの香の魔素を全4等級2→1、他レシピ・価格・香3枠は維持。調合後の魔素が選択★に換算して12個未満なら通知。実際の支払いは変更せず、任意続行可能。行先が帯内なら前回行先、その他はLv推定を帯に丸めて初期表示、手動選択可能。
- おまかせ装備：前回行先（有効なら）を初期★とし、Lv推定または★1〜12を任意指定。指定時は直接攻撃・被ダメージの実戦★係数で評価。Lv制限・重量・固定・技能保護・確認/キャンセルを維持。転職時/指定なしは従来の推薦。確認画面に★補正の前後差と不足警告。
- ★5道中、一律MAP難易度、休息、2★差、ゴールド・AP・闘技場は現状維持。旧セーブ移行処理は追加しない。

## 正式コードで再実行した診断

### ボス
固定条件・8シード・100/90/80%・レア+3/エピック+5・現行前/調整後の192戦。対照は同じ配置から変更前の3能力のみを戻したもの。勝利数/8（100%,90%,80%）：

| 地点 | 装備 | 対照 | 本体 |
|---|---|---|---|
| MAP6 ★10 | レア+3 | 2/1/0 | 6/6/2 |
| MAP6 ★10 | エピック+5 | 5/1/3 | 8/5/5 |
| MAP19 ★12 | レア+3 | 4/1/0 | 5/3/0 |
| MAP19 ★12 | エピック+5 | 2/1/0 | 5/5/5 |

いずれもSTEP8-3候補の再現。勝率の母集団推定ではない。中ボスと報酬等は単体テストでも不変。

### 取引と魔素
購入・戦闘・遠征内消費：初期HP171に対し17/51/171、実際のLv120チェックポイント最大HP3992に対し399/1198/3992。最低購入費の試算は初期600/1150/5000G、後期3150/3250/5000G（全回復を仮定した単体品の費用下限、手持ち個数・魔法・行動リスクを考慮しない）。
32の実測町在庫、うち香あり24境界で仮想要求を実行。旧145魔素/551,800G、正式119魔素/576,600G、任意に予備を確保する方策62魔素/273,000G。調合数113→119→62も異なるため、同数生産の厳密な価格比較ではない。77件の任意見送りを含む。実装は見送りを強制しない。

## 再現手順・テスト
- node --test game/tests/step8-final-balance.test.js game/tests/recommended-equipment-dialog.test.js
- node --experimental-vm-modules scripts/check-game-modules.cjs
- cd game && npm test
- ローカルHTTPサーバーから BASE_URL=http://127.0.0.1:8784 CHROMIUM_PATH=/path/to/chromium node game/verification/step8-4/browser.cjs（320/390/1000px、対象★選択・確認・キャンセル・適用・警告を越えて調合）。既存のSave v5 browser CIにも追加。
- 以下の再生用コードは #901 の監査データを必要とする（main未マージ時は検証ディレクトリだけを取得）。#901の本体コードを上書きせず、監査ファイル2ディレクトリのみを配置する。
  - patch -o game/verification/step8-3/replay-candidate.mjs game/verification/difficulty-step5/replay-combat.mjs < game/verification/step8-3/replay-candidate.patch
  - CONFIRM=1 node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-4/boss-replay.mjs
  - node game/verification/step8-4/revive-check.mjs / node game/verification/step8-4/incense-replay.mjs
  - node game/verification/step8-3/recommend.mjs（候補フックを使わず本体で実装済みの対象★を確認）
  - patch -o game/verification/step8-4/campaign.mjs game/verification/step8-natural/campaign.mjs < game/verification/step8-4/campaign.patch
  - SEED=317 ACCURACY=.8 INCENSE=standard RECOVERY=efficient LAST_STAR=2 BATCH_LEARNING=1 ROUTE_POLICY=adaptive STATE_FILE=/tmp/step84.state node --import ./game/verification/champion-arena/memoize.mjs game/verification/step8-4/campaign.mjs （100/90/80%、香なし100%、別の状態ファイルを使用）

STEP8-2の★1～12通し結果は変更前の基準として保持。STEP8-4の再検証は序盤の自然育成と変更対象の比較を重点とし、全★通しの再完走を示すものではない。
