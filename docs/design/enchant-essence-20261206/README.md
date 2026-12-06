# エンチャント・エッセンス再設計（2026-12-06）

**設計・検証専用。ゲーム本体と稼働マスターは変更しない。** 基準mainは `9123b60da5b23d9426649b27d8a3cbb29243f489`。生成物はこのディレクトリのみ。新しいCSV/JSONをゲームのローダーへ接続していない。

## 推奨案

- 個別対象数に左右されない「系統→対象」の抽選へ変更。全18種族、属性追加8属性、攻撃強化/耐性11属性、現行20状態異常＋能力ダウンを明示。
- 55系統の効果マスター案。DEX・MPを共通抽選へ。命中、RES無視、通常/武器技能/攻撃魔法強化、防護量、被回復量の追加は専用処理の実装が必要。
- 工房1.00〜1.30倍、両手の数値効果1.50倍を推奨。固定効果、属性追加、致命傷耐え、全体化係数、賞金首遭遇の有無には数値倍率を掛けない。
- 固定／固有抽選／共通抽選を明確に分離。361装備の4候補案と、現在その部位で発動しない17装備効果の置換案を作成。
- エッセンスは15系統×4段階、通常素材5→1を維持。138種類の公開通常素材を列挙し、7素材の変換先変更で通年の収集先を補う。敵の種族・属性・★は変えない。
- 季節レア・ボス素材の65%優先抽選は**最初の1抽選枠だけ**とする。全枠適用は属性効果をほぼ確定させるため不採用。

## レビュー前に把握する制約

**第3段階の供給不足は、今回許可された変換先の変更だけでは解消できない。** 現行の公開通常素材は同段階の独立IDが少なく、第3段階15系統のうち11系統に供給元がない。★7の防具制作9件・調合4件が該当する。レシピ・公開範囲・素材★のいずれかを担当WORKで調整する必要がある。本案を「公開レシピの供給まで解決済み」として実装してはいけない。[対象と選択肢](SUPPLY.md)

属性の指定効果1個を全再付与だけで狙う場合は、多くの遠征が必要になる。エッセンスは方向付けであり確定付与ではない。大量ドロップから種類の合う個体を拾い、数値再抽選へ進む経路と併用する。[抽選結果と収集負担](REPORT.md)

現行エンジンの戦闘検証と、新しいDEX・上限・効果の解析モデルを分けた。**新仕様を全部実装した実戦勝率ではない。** 反撃連鎖を禁止し、回復の行動予算を設計したが、全764技能の全組合せや将来MAPを保証するものではない。

## 資料

| 内容 | ファイル |
|---|---|
| 現行仕様・不一致・根拠 | [CURRENT.md](CURRENT.md) |
| 抽選・倍率・重複・発動・新効果 | [SPEC.md](SPEC.md) |
| 数値結果と比較案 | [REPORT.md](REPORT.md) |
| エッセンス・需要・不足の解決境界 | [SUPPLY.md](SUPPLY.md) |
| 図鑑・工房・装備・セーブ移行 | [UI-MIGRATION.md](UI-MIGRATION.md) |
| 再現手順・測定範囲・限界 | [METHOD.md](METHOD.md) |
| 検証記録・実装順 | [VALIDATION.md](VALIDATION.md) |

## 指示書の20成果物との対応

| # | 成果物 | 実体 |
|---:|---|---|
| 1 | 全効果の現行一覧 | [current-effects.csv](results/current-effects.csv)、[current-snapshot.json](results/current-snapshot.json) |
| 2 | 維持・変更・統合・廃止・追加 | [decisions.csv](results/decisions.csv)、CURRENT |
| 3 | 新マスター | [effect-master.csv](effect-master.csv)、[proposal.json](proposal.json) |
| 4 | 部位別重み | [slot-weights.csv](slot-weights.csv) |
| 5 | 16武器の能力重み | [weapon-weights.csv](weapon-weights.csv)、[抽選率](results/weapon-probabilities.csv) |
| 6 | 2段階抽選 | SPEC、[model.mjs](model.mjs) |
| 7 | 効果値・成長 | [numeric-sweep.csv](results/numeric-sweep.csv)、[工房比較](results/workshop-comparison.csv)、[両手感度](results/hand-sensitivity.csv) |
| 8 | 重複と上限 | [caps-comparison.csv](results/caps-comparison.csv)、SPEC |
| 9 | 固定／固有／共通 | [unique-pools.json](unique-pools.json)、[361装備検証](results/unique-simulation.csv) |
| 10 | 15系統優遇 | [essence-preferences.csv](essence-preferences.csv) |
| 11 | 全公開通常素材 | [material-conversions.csv](results/material-conversions.csv) |
| 12 | 変換先差分 | [conversion-changes.csv](results/conversion-changes.csv) |
| 13 | MAP1〜5需給 | [全45地点×4季節](results/supply-dungeon-season.csv)、[MAP集計](results/supply-map.csv)、[レシピ](results/recipe-demand.csv) |
| 14 | エッセンス確率 | [roll-probabilities.csv](results/roll-probabilities.csv)、[系統/ID分布](results/effect-distribution.csv) |
| 15 | ジョブ・ビルド戦闘 | [現行エンジン](results/combat-runtime.csv)、[圧力試験](results/combat-pressure.csv)、[50職解析](results/combat-all-jobs-analytic.csv)、[極端値](results/combat-extremes.csv) |
| 16 | UI追加仕様 | UI-MIGRATION |
| 17 | セーブ互換 | UI-MIGRATION、[移行モデル](migration.mjs) |
| 18 | 再現コード | METHOD、build/rolls/supply/combat/extra/probes.mjs、verify.test.mjs |
| 19 | 実装用データ案 | proposal、effect-master、slot/weapon-weights、unique-pools、[変換overlay](material-conversions.json)、[特殊素材](material-preferences.json) |
| 20 | 残課題・ロードマップ | VALIDATION、SUPPLY |

## 関連WORKの扱い

| PR | 確認した成果 | 本案との関係 |
|---|---|---|
| [#276](https://github.com/MTE317/english-quest/pull/276) | 二刀流パッシブ実装、マージ済み | 必須条件を維持。効果の全体集計と武器局所処理を区別 |
| [#278](https://github.com/MTE317/english-quest/pull/278)、[#281](https://github.com/MTE317/english-quest/pull/281) | DEX・50職設計と11職調整、マージ済み | 更新済みproposalを全50職解析に使用。本体未実装 |
| [#279](https://github.com/MTE317/english-quest/pull/279) | 武器1.60倍、両手効果1.50倍の設計 | 依存率と両手基準を採用。1.3〜1.6の感度、例外効果を本案で明示 |
| [#275](https://github.com/MTE317/english-quest/pull/275)、[#280](https://github.com/MTE317/english-quest/pull/280) | 盾・盾スキル実装、マージ済み | 固定相性、共有反撃・軽減上限を維持 |
| [#282](https://github.com/MTE317/english-quest/pull/282)、[#283](https://github.com/MTE317/english-quest/pull/283) | 技能監査・27技能調整の設計 | ゲーム本体未実装。戦闘結果は現行技能。最終統合後に再検証 |
| [#284](https://github.com/MTE317/english-quest/pull/284) | 装備経済設計、マージ済み、head `5504069` | コードを閲覧。装備数・レア確率を共有。費用・粉・石・売価は変更せず、期待回数を引き渡す |

自動マージは行わない。レビュー対象はこの設計案であり、未解決の供給制約まで承認済みと解釈しない。

公開前に[#285](https://github.com/MTE317/english-quest/pull/285)の一括売却と[#286](https://github.com/MTE317/english-quest/pull/286)の大量ドロップを取り込み、供給を再計測した。#286は指定の個数・レア確率と一致。所持品ページ分割[#287](https://github.com/MTE317/english-quest/pull/287)は調査時draftでUIのみ、未取込。
