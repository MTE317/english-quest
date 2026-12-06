# 防具・マント・装飾品の再設計案

頭・体・腕・マント・装飾品2枠を持つ現行のキャラクターを対象に、**497の既存IDを保持し、9件追加した506件**を定義した。MAP1〜5での新規入手候補は182件。公開前の提案で、プレイヤーの装備や保存形式への変更は含まない。

| 区分 | 全定義 | MAP1〜5の新規入手 | 設計意図 |
|---|---:|---:|---|
| 汎用 | 336 | 98 | 各★14種類。頭体腕×3重量、マント、装飾4種類。各カテゴリーで抽選先を1つに集約 |
| 専用制作 | 93 | 72 | 基礎1.10、固有4候補から2〜4効果と共通0〜2効果。季節素材必須5件を含む |
| 強敵固有 | 77 | 12 | ボス由来の既存7品、中ボス3品と賞金首2品の新規案。旧武器・盾は従来の絶対確率 |
| 合計 | 506 | 182 | 頭108、体107、腕98、マント54、装飾品139 |

**レビュー順**　[測定値と調整結果](REPORT.md) → [部位設計・極端な組み合わせ](DESIGN.md) → [個別カタログ](CATALOG.md) → [45地点の周回先](ROUTES.md) → [世代移行・dotへの引継ぎ](INTEGRATION.md)。

## 成果物の対応

| 成果物 | 収録先 |
|---|---|
| 1・2 現行全件、旧新比較、問題点（4を含む） | [497旧IDと9追加IDの原行・旧候補・試験世代・設計差分](results/inventory.csv)、[現行計算との違い](DESIGN.md) |
| 3 防具重量・部位 | [設計式・適性・個別例](DESIGN.md) |
| 5・6・7 汎用、専用制作、強敵固有 | [区分別の全個別表](CATALOG.md)、[正本JSON](results/master.json)、[強敵47体の候補と絶対率](results/strong-enemies.csv) |
| 8 季節限定 | [季節・材料・固定相性](results/seasonal.csv) |
| 9 全専用レシピ・工房Lv・旧材料 | [JSON](results/recipes.json)、[CSV](results/recipes.csv)。汎用制作の集約先は inventory、公開停止条件は INTEGRATION |
| 10・11 固定相性・弱点と固有候補 | [ID別効果](results/effects.csv)、[12属性](results/elements.csv)、[18種族](results/species.csv) |
| 12・13 入手先、供給、素材・エッセンスの競合 | [地点別](ROUTES.md)、[個体ID別の入手経路](results/routes.csv)、[素材から敵・季節への逆引き](results/material-routes.csv)、[需要合算](results/demand.csv)、[エッセンス60種](results/essences.csv)、[反復制作](results/craft-farming.csv) |
| 14・15 全50職・全身装備 | [ジョブ別比較](results/job-compatibility.csv)、[部位・スキル・各手の組み合わせ](results/loadouts.csv)、[専用品対高レア汎用](results/special-vs-generic.csv)、[狙った効果の全身上限](results/extreme-loadouts.csv) |
| 16 数値検証・調整前後 | [結果](REPORT.md)、[実戦](results/combat.csv)、[盾打ち](results/shield-bash.csv)、[初案差分](results/initial-vs-final.csv)、[低★相性](results/low-star.csv) |
| 17・19 名称・説明・外見・実装用マスター案 | [各行に基礎値・色・外見・説明・経路を持つCSV](results/master.csv)、[同内容のJSON](results/master.json) |
| 18・21〜23 互換・依存・導入順・留保 | [統合メモと選択肢](INTEGRATION.md) |
| 20 再現用入力・手順・仮定 | [検証手順](METHOD.md)、[実行スクリプト](reproduce.sh)、[入力SHA-256](results/input-hashes.json) |

## マスターの読み方

`base` はcommon・強化0・適性Aの倍率適用前。全件で不足キーは0。`fixed` は属性相性の百分率ポイント（旧品6件のNORMAL_ALLは既存固定係数）。負数は弱点。`uniquePool` は固有の中央値。抽選時の値幅・工房・強化はR6のレジストリに従う。`commonRule` は汎用7品質と専用品を区別する。装飾の種類不明だった既存の提灯・制御環には、装飾の汎用抽選へ混入しない個別の分類を付けた。

`acquisition=drop` の敵・季節は `sourceIndex` が示す [routes.csv](results/routes.csv) で装備IDと地点を突合する。汎用はその地点・季節で戦った敵が対象。制作行の `monsterSources` は素材の供給候補、固有ドロップは直接倒す敵。季節限定は素材取得時の条件で、保管した素材の制作時期を縛らない。

`public` は今回の公開**候補**182件、`starter_only` は初期配布9件、`legacy_only` は旧所持専用198件、`deferred` は未公開保留117件。★8〜12のダンジョン・モンスターは空欄。棚卸しの「維持」9件は初期配布IDと配布先を保持する分類で、将来その新世代個体が使う基礎能力は新表に記録している。棚卸しの「統合」は新しい入手先の集約を表し、旧UIDの置換処理とは別に扱う。
