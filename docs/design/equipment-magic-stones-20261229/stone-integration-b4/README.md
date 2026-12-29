# STEP B-4 魔石統合実装仕様 V1（設計PR・ゲーム未変更）
2026-12-29 / English Quest

## 確定候補と依存関係

- [#957](https://github.com/MTE317/english-quest/pull/957) V2の63効果・189効果ランク・693品・5武器群・容量を維持。装着先はキャラ、装備はドロップ品質+0〜+3、魔石は工房制作。上級石を攻略必須にしない。
- B-1（850技能・53,550判定）→ B-2（50職100ビルド・1,200段階・63入替）→ B-3（50職×63、R01〜R16、80境界テスト）を統合。B3はB1を上書きする数値合成のみで、個別効果の表示値は変更しない。B2の10セル訂正も統合済み。
- main基準: `57ebf35c12325b9f38e54afd3477a24d1d823945`。技能・戦闘基準 `9022cb9f4129f36825b0f40847a36598b6020743` との比較は27コミット先行、該当戦闘・技能マスター変更なし。mainの装備性能V3/品質A2〜A4/A5/UI設計も参照。
- 素材B案V3 [#959](https://github.com/MTE317/english-quest/pull/959) は確認時OPEN（head `efe2aa7f2a74113a5cae22a75a8d57ff511ce4a0`）。このPRは独立してmain向け。#959を含め、A側・UI側・ゲームコードをマージ/変更しない。
- A5は [../drop-economy-a5/README.md](../drop-economy-a5/README.md) に反映済み。A5の20品修正を [economy-migration.md](economy-migration.md) の差分に採用候補として記録。動的敵編成の確認を受入条件にし、V3の制作本票のマージ後に正式反映。
- 実装仕様の優先順位: (1) B4統合契約およびR01〜15、(2) B3訂正済みB1判定、(3) B1個別契約、(4) V2効果・容量マスター。素材・装備・UIはそれぞれの担当PRが本票。競合時は統合担当が明示的に解決し、暗黙の数値変更を禁止。

## 実装担当への引渡し

|資料|用途|
|---|---|
|[data-contract.md](data-contract.md)|ID、装着・制作・保存・UI連携・進行解禁|
|[combat-contract.md](combat-contract.md)|発動順、Root/成分、全数値上限・例外・イベント|
|[economy-migration.md](economy-migration.md)|A5修正、旧仕様撤去、並行PR境界|
|[implementation-test-plan.md](implementation-test-plan.md)|段階的実装、受入テスト、統合ゲート|
|effect-contract.csv|63効果のB1個別条件とB3ガード（数値表示はV2値）|
|skill-guard.tsv|850技能×63系統のB3訂正済み判定（NORMAL別行、1文字コード）|
|rules.csv|B3 R01〜16の原文契約|
|boundary-cases.csv|B3 80参照ケース・期待値（ゲーム実走未実施）|
|integration.json|既存V2カタログの機械参照、コード復号、A5修正対象、B2修正対象|
|verify.py|Python標準ライブラリで台帳検証・統合境界の参照検査|

`python3 docs/design/equipment-magic-stones-20261229/stone-integration-b4/verify.py`
（リポジトリ内V2候補JSONがあれば比較。単体でもintegration.jsonで検査可能。）

このPRは実装者が判断を繰り返さず着手できる設計案。ゲーム実行・勝率/素材実収支・CI通過は別の受入段階。B1〜3の全監査原本は各ZIP（B1 libfile_e8363365b99c8191a215e036999cd251、B2 libfile_9670ac7925448191adb45b8369f1cef3、B3 libfile_bd3a7b3ef90c8191948c03e3f942e25e）にあり、ここでは実装契約に必要な本票を収録する。
