# DEX・個別装備・付与の統合仕様と公開手順

[仕様索引](README.md) · [実装台帳](../implementation-ledger.md)

[#306](https://github.com/MTE317/english-quest/pull/306) は `0aa28ae` で `main` に反映済み。持ち方1・付与2・DEX1は `main` で有効。[#306のGitHub Pages配信](https://github.com/MTE317/english-quest/actions/runs/47632684416)は成功。[公開版](https://mte317.github.io/english-quest/game/)の配信設定も持ち方1・付与2・DEX1であることを確認した。iPhone Safari実機は未確認。

現行は装備の持ち方1・付与2・DEX1に加え、[#349](https://github.com/MTE317/english-quest/pull/349)で防具世代1を有効化。装備の入手・制作は[#412](https://github.com/MTE317/english-quest/pull/412)反映後の[装備と制作](equipment-crafting.md)を優先する。

## #306公開当時の規則（履歴）

下表の装備ドロップ、レシピ数および対象外は当時のもの。

| 領域 | 新しい規則 | 正本・確認 |
| --- | --- | --- |
| 能力値・戦闘 | DEXを追加。能力値の成長、武器の依存率、両手補正と武器種の基礎属性・速度を適用。旧来の武器種一律の特殊効果は置かず、個別装備・技能で発動する。盾はサブ枠のままで、盾の追加通常攻撃は発生しない。 | [戦闘設定](../../data/combat_rules.json) · [DEX動作](../../game/verification/dex-r4/README.md) · [技能調整](../../game/verification/skills-r5/README.md) |
| 装備・入手 | 武器・盾749定義、うち旧ID620件保持／追加129件。通常装備は通常敵0～1個／強敵1～3個（[個数の現行仕様](equipment-crafting.md)）。固有枠は対応する強敵ごとに1回判定し最大1個。現行の初期装備・売却・既存報酬を消さない。 | [武器・盾定義](../../data/individual_equipment_v2.json) · [検証](../../game/verification/individual-r7/README.md) |
| 固定性能と付与 | 固定相性・追加属性と、固有候補・共通付与は別管理。個体の抽選済み生値や由来を保存し、全再付与するまでは旧個体の値を強制変更しない。設定にあっても実装していない効果は候補に入れない。 | [付与台帳](../../game/verification/affixes-r6/README.md) · [上限と戦闘](../../game/verification/affix-combat-r6/README.md) |
| 制作・調合・経済 | この世代では武器・盾を専用制作の候補として表示。店売り装備購入は廃止済み。MAP1〜5の対象253件に素材の入手元がある。数・費用・施設Lvは維持。装備を使う場合と施設投資を除いた資金余力は区別し、この切り替えではG・報酬を一律変更していない。 | [素材対応表](../../game/verification/individual-r7/material-coverage.json) · [進行比較](../../game/verification/world-progression-v2/README.md) |
| 進行と学習 | MAP1〜5の45地点、敵ごとのEXP/APと学習の独立記録は維持。章の番号順や任意高難度地点・闘技場を必須にしない。50職の成長定義はあるが、伝説6職の通常解放を新設しない。 | [現行MAP1〜5](equipment-and-world-progression-20261206.md) |
| 範囲外 | #301の防具・マント・装飾506件の全面設計、闘技場の追加設計、MAP6以降、装備ロックUIは今回適用しない。 | [残件](OPEN-ISSUES.md) |

## セーブと切り戻し

- 旧v3の遠征途中・戦闘は旧規則で再開し、町に戻ってから切り替える。装備UID、個数、学習、育成と資源は保持。新規は最初から新規則。
- v4の正本を旧クライアントと別の保存先に保ち、古いタブの書込を新しい正本として採用しない。切替前の原本を一つ保存し、新しい装備の復元用コピーは同じUID・同じ内容の場合だけ省略する。旧遠征や報酬を二重に精算しない。
- 防具世代・素材ドロップ世代は別管理。旧個体や旧遠征を新世代へ一律に置き換えず、取得時／開始時の適用条件に従う。
- 公開後に不具合があっても、v4を読めない旧版へ単純に戻さない。v4読込・保存と旧タブ対策を保持した修正枝を使う。セーブ消去や初期化は指示せず、影響を別に確認する。

## 公開判定

1. [設定](../../data/equipment_rules.json) の持ち方1と付与2、[戦闘設定](../../data/combat_rules.json) のDEX1を同じPRで切り替える。
2. 実際の設定ファイルを読むテストと、旧世代を明示したテストの両方をCIで通す。現行の独立した公開済み機能と旧互換を削除しない。
3. ローカル配信の候補をChromium 320/390pxで操作し、新規・能力表示・MAP1の出題再開・旧町セーブ・制作の支出と再読込を[確認済み](../../game/verification/individual-r7/browser-release-candidate-results.jsonl)。旧タブ、大量在庫1万点、失敗復帰、実逃走・全滅は別の試験で検証済み。物理スマートフォン／iOS Safariと巨大なバックアップ複数本は未確認。
4. [現行との通し比較](../../game/verification/world-progression-v2/README.md)はシミュレーションで、プレイヤー実測の所要時間ではない。[#306](https://github.com/MTE317/english-quest/pull/306) はユーザーがマージ済み。以後の変更も自動マージ・本番反映・データ初期化は行わない。
