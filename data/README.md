# English Quest データの案内

[現行仕様索引](../docs/specs/README.md)を入口とし、ゲームが読む現行マスターと過去の比較用データを区別する。通常起動の読込先は [gamedata.js](../game/js/gamedata.js) の `PUBLIC_CORE_FILES` と条件付きの追加データ。 `GAME_FILES` は旧比較を含む検証用一覧。ファイル一覧用の [manifest.json](manifest.json) は読込先そのものではない。現在の実測は各仕様の検証リンクを参照し、旧4人・旧装備・旧昇格方式の結果は混ぜない。

| 領域 | 正本・データ |
| --- | --- |
| 公開ルート・入口・配置 | [MAP1〜5 実装台帳](../docs/specs/equipment-and-world-progression-20261206.md)と `world_map1.json`〜`world_map20.json`、`world_source_templates.json`。旧地図ファイルは比較専用 |
| 敵・戦闘 | `monsters.csv`、`monster_stats.csv`、`map1_monsters.csv`、`map1_monster_stats.csv`、各MAPの個体データ、`monster_skills.json`。12属性は `elements.csv`。季節システムは廃止。公開配置数と内部候補総数は別 |
| EXP・AP・ゴールド・素材・装備ドロップ | 敵の個別EXP/AP、`reward_profiles.json`、`world_source_templates.json`、`economy_by_rank.csv`、`balance.json`。通常敵のレア枠とボス・賞金首の報酬は別 |
| 装備・盾 | `equipment.csv` の汎用756定義、`equipment_tiers.csv`、`uniques.csv`、`rarities.csv`、`weapon_types.csv`、職別適性表、[shields.json](shields.json)。同★の既存2系列IDは互換用に保持。盾は専用カテゴリで武器種には含めない |
| 制作・調合・強化・分解 | `recipes.csv` の専用225件、`alchemy_recipes.csv`、`materials.csv`、`essences.json`、`enhance_rates.csv`。所持装備を素材として消費しない。専用レシピの `base_equipment_id` は参照用 |
| 付与・固定属性 | `affixes.csv`、`enchant_sources.csv`、`enchant_overrides.csv`、`affix_rules_v2.json`。 `fixed_effects` は抽選候補、盾の `intrinsicEffects` は抽選外・装備定義由来。武器の `added_element` は固定属性 |
| 職業・技能 | `jobs.csv` は基本8職、`jobs_mid.csv` は追加36職、`jobs_advanced.csv` は伝説6職。 現行技能850件は `*_skill_refresh.json`、基本ルールは `basic_job_rules.json`。ファイル名の中級・上級は現行の職階ではない |
| ランク・施設・道具・生息情報 | `facility_ranks.csv`、`facilities.csv`、`items.csv`、`balance.json`。旧冒険者ランク・施設投資は廃止。店の購入は道具のみ。ギルド生息情報は発見済みの地点ごとの買い切り |
| 教材 | [学習教材 v1.0](learning/v1/README.md)。同じ項目が複数カテゴリーに属しても共通ID。語義・用法を変更する場合は新IDを使い、項目を移すだけなら既存IDを保つ |
| 旧比較 | [legacy/](legacy/README.md) に旧技能・地図・ランク・依頼・闘技場等の23マスターを分離。通常起動・現行データ閲覧では読み込まない |

## 廃止済みデータの整理

旧装備店の販売表 `shop_inventory.csv`、旧施設ランクの効果説明表 `facility_effects.csv`、旧刻印能力表 `rune_effects.csv` は、現行ローダー・シミュレーション・生成器から参照されていないため削除した。過去の設計・計測時の内容は [整理前のコミット](https://github.com/MTE317/english-quest/tree/979ab73b4fa698f455ca6d75f1b9d29d0d538a91/data) を参照する。現行の工房の上限・道具の購入条件・装備の付与効果と、旧刻印の比較原本は `legacy/kokuin_slots.csv` に移した。旧ブラウザーのためだけに残していた空の `quest_chains.csv` と `extra_game_data.json` は削除した。

## データの編集

- RPG本体の既存CSVはUTF-8（BOMあり）、`learning/v1/` とJSONはUTF-8（BOMなし）。
- 名前と不変のIDを分ける。列内のリストは `|`、素材は `素材ID:個数`。効果キーに `:` がある場合、最後の `:` より後が数値。
- 素材の基本区分は通常 `common`、レア `rare`、季節レア `season_rare`、ボス素材 `boss`、工房素材 `workshop`。通常素材だけを対応する段階のエッセンスへ変換する。装備や画像は表示名ではなくIDで関連付ける。
- 敵・地図・素材・装備を変更したら、対象ID・入手可能な時期・費用を検証し、現行の仕様と測定記録も更新する。保留中の数値は実測と区別する。
