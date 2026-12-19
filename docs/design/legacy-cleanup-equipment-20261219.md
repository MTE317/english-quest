# 旧実装整理 第9弾：装備・制作・エンチャント

現行v5への切替（旧ゲーム進行は初期化、学習履歴は引き継ぎ）、★1〜7の公開装備、ドロップ方式、付与世代2を前提とする。dotの進行中のバランス検証とは独立して、廃止済みの取得・返還に関する読み込みと保存処理のみを整理する。

| 対象 | 公開版の対応 |
| --- | --- |
| kokuin_slots.csv | 旧刻印枠費用の返還専用。公開起動・manifestから除外 |
| recipe_unlocks.json | 旧装備制作の解放条件専用。公開起動・登録から除外 |
| runeEffects / runeRetirement / 各人の runes・runeSlots・runeMods | 旧記録のみ除去。新規の返還は行わない |
| equipment_shop / equipmentTransition | 旧店の投資補償・初期装備補填・精算済みマーカーを廃止。現在の所持品・装備はそのまま |
| introRecipeGeneration / catalog.recipeProgress / pendingRecipeUnlocks | 保存・復元時に旧制作の解放・通知記録を除去 |
| 旧制作品の効果の自動補正 | 公開版では既存個体の付与値を旧制作定義で書き換えない |
| 分解時に常に0の付与粉加算 | 実行処理から除去。粉は以前から分解では得られない。旧比較の関数・見積の0値は維持 |

現行公開プロファイルでは `currentEquipmentOnly` を立てる。旧制作・刻印の明示比較は `loadGameData({legacyEquipmentFixtures:true})` / `loadLiveData({legacyEquipmentFixtures:true})` で従来の返還・解放を検証できる。非公開試遊や前世代の装備設定も従来どおり。旧原本は保持し、全地域を必要とする旧解放ファイルは `LEGACY_OPTIONAL_EQUIPMENT_FILES`、刻印表は `LEGACY_COMPARISON_FILES` に分類。既存の部分地図用 `GAME_FILES` 入力契約を維持。

## 削除対象外・維持

- 旧名の制作レシピや装備定義（recipes.csv、weapon_crafting.json、map1_crafting.json、material_craft_recipes_v2.json など）は現行ドロップ装備の候補・基礎性能・固定効果の生成に使う。単に制作が廃止されたという理由で削除しない。
- equipment_affix_legacy.json は旧個体の再抽選値幅の復元に使う。enchant_overrides.csv・enchant_sources.csv は旧世代の抽選に接続。現在の効果値、品質、固定効果、UID、装備条件、強化石・制作投入履歴の素材返却、既存個体と出発済み遠征の世代固定を維持する。
- 旧強化石・欠片の換算は所持済み素材の保全に関係するため保持。旧品の削除・強制再抽選や、現行装備を再発行する変更はしない。
- 現行の調合、エンチャントの全再付与・数値再抽選・移植・品質固定・昇格、分解、強化性能・費用は変更しない。
- `game/verification/starter-equipment/browser-smoke.cjs` 等の過去のブラウザ検証は当時の保存・配布契約を対象とする履歴であり、当時のコミットで利用する。

## 確認内容

旧刻印・旧制作解放の表が404でも現行ゲームをロードできること、旧比較指定と現行版の装備・付与・調合・世界のマスターと初期装備が一致することを確認する。全214階層、2 seed（428件）の戦利品・強化見積・分解還元の一致、実際の再付与と分解での支払・結果の一致を確認する。現行v5の旧記録消去、町・遠征中の保存再開・帰還、既存制作品のUID・能力・払い戻し履歴、学習ストレージを検査。旧刻印費用と旧装備店の補償は旧比較指定で従来の一度限りの返還を検証する。

現行の数値・戦闘計算は変更しない。実利用者のセーブ・学習履歴への直接操作、旧原本の物理削除、全過去シミュレーションの再実行、実ブラウザでの試遊は今回の対象外。
