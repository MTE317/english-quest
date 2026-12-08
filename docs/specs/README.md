# English Quest 現行仕様索引

照合基準：`main` [`2ed3116c01b80bda36ebf897b0dbfc33b0a43c74`](https://github.com/MTE317/english-quest/commit/2ed3116c01b80bda36ebf897b0dbfc33b0a43c74)（#412反映時の棚卸し）。工房・素材関連は #413 マージ後の `e9255e3` で再照合。これはソースの基準であり、公開サイトやスマートフォン実機での動作を示すものではない。

## 現行仕様

| 知りたいこと | 主となる文書 |
| --- | --- |
| 遠征の開始、MAPの枝分かれ、戦利品、帰還 | [MAP1〜5と遠征画面](dungeon-flow-ui.md) |
| 敵ごとの基本・レア素材と報酬 | [敵別素材5枠](monster-materials.md) · [生息情報](guild-habitat-information.md) |
| レシピ解放、0〜6枠、固定効果、再抽選、売却 | [装備・制作・エンチャント](equipment-crafting.md) |
| エッセンスの段階、入手・交換・用途 | [素材とエッセンス](../essence-materials.md) |
| 分解、強化石の欠片と資源回収 | [装備分解](stone-fragments.md) |
| DEX・武器基礎値・盾・二刀流・技能 | [戦闘と育成](combat-and-jobs.md) · [装備比較](equipment-selection.md) |
| 名声とランク、施設投資、職解放と初回転職 | [名声とランク](rank-promotion.md) · [施設・町の費用](town-facilities-11.md) |
| ギルド、道具屋、所持品のたどり方 | [町・パーティーの導線](facility-navigation.md) |
| 現実の学習記録・素材ガチャ | [学習日誌](study-journal.md) |
| 冒険の4択・日次上限・忘却曲線 | [冒険の単語学習](adventure-learning.md) · [教材](../../data/learning/v1/README.md) |
| セーブ・旧遠征と個体の互換 | [統合仕様・公開作業の記録](integrated-rules-release.md) |

画面や金額が変わるPRでは該当する主ページを更新する。数値表はリンクした `data/`、その数値を実際に使う処理は `game/js/`、実行例は `game/tests/` と `game/verification/` を確認する。CSVには旧版・移行用の列が残る場合があるので、参照元だけで現行仕様とは判定しない。

## 設計案と履歴

- **未実装・要判断**：MAP6以降の内部、伝説6職の通常解放方法、将来素材を使う★5武器の保留枠など。確認が必要な点は[未解決事項](OPEN-ISSUES.md)にまとめる。
- **段階的に採用した設計**：#301の防具等の設計は、[#334](https://github.com/MTE317/english-quest/pull/334)・[#340](https://github.com/MTE317/english-quest/pull/340)を経て[#349](https://github.com/MTE317/english-quest/pull/349)で防具世代1を有効化。#411は設計、[#412](https://github.com/MTE317/english-quest/pull/412)が素材・制作の実装。元の設計表は当時の判断根拠で、すべての提案値が採用されたわけではない。
- **地域・配置の履歴**：[MAP1〜5導入台帳](equipment-and-world-progression-20261206.md)、[MAP1初版](world-map1-implementation.md)、[MAP2〜5の設計](world-map-regions-2-5.md)、[地図と接続の再設計](world-map-expansion.md)、[先行の7地点](world-region1.md)、[旧ワールドストーン](world-journey.md)。現在の敵編成は [STEP6の反映記録](../design/world-enemy-redesign-step6-20261207/README.md) と [実装データ](../../data/world_enemy_redesign.json) を優先。
- **旧システム**：[全体概要](../game-overview.md)、[旧チェックリスト](../checklist.md)、[戦闘・職の旧設計](game-system.md)、[学習施設](learning-rank.md)、[依頼と経済](quests-economy.md)、[エンドゲーム](endgame.md)。旧Rランク、JP、月会費、訓練、昇格試験、依頼掲示板、旧武器熟練度は新規プレイの根拠にしない。
- [過去の実装台帳](../implementation-ledger.md) と [棚卸しの差分・検証](../verification/current-spec-audit-20261208.md)。
