# 夜間戦闘監査：2026-12-31（STEP2/6）

基準 main `a8309361e37299a4c74291ee0f1c88b30c677f30`。#1080 の台帳と検証コードを再利用し、以降の公開マスターで再測定した。本番変更は新規直接魔法1件の鎌術補助漏れ修正のみ。以下は合法装着と本番リゾルバーで作る合成状態で、実取得による自然進行、戦闘勝率、攻略方針の評価ではない。

## 確定バグ・修正

魔女の追加された直接氷魔法 V2-witch-A91 が鎌術補助の対象一覧にない。承認済み `docs/design/equipment-magic-stones-20261229/weapon-base.md` は魔女・死霊術師の直接攻撃魔法では鎌術威力を個別に適用、回復・物理鎌技は除外する。旧一覧へ追加し、使い魔の指図は従来通り除外。

| seed | 修正前 +0 / +3 | 修正後 +0 / +3 |
|---:|---:|---:|
| 110 | 465 / 465 | 574 / 604 |
| 111 | 0 / 0 | 0 / 0 |
| 112 | 452 / 452 | 559 / 588 |
| 113 | 449 / 449 | 555 / 583 |
| 114 | 463 / 463 | 572 / 602 |
| 115 | 469 / 469 | 580 / 610 |

Lv35・★3鎌、正答・RES0の合成敵。術威力59/75が修正前0/0、修正後59/75。新規テストの修正前2/2失敗→修正後2/2成功、関連テスト計18/18成功。鎌の数値・スキル倍率・属性・命中は変更しない。

## 未観測技能の追試

旧 #1080 は350パッシブ中303 IDで端点の実効果を観測。51 ID（端点の一方以上が未観測）をコンテキスト5/6、各ランク最大6 seedで実行、98端点×2、449+371 seed試行。さらに盾・弓命中・出血時与ダメージ・回避反撃・複合属性短剣を用い5 ID×2端点×32同一seedペアを測定した。

第一追試直後の累計は331/350 ID（+28）、両端点330/350（+31）、648/684端点（+58）。この段階の未観測は19 ID＋片端点1 ID。観測＝実行時に少なくとも1つの結果差が確認できたことであり、全効果/全条件/中間レベルの保証ではない。以前確認済み303件の完全再検証ではない。

要判断（修正なし）：V2-spellblade-P06 は武器本体と固定技の属性が一致した部分の強化。現行固定武器817種に炎・氷・雷の本体属性は0。魔法剣士自身の固定属性技 A09 の属性とは一致せず、同職だけでは発動機会が乏しい。他職の固定物理属性技の継承で実際に発動する（後述）。追加属性を対象にする仕様変更は行わない。P07 は合法な複合短剣で32/32対比較にて効果を確認した。

## 敵行動

既存の通常6巡セットで698/698種・452編成、14,098問・8,280行動通知、拒否/例外0。条件付き優先度fixture 267件中213技名実行・54未観測・例外0と前回と一致。第一追試では残54について、敵AIの優先順位や使用条件を変更せず、生存側HP補充をした18巡の合成戦闘を38編成、さらに敵初期HP35%を加え30編成（合計6,636問、3,616行動通知、例外・行動拒否0）。追加31技名を通知まで確認、この段階で残23。技名通知は命中や効果成功の証明とは異なる。合成HP補充は勝率・消耗の検証には使用しない。

## 極端条件

Lv120、★12コモン剣、装着5点の合法な魔石構成。32同一seed×4構成×2会心条件=256攻撃、無効12件、別途個別上限境界。全構成の乱数消費一致、異常値・MP過剰回復なし。会心は高率の合成バフでも26/32実発動（強制会心ではない）。

| 条件 | なし合計 | 火力加算集中 | 貫通集中 | 会心/貫通混合 |
|---|---:|---:|---:|---:|
| 通常会心 | 24554 | 45420 (1.850x) | 44352 (1.806x) | 41867 (1.705x) |
| 高会心合成 | 32988 | 61028 (1.850x) | 59592 (1.806x) | 61658 (1.869x) |

#1067 は直接加算35%・最終1.5倍だけを撤廃、物理貫通70%、魔法貫通90%、会心倍率3倍は維持。個別上限・元々上限超の固有効果を弱めない処理・属性無効12/12ゼロを確認。実際の全ビルド最大値や勝率は断定しない。

現行の遠征MP予算364、残37の合成境界で魔力の手配を使用。計37生成のみ、石なし/あり消費23/17。JSON保存再開後の二度目は両条件とも拒否し、MP・予算残高変化なし。既存魔石・MP制約・回復・護衛・反撃・ジャンプ着地・自動追加効果・攻撃ログの関連102テスト全成功。全組合せの無限行動や自然進行の継戦能力まで証明するものではない。

## 再実行

リポジトリルート。出力の詳しい敵名・技名は開発者向け。

```sh
node --test game/tests/scythe-direct-magic-regression.test.js game/tests/fixed-equipment-battle.test.js game/tests/fixed-equipment-battle-live.test.js game/tests/new-skill-magic-stone-guards.test.js
node --test game/tests/magic-stone-combat.test.js game/tests/magic-stone-combat-live.test.js game/tests/magic-stone-support-live.test.js game/tests/phase-b-stone-special.test.js game/tests/battle-mp-budget.test.js game/tests/player-reactions.test.js game/tests/fixed-public-battle-calculation.test.js game/tests/player-attack-miss-log.test.js game/tests/job-expansion.test.js
node game/verification/night-battle-audit/targeted-passives.mjs
node game/verification/night-battle-audit/chain-passives.mjs
node game/verification/night-battle-audit/status-passives.mjs
python game/verification/night-battle-audit/summarize.py
node game/verification/night-battle-audit/extreme-stones.mjs
node game/verification/night-battle-audit/resource-boundary.mjs
# 前回の未観測端点のあるIDだけを対象にする
IDS=$(python -c 'import csv,collections;r=collections.defaultdict(list);[(r[x["skill_id"]].append(x["observed_any_effect"]=="True")) for x in csv.DictReader(open("game/verification/player-description-audit/skill-endpoints.csv")) if x["type"]=="passive"];print(",".join(i for i,v in r.items() if not all(v)))')
for context in 5 6; do
  EQ13_EXPECTED_SKILL_COUNT=895 EQ13_PASSIVE_CONTEXTS=$context EQ13_SEED_LIMIT=6 EQ13_SKILL_IDS="$IDS" EQ13_OUT=/tmp/night-passive-$context.jsonl node game/verification/battle-phase-b-skills/skill-probe-fixed-base.mjs
done
# 敵通常＋条件付き測定（旧手順）
DIR=/tmp/night-enemies
mkdir -p "$DIR"
CATALOG_ONLY=1 node game/verification/enemy-description-audit/current-public.mjs > "$DIR/catalog.jsonl"
node game/verification/enemy-description-audit/current-public.mjs > "$DIR/smoke.jsonl"
python3 game/verification/enemy-description-audit/unobserved.py "$DIR/catalog.jsonl" "$DIR/smoke.jsonl" > "$DIR/unobserved.json"
CONDITIONAL_FILE="$DIR/unobserved.json" node game/verification/enemy-description-audit/current-public.mjs > "$DIR/conditional.jsonl"
# 追加観測（原則、実戦頻度とは区別）
IDS=$(python -c 'import json,sys;print(" ".join(sorted({r["id"] for r in map(json.loads,open(sys.argv[1])) if r.get("outcome")=="unresolved"})))' "$DIR/conditional.jsonl")
ENEMY_AUDIT_ROUNDS=18 ENEMY_AUDIT_REFILL=1 ENEMY_AUDIT_SEED=198100 node game/verification/enemy-description-audit/current-public.mjs $IDS > "$DIR/extended.jsonl"
IDS=$(python -c 'import json,sys;u={(r["id"],r["name"]) for r in map(json.loads,open(sys.argv[1])) if r.get("outcome")=="unresolved"};s={(i,n) for r in map(json.loads,open(sys.argv[2])) if r["type"]=="formation" for i,a in r["actions"].items() for n in a};print(" ".join(sorted({i for i,n in u-s})))' "$DIR/conditional.jsonl" "$DIR/extended.jsonl")
ENEMY_AUDIT_ROUNDS=18 ENEMY_AUDIT_REFILL=1 ENEMY_AUDIT_ENEMY_HP_PCT=35 ENEMY_AUDIT_SEED=301221 node game/verification/enemy-description-audit/current-public.mjs $IDS > "$DIR/extended-lowhp.jsonl"
```

`summary.json`、`passive-endpoints.csv`、`enemy-followup.csv` は集計・残存台帳。`raw/*.jsonl.gz` は測定生データ、`raw/sha256.json` は展開後のハッシュ。既定6巡・通常の敵AIは変更なし。CIおよび公開反映はPRの状態で管理する。mainへ自動マージしない。

## 追加の条件専用追試（最終集計）

旧資料から引き継いだ残りの技能を意図的に起動し、さらに10 ID/18端点で複数行動・継承を観測（160 seed対）。確率依存の残10 IDは19端点×64 seed対=1,216対で、すべてに肯定方向の差あり、逆方向の差0。両者とも例外0。既存台帳との累積 **350/350 パッシブID、684/684端点** となった。アクティブ495件・奥義50件は#1080の既観測結果を再利用する。全895技能に少なくとも1つの実効果観測根拠があるが、前回の全技能を最新版で再度全ランク・全効果・全状態条件下で検証した意味ではない。

V2-spellblade-P06 は実際に戦士の固定斬撃技を習得し、魔法剣士へ転職して剣装備・技能継承の本番経路で発動を確認。同一seed例Lv1 411→494、Lv5 411→535。完全な死にスキルではなく、同職内の組合せが乏しい設計課題として扱う。

敵の残23について初期沈黙を与えた10巡と、敵初期HP50%＋味方初期呪いの10巡を追加（34編成、1,918問、1,084敵行動、例外・拒否0）。追加3技名で、合計54から34技名を追加観測、**残20**。全追加102編成、8,554問、4,700行動通知。再現するには、35%低HP追試終了後の残敵IDを抽出し、

```sh
IDS=$(python -c 'import json,sys;u={(r["id"],r["name"]) for r in map(json.loads,open(sys.argv[1])) if r.get("outcome")=="unresolved"};s={(i,n) for p in sys.argv[2:] for r in map(json.loads,open(p)) if r["type"]=="formation" for i,a in r["actions"].items() for n in a};print(" ".join(sorted({i for i,n in u-s})))' "$DIR/conditional.jsonl" "$DIR/extended.jsonl" "$DIR/extended-lowhp.jsonl")
ENEMY_AUDIT_ROUNDS=10 ENEMY_AUDIT_REFILL=1 ENEMY_AUDIT_ENEMY_STATUS=silence ENEMY_AUDIT_SEED=430112 node game/verification/enemy-description-audit/current-public.mjs $IDS > "$DIR/extended-silence.jsonl"
ENEMY_AUDIT_ROUNDS=10 ENEMY_AUDIT_REFILL=1 ENEMY_AUDIT_ENEMY_HP_PCT=50 ENEMY_AUDIT_ALLY_STATUS=curse ENEMY_AUDIT_SEED=530114 node game/verification/enemy-description-audit/current-public.mjs $IDS > "$DIR/extended-curse.jsonl"
```
合成状態は通常のゲーム体験の代用ではなく、指定の状態に対する実戦エンジンの応答だけを確認する。観測できなかった20件を不具合と断定しない。
