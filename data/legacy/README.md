# 旧比較専用マスター

STEP9-3では現行ゲームの起動やデータ一覧に使わない23表をここへ分離した。旧セーブの読み込み・復元を提供するためのデータではない。

- 技能・共通ツリー・旧AP返還・調整: `skills.csv`, `common_tree.csv`, `skill_migration.json`, `skill_retuning.json`
- 旧世界と季節: `world_routes.json`, `world_region1.json`, `dungeons.csv`, `dungeon_floors.csv`, `drop_tables.csv`, `seasons.csv`
- 廃止した刻印・レシピ解放・エンチャ等級: `kokuin_slots.csv`, `recipe_unlocks.json`, `enchant_grades.csv`
- 旧冒険者ランク・依頼・容量・宿: `adventurer_ranks.csv`, `quests.csv`, `quest_types.csv`, `backpack.csv`, `inn_rooms.csv`
- 旧闘技場: `arena.json`, `arena_tiers.csv`, `arena_battles.csv`, `arena_shop.csv`, `arena_job_bosses.json`

通常の `loadGameData()` はこのディレクトリを取得しない。過去の比較は `LEGACY_COMPARISON_FILES` や明示的な `legacy*Fixtures` を用いる。旧クライアント向けの空CSV/JSONは削除し、旧継承試練ボス5体の画像も削除した。現行の覇者への挑戦の敵IDは `champion_trial_v1_*` を使用しているので削除しない。

現行マスターの組み立てに使う旧名のファイル（例: `equipment_affix_legacy.json`、`facility_ranks.csv`）は、名前だけでは廃止済みと判断しない。現行の表を直す場合は [データの案内](../README.md) を参照。
