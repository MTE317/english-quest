# English Quest 現行仕様索引

2026-12-29の装備・魔石の現行仕様：[固定装備・魔石の公開仕様](fixed-equipment-magic-stone-release.md)。旧装備強化、旧刻印、旧エンチャントは履歴。

現行仕様の要約と今回の整理範囲は [現行リリース仕様](current-release.md)（V4の装備厳選・冒険追加効果への切替、STEP9とSTEP1〜7の公開処理整理・総合確認を含む）を参照。現在の取得方式は[戦闘報酬](drop-rewards.md)、神殿の無料転職・町の費用は[町と職](town-facilities-11.md)を正本とする。[旧セーブ処理の棚卸し](current-rules-save-audit.md)と[2026-12-08の記録](../verification/current-spec-audit-20261208.md)は時点付きの履歴。

## 現行仕様

| 知りたいこと | 主となる文書 |
| --- | --- |
| 闘技場・初回勝利によるジョブ解放 | [闘技場とジョブ解放](job-arena.md) · [全5階級の難易度](job-arena.md#全5階級の難易度) |
| 闘技場・各★の任意高難度戦 | [覇者への挑戦（ネタバレなし）](champion-arena.md) |
| 1遠征1地点、踏破後の発見と地域解放、戦利品、帰還 | [地域名と遠征画面](dungeon-flow-ui.md) · [旧地図整理](../design/legacy-cleanup-world-20261219.md) |
| 全20地域の戦闘BGM・音量・ループ・再生位置 | [BGMの仕様と検証](../../game/audio/README.md) ・ [戦闘BGMの選択](dungeon-flow-ui.md#戦闘bgm) |
| 全滅の損失・町の完全回復・宿屋廃止 | [全滅と町の回復](town-recovery.md) |
| 素材経済A・実際の産地・宝珠消費 | [現行仕様](material-economy-a.md) |
| 冒険追加効果・素材の直接消費・共通3枠 | [V4現行リリース](current-release.md#装備厳選と冒険追加効果素材経済a) · [STEP5d検証](../adventure-effects-v4-step5d.md) |
| 戦闘報酬・地点別ドロップと付与傾向・賞金首の固有装備・魔素・V4装備探索 | [ドロップ仕様](drop-rewards.md) · [ダンジョン情報・戦利品図鑑](guild-habitat-information.md) |
| 装備のドロップ時付与・43系統・レアリティ別数値・強化・分解（再付与なし） | [V4現行リリース](current-release.md#装備厳選と冒険追加効果素材経済a) |
| 廃止済みエッセンス（履歴） | [素材とエッセンス（旧仕様）](../essence-materials.md) |
| 分解、強化石の還元と魔晶石の追加抽選 | [装備分解](stone-fragments.md) |
| 精神力と回復・回復装備 | [MNDと回復](mnd-healing.md) |
| ★1〜12の敵能力・装備差・必要XP | [戦闘と育成](combat-and-jobs.md#配置別の敵能力と装備差) |
| 敵ドット絵の制作・検査 | [制作基準D](../../game/assets/enemies/STYLE.md) |
| 敵の複数回行動・行動順・状態異常 | [敵の複数回行動（分散方式）](enemy-multi-action.md) |
| 味方の護衛・反撃・加護破壊・異常予防 | [プレイヤーの反応回数](player-reactions.md) |
| 防御コマンド・味方の強化／弱体の持続期限 | [プレイヤーの防御・支援効果](player-support.md) |
| DEX・武器基礎値・盾・二刀流・技能 | [戦闘と育成](combat-and-jobs.md) · [刷新スキルと容量](combat-and-jobs.md#刷新スキル) · [装備比較](equipment-selection.md) |
| 施設・職の解放と無料転職 | [施設・町の費用](town-facilities-11.md) · [ランク・名声の廃止](rank-promotion.md) |
| ギルド、道具屋、所持品のたどり方 | [町・パーティーの導線](facility-navigation.md) |
| 現実の学習記録・素材ガチャ | [学習日誌](study-journal.md) |
| 冒険の4択・日次上限・忘却曲線 | [冒険の単語学習](adventure-learning.md) · [教材](../../data/learning/v1/README.md) |
| STEP7：UI・学習・保存と負荷検証 | [検証手順](../../game/verification/step7/README.md) |
| STEP8：テストプレイ前の軽量化 | [現行の処理・計測条件](current-release.md#step8テストプレイ前の軽量化) |
| 現行v5保存契約 | [現行形式のみ・現行学習履歴の保護](current-release.md#保存契約) |
| セーブ・旧遠征と個体の互換（履歴） | [保存と旧処理の棚卸し履歴](current-rules-save-audit.md) · [統合装備の移行記録](integrated-rules-release.md) |

画面や金額が変わるPRでは該当する主ページを更新する。数値表はリンクした `data/`、その数値を実際に使う処理は `game/js/`、実行例は `game/tests/` と `game/verification/` を確認する。CSVには旧版・移行用の列が残る場合があるので、参照元だけで現行仕様とは判定しない。

## 設計案と履歴

- [敵の再設計 STEP1〜3とSTEP4への引き継ぎ](../design/enemy-redesign-20261230/README.md)　未実装。全669種の比較表と通常編成・ボス戦の設計。

- [ジョブ50職・スキル882件の再設計案（STEP2-7-1）](../design/job-skills/README.md)　ゲーム未反映。重量上限は維持し、重量系パッシブは追加しない。

- **新規設計案（未実装）**：[装備ドロップ・品質・魔石の再設計（2026-12-29）](../design/equipment-magic-stones-20261229/README.md) — 全装備ドロップ、+0〜+3品質、16武器種・5グループ、魔石3ランク・容量制（全63効果・693品）。現行仕様には未反映。
- **UI先行設計（未実装）**：[装備・魔石 UI試作と旧画面置換計画](../design/equipment-ui-20261229/README.md) — 装着・制作・品質比較の独立試作。現行ゲームとは未接続。

- **V4以前（履歴）**：[旧調合](alchemy.md)・[旧再付与・移植](equipment-crafting.md)。V4の現行仕様より優先しない。

- [旧実装整理台帳](../design/legacy-retirement-audit-20261219.md) · [第4弾：旧容量・仕様書整理](../design/legacy-cleanup-backpack-20261219.md) · [第5弾：公開・旧比較マスターの分離](../design/legacy-cleanup-masters-20261219.md)

- **旧設計**：[ジョブの解放時期に応じた★1〜7の装備再設計案](../design/job-equipment-lineup-proposal.md)
- [戦闘報酬・採取・装備制作の再設計案](../design/reward-gathering-crafting-redesign-20261210.md) · [MAP1序盤の統合レシピ・6人収支試算（設計）](../design/map1-equipment-economy-proposal.md)
- **全20地域を実装済み**（[フロストリア氷原](dungeon-flow-ui.md#フロストリア氷原)、[ミュセリア樹海](dungeon-flow-ui.md#ミュセリア樹海)、[エルシェル群島](dungeon-flow-ui.md#エルシェル群島)、[鏡界ミラージュ](dungeon-flow-ui.md#鏡界ミラージュ)、[生体迷宮ヴェナ](dungeon-flow-ui.md#生体迷宮ヴェナ)、[万象書庫アーカディア](dungeon-flow-ui.md#万象書庫アーカディア)の各6地点、[ガルゼア大峡谷](dungeon-flow-ui.md#ガルゼア大峡谷)、[時の断層クロノア](dungeon-flow-ui.md#時の断層クロノア)、[アルケミア荒野](dungeon-flow-ui.md#アルケミア荒野)、[逆転大陸グラヴィス](dungeon-flow-ui.md#逆転大陸グラヴィス)、[原初界ユグドラ](dungeon-flow-ui.md#原初界ユグドラ)、[終焉界ネクロディア](dungeon-flow-ui.md#終焉界ネクロディア)の各5地点、[サルファン塩原](dungeon-flow-ui.md#サルファン塩原)、[永劫戦域ヴァルヘルム](dungeon-flow-ui.md#永劫戦域ヴァルヘルム)、[外星界アストレア](dungeon-flow-ui.md#外星界アストレア)の各4地点を収録）：[MAP6〜20ワールドマップ拡張・基本設計案（2026-12-19）](../design/world-map6-20-proposal-20261219.md) — 全20MAP・123地点、★1〜12、地域間接続とボス配置。現在の経路と編成は[各地域の仕様とデータ](dungeon-flow-ui.md)を参照。
- **設計履歴（★1〜12まで実装済み）**：[★1〜12共通装備・入手設計](../design/equipment-star12-20261219/README.md) — 現行689共通装備の棚卸し、★8〜12各84銘柄、装備性能・抽選検証、全123地点の共通装備計画。既存装備と敵固有品は変更せず、★12の上限補正・★11〜12の供給拡張が採用前提。
- **要判断・継続検証**：全地域を通した難度の再測定、現行v5内部の互換枝と旧素材の扱いなど。確認が必要な点は[未解決事項](OPEN-ISSUES.md)にまとめる。
- **段階的に採用した設計**：#301の防具等の設計は、[#334](https://github.com/MTE317/english-quest/pull/334)・[#340](https://github.com/MTE317/english-quest/pull/340)を経て[#349](https://github.com/MTE317/english-quest/pull/349)で防具世代1を有効化。#411は設計、[#412](https://github.com/MTE317/english-quest/pull/412)が素材・制作の実装。元の設計表は当時の判断根拠で、すべての提案値が採用されたわけではない。
- **地域・配置の履歴**：[MAP1〜5導入台帳](equipment-and-world-progression-20261206.md)、[MAP1初版](world-map1-implementation.md)、[MAP2〜5の設計](world-map-regions-2-5.md)、[地図と接続の再設計](world-map-expansion.md)、[先行の7地点](world-region1.md)、[旧ワールドストーン](world-journey.md)。現在の敵編成は [STEP6の反映記録](../design/world-enemy-redesign-step6-20261207/README.md) と [実装データ](../../data/world_enemy_redesign.json) を優先。
- **旧システム**：[全体概要](../game-overview.md)、[旧チェックリスト](../checklist.md)、[戦闘・職の旧設計](game-system.md)、[学習施設](learning-rank.md)、[依頼と経済](quests-economy.md)、[エンドゲーム](endgame.md)。旧冒険者ランク・名声、JP、月会費、訓練、昇格試験、依頼掲示板、旧武器熟練度は新規プレイの根拠にしない。
- [過去の実装台帳](../implementation-ledger.md) と [棚卸しの差分・検証](../verification/current-spec-audit-20261208.md)。

- **STEP4追加設計（採用）**：[MAP6〜20 希少種34地点・強敵12種](../design/step4-rare-strong-expansion-20261226.md)。実戦計測により希少種のHPを調整し正式反映。
