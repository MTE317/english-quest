# 旧実装・互換処理 棚卸し台帳（セーブ初期化前提）

基準: [main 979ab73b](https://github.com/MTE317/english-quest/commit/979ab73b4fa698f455ca6d75f1b9d29d0d538a91)（2026-12-19 JST、#723経験値変更・#727初期6人反映済）。#719/#720など未マージの変更は適用しない。本台帳は調査・分類のみで、ゲーム本体、マスター、公開設定、保存データを変更しない。

## 1. 前提と判定

- 新版移行時、新規ゲームから始める。旧ゲーム進行（町・遠征・装備個体・習得・ジョブ・所持品）との互換や補償は要件から外す。実際の初期化実行は別工程。
- 学習履歴・SRS・学習日誌・設定はゲーム進行とは永続化の範囲が違う。初期化範囲が確定するまで維持。ユーザーの許可を「全localStorage消去」と解釈しない。
- **削除**: 新版の実行経路・新しいゲーム進行に不必要な旧版読込、補償、旧機能、旧データの候補。現行の依存を切り、対応するテストを置換してから削除する。即時削除を意味しない。
- **維持**: 現行プレイ、現行データの生成・保存、入力検証、利用者安全、バランス計測・生成再現性などに必要。旧名でも対象。
- **要確認**: 新旧の処理を兼ねるもの、実際の利用経路・設定が複数あるもの、テストや生成器に依存するもの。統合・移設の方法を決定してから再分類。
- 現在進行中のバランス調整とコード変更を競合させない。基礎能力・装備、EXP/AP・経済、敵AI、闘技場、Lv120やMAP拡張に影響する変更を同時にmainに入れない。過去シミュレーションの再現は該当コミットを固定して行う。

## 2. 実態の確認

- Git追跡3,501ファイルのパス一覧、ゲーム実装195 JS、テストディレクトリ303ファイル、data直下124ファイル、docs/specs 68ファイルを対象に一覧・関連語・参照元を調査。ゲームJS75ファイルが legacy/migrate/retire/compat/旧セーブ/互換/移行/廃止/fallback 等の検索語に該当する。75件は削除ファイル数ではない。
- [実際の公開設定を組み立てるローダー](../../game/verification/difficulty-design/live-data.mjs) を実行。新規6人→新規遠征をMemoryStorageで作成（実ユーザーの保存は未操作）。
- 現行: MAP1〜5、45地点、worldVersion=2、worldEncounterRevision=world-enemy-v4、enemyTacticsRevision=7。季節廃止、ランク0件、JOB_ARENA有効、DEX/MND世代1、装備持ち方1、付与2、防具1、重量1、装備★1〜7公開、刷新技能15、ドロップ刷新/調合v2有効。元JSONの enabled:false でも publish:true から有効化される設定がある。
- 職50件。data.skills 1,612件のうち刷新世代付き849件、世代なし763件（既存50職に帰属）。新規の技能世代15で全職の jobSkills を列挙すると849種類。763件を公開経路から除外できる可能性があるが、旧IDの直接参照、派生技能、UI、移行表、生成器、比較用fixtureを確認するまでは一括削除しない。
- 新規でも game に introRouteVersion、rankFacilityVersion、questRetirementVersion、legacyUnlockedJobs、board、quests、templeUnlockVersion、rankJobOfferingVersion 等が生成される。新規の段階から normalizeGame が旧処理を経由する。
- 保存外枠のv4と個別世代は別物。v4読込だけに絞っても以前の装備・職・遠征は混ざる。新しい非互換の保存契約を導入する方が確実。
- 既存の [#439/#441 棚卸し](../specs/current-rules-save-audit.md) は当時「旧セーブを維持」する方針だった。今回この前提だけを変更し、現行機能・データの正しさを保つ。

## 3. 削除候補（D）

下記は意味上の単位（1行が複数ファイル/関数を含む場合あり）。ソースを消す前に現行用の初期化・テストを分離する。データ原本は過去コミットで参照可能にする。

| ID | 対象・根拠（主な経路） | 削除の内容・注意点 | 時期 |
| --- | --- | --- | --- |
| D01 | [save.js](../../game/js/save.js) : LEGACY_SAVE_VERSION、SaveStore.#active/read/write/clear | v1〜3の読み替え、旧キーへのフォールバック、3/4選択、旧遠征acquiredItems補完を廃止。新契約の保存先のみ。旧タブ隔離はK01・Q01。 | 保存契約更新時 |
| D02 | save.js : beforeEquipmentWeight / beforeCombatGeneration / beforeEquipmentGeneration / beforeV4、世代変更の退避 | 旧個体/版への移行専用バックアップとマーカーを新契約の移行から外す。現行の破損控えや保存失敗処理は維持。 | 保存契約更新時 |
| D03 | [game-state.js](../../game/js/game-state.js) : expandLegacyParty、partySize override | 旧4〜5人の補充と旧編成専用生成オプションを公開経路から外す。過去の比較だけは固定fixtureに移す。6人の新規編成・既存戦闘配列保護は維持。 | 初期化・計測fixture整理後 |
| D04 | game-state.js : legacyRouteAccess / introRouteVersion、旧開始地点既得権 | 初期進行を新地図の出発点から決定し、旧ルート開放の特例を除去。 | 地図統合後 |
| D05 | game-state.js : enhancement_stone・fragment_* の変換 | 旧強化石/レアリティ欠片の1回限り変換を除去。現行段階別強化石と欠片の分解/合成は維持。 | 経済調整後 |
| D06 | [rank-migration.js](../../game/js/rank-migration.js)、game-state.js のrankFacilityVersion/rank/rankPoints/guildRecords/pendingRankUp | 廃止ランクの換算・旧工房投資の引継ぎ・旧昇格情報を公開保存から排除。現行施設の初期化を分離。 | 施設・経済整理 |
| D07 | [retired-quests.js](../../game/js/retired-quests.js)、game-state.js のboard/quests/loan/overdue | 旧依頼チェーン/預かり金返還、銀行融資の免除通知・旧履歴を廃止。現行の賞金首・図鑑・ギルド報酬と混同しない。 | 初期化時 |
| D08 | [guild-points.js](../../game/js/guild-points.js)、[exploration-story.js](../../game/js/exploration-story.js) | 廃止済み名声/ランク付与、旧探索ストーリー経路。前者は retired-quests に加え現行検証入口 campaign-play.mjs も参照しているため、検証側の依存切替後。後者は本体からの直接importなし、旧fixture/探索条件を確認し履歴に隔離。 | 独立整理 |
| D09 | [jobs-migration.js](../../game/js/jobs-migration.js) : migrateJobMaster/migrateSkillGrowth、skill_migration.json | 旧職ID・旧技能の返還/置換、legacyUnlockedJobs・旧版技能成長変換。現行job/skill初期設定はcreateMemberへ分離。旧職URL等の入力検証は残す。 | スキル調整後 |
| D10 | [mana-afterglow-retirement.js](../../game/js/mana-afterglow-retirement.js)、game-state.js | 廃止共通技能「魔力の余韻」専用アーカイブ/AP返還。現行の共通技能/APは維持。 | AP調整後 |
| D11 | game-state.js : preservePreDualWieldMasters / preserveMasteredJobs、[growth.js](../../game/js/growth.js) : migrateInitialSkills | 旧版マスター達成特例、旧初期技能の返還・補完だけを削除。現行修得、達成判定、継承が残ることを確認。 | スキル調整後 |
| D12 | game-state.js : retireRuneBonuses、kokuin_slots.csv、rune_effects.csv | 廃止刻印/ルーンの返金・補正除去・旧枠表。現行付与や状態・属性耐性エフェクトを消さないこと。 | 装備調整後 |
| D13 | [starter-equipment.js](../../game/js/starter-equipment.js) : migrateRetiredGearShop、balance.new_game の retired_shop_investment_gold | 廃止装備店投資返金・旧装備補填。issueStartingEquipment、新規★1配布と現行初期6人は維持。 | 装備調整後 |
| D14 | [gold.js](../../game/js/gold.js) : migrateGold | 旧G残高、旧契約/遠征/補償記録の換算専用部。現行マスター単位換算 denominateGoldData と価格丸めは維持。 | 経済調整後 |
| D15 | [ap.js](../../game/js/ap.js) : normalizeAp 内の職別AP・旧共通ポイントの換算 | 旧APの合算/返還だけを削除。現行統合APの検証、訪問済み職、新規初期値は維持。 | AP調整後 |
| D16 | [temple.js](../../game/js/temple.js) : legacyRankJobCandidates/legacyRankJobOffering/migrateRankJobOfferings、[arena-jobs.js](../../game/js/arena-jobs.js) : migrateArenaJobs内の旧解放引継ぎ | 旧ランク/素材/G購入の既得権を除去。基本8職の初期解放と現行闘技場の解放・初回転職課金は維持。 | 闘技場調整後 |
| D17 | [world-journey.js](../../game/js/world-journey.js) : worldDataForRun の旧地図分岐/migrateRegion1、[gamedata.js](../../game/js/gamedata.js) : legacyWorldRoutes/previousWorldRoutes/previousMap1Encounter | v1・先行7地点・旧MAP1定義への切り戻しを除去。現行45地点のマスター合成に必要なデータは先に移す（Q04）。 | 地図統合後 |
| D18 | [dungeon.js](../../game/js/dungeon.js) : legacy_layout、旧worldVersion/no-world経路、data/balance.json legacy_layout | 旧階層固定・日数探索・旧遠征の清算/戻り判定だけ除去。現在のsnapshot、帰還精算、逃亡、全滅の処理は置換して同等性を確認。 | 地図統合・戦闘調整後 |
| D19 | [enchantment-roll.js](../../game/js/enchantment-roll.js) : legacyEquipmentAffixes、equipment_affix_legacy.json | 旧付与世代専用の復元/抽選。data.affixes/uniquesなど現行にも使う定義は別判定。検証スクリプトのアーカイブ参照を切る。 | 装備調整後 |
| D20 | [skill-refresh.js](../../game/js/skill-refresh.js) : warriorSkillVersion alias、旧版の技能世代選択 | 旧保存キーおよび刷新前への切替のみ除去。現行15分割の技能組立と職ごとのメカニクスは維持。 | スキル調整後 |
| D21 | [loot.js](../../game/js/loot.js) : backpackSlots、旧backpackTier保存値 | バックパック枠廃止後も残る容量API/旧段階の初期設定。実際の遠征戦利品保管は維持。backpack.csvはテストfixture/旧sim依存を分離後。 | 独立整理 |
| D22 | data/adventurer_ranks.csv、enchant_grades.csv、quests.csv、quest_types.csv、quest_chains.csv | 公開ローダーは現行ブラウザで旧ランク/掲示板表や旧付与倍率を読み込まない。GAME_FILES/旧fixture/旧simには残るため公開からアーカイブに分離後除去する。 | fixture整理後 |
| D23 | data/arena_job_bosses.json、arena_battles.csv、arena_tiers.csv、arena_shop.csv | 現行loaderは arena_job_bosses_v2.json を使用。旧データは旧闘技場のテスト・検証、arena-balance.mjs等の依存を分離後に除去。arena.jsonと現行CIの関係はQ13。 | 闘技場調整後 |
| D24 | data/shop_inventory.csv、facility_effects.csv | 現行JS/テスト/スクリプト/検証/sim/CIのテキスト検索で当該ファイル名の参照なし。マニフェスト・外部生成経路・動的参照を確認後に削除（未参照判定は静的のみ）。 | 独立整理 |
| D25 | data/extra_game_data.json（空オブジェクト）、gamedata.js の旧拡張マージ | 旧拡張の混入防止を含めた空拡張ロードを廃止候補。MAP拡張の投入経路として使う予定がないことを確認し、旧fixtureを置換。 | 拡張設計照合後 |

## 4. 維持（K）

| ID | 対象・根拠 | 維持する理由 |
| --- | --- | --- |
| K01 | save.js : SaveStore.isCurrent、hasGameShape、broken控え、newer判定、GameSessionのトランザクション | 同一新版でも破損・複数タブ・書込失敗は起こる。新契約でもデータ保護を維持。 |
| K02 | save.js : serializeSave/restorePackedSnapshot（uid-v1）、BattleSettlementSaveError、snapshot | 現在の遠征容量対策・戦闘再開・二重精算防止。v4向け実装だが旧互換専用ではない。 |
| K03 | [storage.js](../../game/js/storage.js) : LearningStore、SRS、storage error、persistentStorage、[study-journal.js](../../game/js/study-journal.js)、settings | 現行学習とUIに必要。ゲームの初期化から切り離す。 |
| K04 | [game-state.js](../../game/js/game-state.js) : defaultPartySpecs/createNewGame、[character.js](../../game/js/character.js) : createMember/reconcileOffhand、[starter-equipment.js](../../game/js/starter-equipment.js) : issueStartingEquipment | #727の指定された6人、初期★1装備、重量/二刀流/盾の現行制約。 |
| K05 | [arena-jobs.js](../../game/js/arena-jobs.js)、data/arena_job_bosses_v2.json、[pages/challenge-page.js](../../game/js/pages/challenge-page.js) | 現在の5階級、初回解放9/9/9/9/6、再挑戦・敗北・逃亡。世代名v2は現行。 |
| K06 | [combat-rulebook.js](../../game/js/combat-rulebook.js)、data/combat_rules.json、[combat-formula.js](../../game/js/combat-formula.js) | 現行DEX/MND、武器依存率、C50/分割式の利用。A/B/C等候補のみQ05。 |
| K07 | [skill-refresh.js](../../game/js/skill-refresh.js)、15本の *_skill_refresh.json、対応職別combat/refresh modules | すべて現行849技能の組立・成長ランク・動作に必要。v1〜15という番号を「旧技能」と誤認しない。 |
| K08 | intro_equipment_trial.json、star2〜7_equipment_trial.json、cloak_accessory_equipment_trial.json、[intro-equipment-trial.js](../../game/js/intro-equipment-trial.js) | enabled:falseでもpublish:trueにより実際の公開ローダーで有効。現行★1〜7・装飾装備。 |
| K09 | [equipment-weight.js](../../game/js/equipment-weight.js)、[individual-equipment.js](../../game/js/individual-equipment.js)、[affix-rulebook-v2.js](../../game/js/affix-rulebook-v2.js)、[equipment-rulebook.js](../../game/js/equipment-rulebook.js) | 現行個別装備、付与、装備重量、盾/両手持ち。世代分岐だけ後から整理。 |
| K10 | [season-calendar-retirement.js](../../game/js/season-calendar-retirement.js) : retireSeasonCalendarによる現行データ生成 | 10体の旧季節敵の現役化、配置、賞金首化、報酬・能力改訂、年中出現への変換を担う。ファイル名に反して現在必須。固定マスターへの焼込み完了まで維持（Q04）。 |
| K11 | [enemy-tactics-rollout.js](../../game/js/enemy-tactics-rollout.js)、各MAP enemy-tactics、[encounter-stat-preview.js](../../game/js/encounter-stat-preview.js) 有効revision、[enemy-action-order.js](../../game/js/enemy-action-order.js) | 現行行動・能力・複数回行動を構成。データ世代と単なる旧版の区別が必要。 |
| K12 | [alchemy-v2.js](../../game/js/alchemy-v2.js)、drop-refresh-*、[monster-material-drops.js](../../game/js/monster-material-drops.js) | 現行調合とドロップ供給・素材・希少装備。raw flagで無効に見えても公開時に有効。 |
| K13 | [gold.js](../../game/js/gold.js) : denominateGoldData/roundGold、economy_by_rank.csv | 名前が旧ランクでも現行のダンジョン★別収入・売価・素材等に使用。旧G移行とは別。 |
| K14 | [recipe-unlocks.js](../../game/js/recipe-unlocks.js) の到達/勝利/現行 unlock、[craft-access.js](../../game/js/craft-access.js)、facility_ranks.csv の craft_star_cap | 現行のレシピ/解放や生成器との関連を維持する。完成装備制作の旧経路とは分ける。 |
| K15 | [battle.js](../../game/js/battle.js) : battleRewards の#723 EXP倍率・敵Lv/★帯減衰、[monster-rewards.js](../../game/js/monster-rewards.js) | 最新育成とAP・報酬バランスの基準。代替計算の扱いはQ08。 |
| K16 | [guild-habitat-rewards.js](../../game/js/guild-habitat-rewards.js)、[monster-knowledge.js](../../game/js/monster-knowledge.js)、[town-recovery.js](../../game/js/town-recovery.js) | 現行図鑑/調査報酬、情報開放、町での全回復、全滅処理。旧ランクや名声ではない。 |
| K17 | data/learning/v1、[learning-catalog.js](../../game/js/learning-catalog.js)、[quiz.js](../../game/js/quiz.js) | v1は教材の現行版。英作文/チャンク・例文原本を旧セーブと混同しない。 |
| K18 | 現行仕様を証明するテスト、実戦エンジンによる game/verification/difficulty-design/live-data.mjs と最新自然攻略計測 | 将来★8〜12に対応する基礎。旧fixtureで動くテストを今後の標準データに切替（Q12）。 |
| K19 | 設計・計測の履歴（docs/design、旧PR、CSV/JSON結果、Git履歴） | 当時の設計根拠として保存。現行仕様索引とは区別し、公開ゲームの読込には不要なら切り離す。 |

## 5. 要確認・混在（Q）

| ID | 対象 | 判定を分けるための確認 |
| --- | --- | --- |
| Q01 | 保存の新契約番号・新キー（game/run/装備個体） | v4のままでは旧v4を区別できない。新しい識別子/保存版で開始し、旧進行は新版に自動変換しない。旧タブが新版を上書きしないことと、初期化の対象がゲームのみか学習もかを確認。 |
| Q02 | storage.js の ARCHIVED_LEARNING_KEYS read/awakened/exams、isRead、SRSの旧履歴互換、chant backup | 旧学習履歴は進行とは別。単語記録や闘技場で使う予習判定に依存する可能性。英語学習の蓄積を消さず、新旧学習データ仕様を確定した後で分離。 |
| Q03 | normalizeGame / normalizeSessionGame 全体、alignCraftedEffects、syncEquipmentGeneration、syncWeightGeneration | 現行の正規化・装備制約・再読込・全滅スナップショットと旧移行が1つの関数に混在。新規生成、現行読込検査、現行状態更新、旧移行に分けてから最後を削除。 |
| Q04 | world_routes.json、world_region1.json、world_map1〜5.json、world_enemy_redesign.json、season_calendar_retirement.js、season/day/seasons.csv | 現行45地点を作る積層データ。現行v4を一度正本マップへ焼込み、配置・敵ID・NPC・報酬・ルート・ドロップ抽選を全地点で照合して旧定義だけ除去。公開版を破壊する一括ファイル削除は不可。MAP6〜20へ拡張可能なスキーマにする。 |
| Q05 | battle.js、character.js、combat-rulebook.js : DEX/MND世代分岐、combat-formula.js の比較モード | 公開ではDEX/MND/C50を利用。旧攻撃/回復式に見えるフォールバックが現行スキル個別で使われていないか、全職/武器/特殊効果で確かめる。能力バランス再調整終了後に統合。 |
| Q06 | skills.csv（刷新前763件）、skill_retuning.json、旧IDを参照する battle/growth/skill-effects/job-combat/auto-recovery/UI | 全50職に刷新技能があるが、旧IDの直接参照・派生効果・テストfixture・生成器の依存有無を技能ID単位で追跡。新版技能の全習得一覧849件、習得前提、表示、戦闘/回復/奥義、継承に同等性が取れたものから旧マスターを除去。 |
| Q07 | 装備データ equipment.csv、job_weapon_aptitude/job_armor_aptitude/aptitude.csv、shields.json、旧レアリティや★0、製作レシピ | 現行個別装備/重量がベース行を参照するため名前だけで削除不可。合法な現在のドロップ、初期装備、特殊品、エフェクト、鑑定、売却、分解、付与、UIと生成器を照合して旧適性と旧★0・製作だけ排除。 |
| Q08 | [battle.js](../../game/js/battle.js) : battleRewards legacy XP/AP、[monster-rewards.js](../../game/js/monster-rewards.js)、loot.jsの旧報酬/装備候補 | 固定EXP/APを持たない敵の混成戦、訓練/闘技場・ダンジョンIDなし等でも使われる可能性。新規全45地点＋闘技場の報酬契約を網羅し、Lv120/★12設計後に固定報酬化検討。名前がlegacyでも即削除しない。 |
| Q09 | [recipe-unlocks.js](../../game/js/recipe-unlocks.js) : legacyStart/legacyMonster/migrateRecipeProgress、[workshop.js](../../game/js/workshop.js)・weapon-crafting/map1-crafting/regional-crafting | 旧完成装備の制作は廃止済だが、制作から派生した現行ドロップ定義、調合・レシピ解放、アイテム表示等との依存がある。旧製作の公開入口と現行データ組立を分離する。 |
| Q10 | balance.json encounter_stat_preview の無効revision、run.enemyStatRevisions/enemyActionCounts/enemyTacticsRevision、drop/affix/skill刷新世代タグ | 新規遠征にも設定される。既存の古いrevisionは削除候補だが、新版での遠征中保存や将来の更新で再開を保証する設計が必要。現行の値・抽選を固定し、旧履歴だけ別にする。 |
| Q11 | data/balance.json のgold_economy / facility/guild/old price settings; facility-view/town/facilities | 旧施設ランク・投資・月会費の数値と、現行★別価格、工房強化上限、素材換算が混在。経済再検証に合わせて意味を確定。 |
| Q12 | game/tests/helpers.js の旧raw/realGameData/GAME_FILES、旧世代用fixture、save-retirement-matrix、content-update-migration ほか | 古い互換だけを守るケースは固定コミットの回帰資料へ移し、新規→町→遠征→再開→戦利品→帰還/全滅→再開に置換。現行の正規化/欠損防御/二重精算まで消さない。旧テスト名で全ケース削除は禁止。 |
| Q13 | sim/*.py、sim/arena-balance.mjs、過去のgame/verification、.github/workflows、arena.json | 古い4人・13階級・季節・JPなどの独立シミュレーターを現行測定と区別する。現行CIで参照されるファイルもあるため実行入口・trigger・出力参照を調べ、履歴は固定コミットで再現できるようにする。現行自然攻略計測は維持。 |
| Q14 | data/manifest.json、scripts/build-* / design-*、学習教材生成、デバッグ・キャッシュversion | マスターの派生元やCIファイル一覧を確認。未参照に見えるデータでも生成時に使われる。古いキャッシュとの互換を外す際はESMのversion整合性・ブラウザの再読込を保持。 |
| Q15 | docs/specs/README.md、combat-and-jobs.md、equipment-crafting.md、world-journey.md、drop-rewards.md、sim/README.md | 現行索引と歴史記録が混在。例: combat-and-jobsのG解放、equipment-craftingの★0、world-journeyの日数/季節、drop-rewardsの全ロスト、simの4人・13階級。現行仕様として参照される箇所を新しい正本へ差し替える。古い経緯は日付付きで履歴保存。 |
| Q16 | [world-journey.js](../../game/js/world-journey.js) と world/gear/skill の各installerのMAP数・★上限 | 現行45地点/★7制約と、旧スキーマ互換の条件を分離する。MAP6〜20、Lv120の同時設計に必要な拡張性を優先し、旧試験のハードコードを本番から切り離す。 |

## 6. 実行ロードマップ（ゲームコード変更は別PR）

0. **今回**：全体分類台帳をレビュー用PRにする。本体変更/マージ/初期化なし。
1. **並行可能**：未使用候補の参照先一覧、旧検証の固定コミット化、仕様書の現行/履歴表示、旧ファイルの動的依存確認。新旧バランス計測に使うファイルは触らない。
2. **バランス調整の基準確定後**：新版保存契約を別PRで確立。現行生成と保存検証を分け、旧版移行・補償（D01〜16）を小分けに外す。セーブは新規からの前提。学習/設定/破損保護を区別する。
3. **戦闘・装備の採用値確定後**：新版スキル・装備・戦闘ルールを一本化。旧定義・生成器・テスト・世代分岐を整理。#719/#720・レベル120/★8〜12等との競合を避ける。
4. **地図・報酬確定後**：現行v4の実データを単一正本にまとめ、旧季節/地図/旧遠征生成を除去。現行45地点の生成済み編成・ルート・報酬の同等性をテストし、MAP拡張を阻害する固定制約は別判断。
5. **統合後**：現行READMEと仕様書、バランス・学習・CIの実行入口を更新。ゲームの新規作成を明示した段階で旧進行非互換化を公開する。旧セーブの自動削除を行わない設計（旧キーを新ゲームから参照しない）を第一候補とする。

### 回帰の合格条件

- 本体変更前後で公開ローダーの現行マスター内容を比較。旧マスターを除去する場合、現行選択可能なID/効果/敵/装備/報酬/マップ到達条件が変更計画に従い同じになること。
- 新規6人・現行初期ジョブ・初期装備から開始。町、装備、転職、技能、図鑑、調合、強化、エンチャント、闘技場、遠征、再開、逃亡、帰還、全滅、戦利品の確定を検証。
- 保存の失敗、破損、未来版、別タブからの上書き、報酬二重精算、旧キー再読込、新版新規開始、学習記録/設定への影響を検証。
- 実取得の自然攻略で同一seed・同じ入力と採用バランスの前後比較。旧版比較用の合成装備/旧4〜5人/旧仕様の固定試験で自然攻略や今の勝率を代用しない。
- 全体テスト、構文/ESMモジュール確認、スマホ/PCでの新規ゲームと戦闘中再読込、CIを変更PRごとに確認。ユーザー向け報告には個別ボス攻略情報を載せない。

## 7. 今回の検証と制約

- 公開ローダーによる新規6人の生成と新規遠征開始成功。旧保存の読み込み/削除は実行していない。対象は基準コミットの状態のみ。
- 基準mainのローカル選択テスト11ファイル、73件全通過（see command below）。変更後の安全性を証明するテストではない。全体回帰/全敵・全技能の実戦/CIは本実装時に実施する。
- パス・関連語・直接参照の横断検索と主要関数の読み取り、公開マスターの実測に基づく一次台帳であり、全3,501ファイルの各行を手作業で照合したものではない。動的参照、データIDの全数照合、生成器依存、最新の別PRは削除前に再点検する。
- 図鑑、スキル、ドロップ等のマスターには旧名称で現行に必要なものもある。削除候補数はファイル数ではなく台帳の項目数。

```sh
cd game
node --test tests/save.test.js tests/save-retirement-matrix.test.js tests/adventurer-rank-public-state.test.js tests/retired-quests.test.js tests/rune-retirement.test.js tests/season-calendar-retirement.test.js tests/release-profile.test.js tests/dungeon-xp-progression.test.js tests/job-arena-progression.test.js tests/weapon-mastery-retirement.test.js tests/unified-ap.test.js
# 73 tests, 73 pass, 0 fail
```

