# 全50ジョブ再設計・DEX導入案

2026-12-06のレビュー用設計案（計測後の追加調整v2）。**ゲーム本体、現行マスター、戦闘処理は変更しない。** 合意済み16武器の依存割合を維持し、50職の9能力、技能参照、移行・画面・装備評価を一体で提案する。能力配分や個別技能変更は未承認であり、このPRのマージだけではゲームへ適用されない。

調査基準は `ed0aa8e3bbaf79642511f399d49d4156c4c1dafa`（二刀流パッシブPR #276・町の施設表示PR #277を含む）。並行する武器・盾・片手/両手・SPD割合補正の未確定値は採用せず、現行装備と感度分析を使った。

## レビューの入口

1. [50職の能力・現行比較・設計意図](job-tables.md)で配分と役割を確認する。
2. [検証結果](balance-report.md)で数値上の変化、特に副武器と銃を確認する。
3. [残課題と実装ロードマップ](roadmap.md)の判断項目を確定する。

主な提案は、STRを主能力とする重量型、DEXを主能力とする技術型、侍・剣聖のSTR/DEX A/A、忍者のSTR/DEX/MAG B、魔法剣士のSTR A/DEX B/MAG Bを使い分けること。伝説職にも防御・速度等の弱点を残す。回復はMAG、気功はSTR、鎌術は専用MAG式を維持し、技術系の罠のみ個別にDEXへ移す。

基本8職の主武器攻撃基礎はLv50・同装備条件で0〜約−4.7%。初案の試算結果をもとに11職を追加調整した。踊り子の副短剣/鞭は約+46%→+19%、錬金術師の銃は約+29%→+15%、魔獣使いの鞭は約−15%→0%となる。火力低下と速度低下が重なる職も見直した。[追加調整結果・35候補の採否](retuning-report.md)で初案と調整案を比較できる。

銃の武器威力2.5倍と高性能装備の組合せは引き続き武器性能設計との調整課題。1.75〜2.75倍の感度を追加したが、本案で倍率を確定・変更していない。今回の比較は会心・技能・耐久・継承込みの総合順位ではない。

## 成果物一覧

| 要求 | 成果物 |
|---|---|
| 1. 全50職の新能力 | [Markdown](job-tables.md)、[CSV](results/jobs.csv)、[JSON正本](proposal.json) |
| 2. 現行との差 | [比較表](job-tables.md)、[比較CSV](results/comparison.csv) |
| 3. 各職の意図・強弱 | [50職別説明](job-tables.md) |
| 4. 武器・防具適性整合 | [適性レビュー](aptitude-review.md) |
| 5. 技能参照・変更対象 | [技能レビュー](skill-review.md)、[全758技能](results/all-skills.csv)、[変更167件](results/skill-changes.csv)、[全2,486段階](results/skill-level-audit.json) |
| 6. 導入詳細仕様 | [DEX仕様](dex-spec.md) |
| 7. 検証・再現方法 | [結果](balance-report.md)、下記コマンド、[入力ハッシュ](source-manifest.json) |
| 8. 残課題・追加決定 | [判断一覧](roadmap.md) |
| 9. 実装ロードマップ | [段階別計画](roadmap.md) |

758技能にはジョブ757件と共通1件を含む。変更167件の内訳は共通武器経路152件と個別変更15件。すべてをDEX参照へ置換する意味ではない。

## 検証の再現

リポジトリルートで実行する。Node.js 24.22.3 / Python 3.12.16で確認。外部パッケージは不要。

```sh
node docs/design/dex-job-rebalance/measure.mjs
python docs/design/dex-job-rebalance/audit-skills.py
python docs/design/dex-job-rebalance/summarize.py
python docs/design/dex-job-rebalance/retuning-report.py
```

出力先はこの設計ディレクトリだけ。`measure.mjs`は現行関数を読み込むが、本体ファイルは書き換えず、提案ジョブをメモリ内の複製に適用する。50職・全武器係数・成長式・入力ハッシュ・現行16武器の1,024行動照合をassertで検証する。`audit-skills.py`は静的監査であり、新DEXでの全技能実行ではない。

通常の実行は168入力ファイルのハッシュが変わると停止する。更新後のmainで再現する場合は、基準コミットの別worktreeへ本ディレクトリをコピーして実行する。新しい武器仕様を評価する場合のみ、差分をレビューし、基準コミットの表記と解釈を更新したうえで `node docs/design/dex-job-rebalance/measure.mjs --record-sources` を使う。ハッシュ更新だけで新しい仕様との整合性が保証されるわけではない。

主な生データは[能力600行](results/stats.csv)、[武器2,070行](results/weapons.csv)、[支援300行](results/support.csv)、[銃216行](results/gun-growth.csv)、[特殊式156行](results/skill-formula-probes.csv)、[MAP2,250行](results/map-pressure.csv)、[現行エンジン照合](results/baseline-engine-check.csv)。MAP解析は通常攻撃と単純耐久・行動順を測るもので、スキル・MP収支・集団戦を含む実戦クリア率ではない。

初案は[initial-proposal.json](initial-proposal.json)、比較候補は[retuning-candidates.json](retuning-candidates.json)、現在の採用案は[proposal.json](proposal.json)。候補比較は同一の初案・現行装備・現行成長式から再現し、別案の変更を重ねない。
