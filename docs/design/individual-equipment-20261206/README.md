# 個別武器・盾の全マスター再設計

**設計専用。ゲーム・稼働マスターへの適用なし。** 最新確認基準は `90e45b6dc8ccb10f8780cc1740f74a9123dc6dde`（大量ドロップ #286・まとめ売却 #285・倉庫 #287 を含む）。既存武器・盾620件を棚卸しし、129件追加した749件を作成した。IDは一つも削除しない。

## レビュー順序

1. [結果・調整点・限界](REPORT.md)
2. [個別装備カタログ](CATALOG.md)：公開地域の専用品160件を効果値・素材ID・入手先付きで確認
3. [全件差分](results/inventory.csv) → [完成マスター案](results/equipment.csv)／[JSON](results/equipment.json)
4. [互換・移行](MIGRATION.md)、[依存関係・実装ロードマップ](INTEGRATION.md)、[検証・再現](VALIDATION.md)

## 最終配分

| 区分 | 現行 | 設計案 | 扱い |
|---|---:|---:|---|
| 汎用武器の定義 | 384 | 456 | 混在6カテゴリー×12★の両手72件を追加 |
| 汎用盾 | 36 | 36 | 小盾・盾・大盾×12★ |
| 専用制作武器 | 129 | 145 | 既存ID維持、追加候補16件を採用 |
| 専用制作盾 | 7 | 21 | 既存7＋新規14 |
| 固有武器 | 64 | 76 | 中ボス6＋賞金首6を追加 |
| 固有盾 | 0 | 15 | 中ボス2＋賞金首13 |
| 合計 | 620 | 749 | 追加129、削除0 |

汎用456件をすべて同じく抽選する設計ではない。**常設ドロップ候補は武器264件＋盾36件**。既存の同★重複は偶数tier192件へ集約し、混在カテゴリーの両手72件を加える。奇数tier192件は初期配布専用16件・旧所持専用176件として保持する。「統合」は新規入手経路の集約であり、旧IDを置換する意味ではない。

公開MAP1〜5の★は1〜7。常設汎用175件と専用品160件が公開地域の入手対象になる。★8〜12は全カテゴリー・持ち方の候補を構築するが、未公開ダンジョンを架空に割り当てない。旧固有41件は旧地域／未公開保留、闘技場固有13件は地域外の既存経路として区別する。

| MAP | 小盾 | 盾 | 大盾 | 専用盾合計 |
|---|---:|---:|---:|---:|
| 1 | 2 | 2 | 2 | 6 |
| 2 | 2 | 2 | 2 | 6 |
| 3 | 3 | 2 | 3 | 8 |
| 4 | 3 | 3 | 2 | 8 |
| 5 | 2 | 3 | 3 | 8 |
| 計 | 12 | 12 | 12 | 36 |

## データの責務

- `equipment.json`：ID・名称・★・持ち方・区分・候補4種・固定相性・基礎性能参照・初期配布・公開状態・説明・外見。
- `recipes.json`：武器・盾166レシピ。材料・個数・工房Lv・表示G・素材の実供給元。公開123、未公開43。
- `other-recipes-preserved.json`：他部位89レシピを原状で保存。合計255レシピ案。対象外部位の個別性能は変えない。
- `unique-drops.json`：公開強敵47体（ボス・中ボス28、賞金首19）。0候補も明示する。
- `dungeon-tables.json`：#286の固定シード割当を採用。各MAPに3テーブル各3地点。再抽選しない。
- `rules.json`：抽選・効果分離・汎用制作廃止など、後続実装が解釈すべき契約。
- `source.json`／`input-hashes.json`：調査した現行データと入力235ファイルのSHA-256。配信用データではない。

CSVとJSONは同一生成処理から出す。手編集は `build.py` の明示オーバーライド・個別追加表へ行い、生成物へ直接パッチしない。性能倍率・エッセンス変換・売却価格を今回の案へ再定義せず、対応WORKの参照を保持する。

## 主要判断

- 固定相性は強化・全再付与・数値再抽選・両手倍率で不変。候補4種と分離する。追加属性も固定の別フィールドで管理し、同じ `ELEMENT:*` を共通候補から除く。
- DEX武器の固有STRをDEXへ修正。拘束の鞭から機能しない拘束向けDOT強化を外し、拘束付与率へ変更。猛毒装備は特効対象も猛毒に合わせる。
- 単品の確率・軽減・会心などに設計上の基礎値予算を設定。これは戦闘側の既存上限を変更する処理ではない。
- 季節限定「月夜羽の扇」の全数値優越を修正。通年「透き羽の扇」はMAG・SPD、季節品は支援・RESに特徴を分ける。
- 素材の入手不能を理由に新モンスターや新素材を増やさない。14件の素材置換と、供給試算に基づく★4の必要エッセンス数調整を行う。
- 武器カテゴリーの特殊効果を原則廃止する依頼を優先する。WORK3案に残る会心・貫通・全体化・多段等は別シナリオとして測り、統合点を明示する。

## 成果物の対応表

| 依頼の成果物 | ファイル |
|---|---|
| 1–2 全件棚卸し・分類 | `inventory.csv`, `equipment.csv`, `build-summary.json` |
| 3–8 汎用・制作・ボス・賞金首マスター | `equipment.json`, `recipes.json`, `unique-drops.json`, `CATALOG.md` |
| 9 全専用レシピ | `recipes.json`, `other-recipes-preserved.json` |
| 10 固定・候補・値 | `effect-values.csv`, `effect-registry.json`, `effect-runtime-audit.csv` |
| 11 持ち方 | `equipment.csv`, `hand-migration.csv` |
| 12 ダンジョン割当 | `dungeon-tables.csv` |
| 13 ★・カテゴリー・入手経路集計 | `counts.csv`, `build-summary.json` |
| 14 素材・エッセンス需要 | `material-demand.csv`, `material-supply.json` |
| 15 供給試算 | `supply-summary.json`, `supply-season.csv`, `waiting-times.csv`, `recipe-time.csv`, `unique-waiting.csv`, `party-supply.csv` |
| 16 性能比較 | `item-job-comparison.csv`, `shield-job-comparison.csv`, `loadout-sensitivity.csv`, `dual-effect-stress.csv`, `shield-skill-sensitivity.csv`, `low-star-niches.csv` |
| 17 命名・説明・外見 | `appearance.csv`, `equipment.json` |
| 18 互換 | `MIGRATION.md`, `hand-migration.csv` |
| 19 検証・再現 | `validate.py`, `support.py`, `VALIDATION.md` |
| 20 実装用CSV/JSON案 | `results/`（配信用へ直コピー不可。変換契約は `INTEGRATION.md`） |
| 21–22 依存・残課題・ロードマップ | `INTEGRATION.md` |

表内のデータファイルはすべて `results/` 内。グラフィック生成、ショップ購入、セット装備、派生制作は追加しない。
