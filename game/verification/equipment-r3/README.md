# R3：個別装備と再抽選の世代互換

基準main `3f8fe4dbdff60a4f5f8752dcc43e85c439e18424`（#293反映）。[個別装備の移行設計](../../../docs/design/individual-equipment-20261206/MIGRATION.md)の共通基盤。**現行の公開持ち方・付与は世代0のまま**。#289の全マスター、DEX、入手経路・レシピ、エンチャント性能は未反映。

- [equipment_rules.json](../../../data/equipment_rules.json) の世代1候補は設計CSVの110件（片手化104件／両手化6件）。旧武器種の再分類はしない。盾・二刀流・ドロップで持ち方の共通参照口を使う。世代1を実際に使うのは最終統合の検証後。
- 世代の反映は町のみ。副装備が両立しなくなったら副装備だけ同じUIDのまま所持品へ戻す。旧進行中遠征は開始世代のまま維持し、HP／MP、進行、出題、行動順は再計算しない。解除した技能はなく、能力表示時に既存の上限だけを適用する。通常帰還・全滅後の町で移行を再実行できる（2回目は変化なし）。
- 未知IDの現物は `equipmentQuarantine` に装備データ・元の枠を残し、同UIDを再発行しない。旧初期装備の補填はその枠を埋めない。重複UIDを見つけた場合は移行前に中止。セーブ更新前に元の保存を別キーに確保し、容量不足等で保管できなければ元の保存を上書きしない。
- 旧固定候補 `fixedEffects` と新しい固定相性／固有候補を分離するアダプターを追加。新書式の固有候補への固定ID混入を拒否し、共通候補も固定・抽選済みの固有IDを除外する。旧書式の付与挙動は変更しない。新効果の処理登録はR6以降で行う。
- 第0世代の再抽選表を[#289の採取値](../../../docs/design/individual-equipment-20261206/results/source.json)から [equipment_affix_legacy.json](../../../data/equipment_affix_legacy.json) に固定。出典不明の旧効果は現在値を保持してその数値再抽選だけを無効化。全再付与で新世代に切り替える経路は世代別 fixture で検証。値や強化・由来はロードで上書きしない。

## 検証

- 自動テスト1,176/1,176、ブラウザーモジュール111件リンク。Node の世代別fixture：110件のID表、片手／両手と盾・二刀流、旧UID、同ID別個体、旧途中戦闘、通常帰還・全滅、再読込、実保存の原本、容量拒否、未知ID隔離、旧数値再抽選、新規再付与の世代、固定効果の排他を検証。
- [Chromium 320px/390px](browser-results.jsonl) で実画面の町を開いた。正式データの世代0では盾を残し、検証用にデータ応答だけ世代1へ変えると盾を外して同じUIDを所持品へ。武器、強化、学習キー、原本の記録、2回目の再読込を確認。Safari実機・本番は対象外。

```sh
(cd game && npm test)
node --experimental-vm-modules --no-warnings scripts/check-game-modules.cjs
PORT=8784 node scripts/serve.cjs
# 別シェル。playwright-core と Chromium、または @sparticuz/chromium を用意。
CHROMIUM_PATH=/path/to/chromium node game/verification/equipment-r3/browser-smoke.cjs
```

R6〜7で発動効果と製作／入手マスターを接続する際は、付与候補に実装されていないIDを許可しない。公開世代切替の前に旧遠征でも新付与世代が途中で混じらないこと、古いクライアントが保存を上書きできないこと、保存容量を実データで検証する。
