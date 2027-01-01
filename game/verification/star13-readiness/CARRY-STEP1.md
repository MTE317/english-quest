# ★1〜3テストプレイ前調整 STEP1 — 持ち込み制限対応

本番のゲームデータ・敵能力・報酬・道具上限を変更しない。基準 main: `7e46d5560f79006a7930ad7df500403f71d165b4`（#1110統合）。旧シミュレーションの勝率を新仕様の実測結果として再利用しない。

## 共通検証条件

| profile | HP | MP | 状態異常 | 蘇生 | その他 | 合計 |
|---|---:|---:|---:|---:|---:|---:|
| light | 3 | 3 | 1 | 1 | 1 | 9 |
| standard | 5 | 7 | 3 | 3 | 1 | 19 |
| full | 6 | 8 | 2 | 3 | 1 | 20 |
| status | 4 | 7 | 5 | 3 | 1 | 20 |

本番の共通分類・上限 API を使う。種類・品質・全体回復を合算。カテゴリー別上限はなく、合計20個のみを制限する。回復品は対象★以下の店売り単体固定回復品から効果量最大、状態異常薬は複数用途を分散、★3では複数状態対応品を選択する。その他1枠は遠征では帰還の羽、闘技場は看破の札（AIが常に使うという保証はない）。shopRank は比較用の選定ルールであり、本番の販売解放条件ではない。標準19個は事前に承認した検証用条件であり、ゲームUIの初回目安（20個）とは区別する。

- 単戦：合法な固定fixture。毎戦出発時相当の道具残数に限定。道具の使用前後を照合するが、連戦・本番セーブ精算の代用ではない。
- 遠征：指定 kit を実際の店で購入して `startRun(...itemCarrySelection)` へ渡す。旧自動選択による黙った上限切り詰めを排除。各戦開始/終了残数、戦闘/戦闘外消費、全滅直前の残量を記録する。
- 闘技場：旧検証の直接 `enterDungeon` は持ち込み初期化を欠いていた。本番ページと同じ `validateCarrySelection` / `initializeItemCarry` を使用。帰還の羽を拒否、保存再開でも残数維持、勝利は町の予備在庫を戻し消費分だけ減る、敗退・逃走は挑戦前の在庫に戻る。敗退時の道具消費は戦闘負担であり、町の損失とは別。
- 自然進行：実取得資金・在庫に限定。名前付きprofileでは方策の補給予算内で不足品のみ購入し、足りない数も別記録。従来の方策（profile未指定）も本番の自動選択を明示実行して残数を照合する。自然進行では目標19個が常に揃うとは仮定しない。
- 共通台帳：初期数、分類・合計、残数、消費、使い切った初期保有分類、取得不能な不足分。初期－残数＝消費を照合し、超過・補充・未持込消費はエラー。歴史的な記録と新しい持ち込み契約の記録を混在させない。

## STEP2〜6用の入口

```sh
# STEP1 動作確認（代表3地点×4条件、勝率の精密推定ではない）
node game/verification/star13-readiness/carry-smoke.mjs > /tmp/eq-carry-smoke.jsonl
node --test game/tests/star13-carry-profiles.test.js game/tests/audit-earned-arena.test.js game/tests/nightly-expeditions.test.js game/tests/item-carry.test.js game/tests/public-campaign-policy.test.js

# STEP2 全地点の単戦：1試行は例。必要な試行数は別途決める。
node game/verification/nightly-20261231/suite.mjs battle --out /tmp/eq-star13-single --stars 1,2,3 --runs 1 --accuracy .8 --scope all --quality 0 --stones none --carry-profile standard

# STEP3 連戦（各profile別ファイル・同じseed）
node game/verification/nightly-20261231/expeditions.mjs --stars 1,2,3 --runs 1 --seed 791231 --accuracy .8 --quality 0 --stones none --carry-profile standard --out /tmp/eq-star13-route.jsonl

# STEP4 実取得の最初のゲートセーブからの闘技場。
# 人工データで前階級勝利・素材・学習済み問題を付与しない。対象rankに到達しない場合は未測定。
BASE_SHA=$(git rev-parse HEAD) ARENA_MAX_RANK=3 ARENA_CARRY_PROFILE=standard ARENA_ACCURACIES=.8,.9,1 ARENA_TRIALS=2 ARENA_RETRIES=1 node game/verification/night-audit-current/earned-arena.mjs /tmp/eq-star13-gates

# STEP6 新規開始から実取得進行（上限遠征数は例）
PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1 CARRY_PROFILE=standard MAX_TRIPS=220 ROUTE_CAP=3 STOP_TARGET=first-regional-3 ARENA_CHECKPOINT_DIR=/tmp/eq-star13-gates CHECKPOINT=/tmp/eq-star13-campaign.json node game/verification/magic-b7/campaign.mjs .8 carry-step1
```

名前付きprofileと明示キットは併用不可。環境変数・出力先・seed・Git treeを混在させず、未終了時はtimeoutとして扱う。闘技場profileの購入は各挑戦の前に実残金の50%以内で行う。これは検証方策の仮定であり、購入自体は挑戦前の町取引として敗退時に巻き戻さない。

これらの勝率判断、敵数値・闘技場難度調整、魔石供給の校正は後続STEPで行う。#1107（強敵STEP10）が基準mainに未統合なら先に競合解消・統合を確認し、変更後のmainから新規計測する。
