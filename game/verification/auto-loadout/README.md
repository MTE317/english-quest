# おまかせ装備・魔石再設計 Phase F（検証専用）

## 設計

基準は #996 統合直後、main `6ec9204a6fbbe004a0498bd195995d2203d71d43`。固定装備・公開敵・魔石を用いる。現行旧推薦のみ別基準checkoutの `character.equipRecommended` を参照できるようにし、戦闘エンジン、マスターデータ、行動方針は同一に固定。測定スクリプトは本番ゲームを変更しない。

- 各★のLv=10×★−5、AP=250×★。全50職を役割別の標準6人の1枠に置き換える。調査対象以外の5人は不変。技能は現行のAP・装着条件を遵守して習得。
- 装備候補は現行固定装備カタログから合法な必要Lvでmintした**人工的な所持品**。自然取得ではない。焦点キャラは前★+0（★1は★1）から開始。魔石も所持品の試験fixtureで、制作やドロップの収支・入手可能性を確認したものではない。
- 全50職が使えるように制御したfixtureを使う。闘技場による自然解放前の職は `legalJobAt=false` とし、実攻略の可否とは区別。trueも自然取得済みを意味しない。
- 在庫：sparse=8装備/0魔石、standard=24/12、rich=72/48、large=300/240。初期装着魔石を別に1個持つ場合がある。候補には武器グループ違い・同名異品質も含む。装備固定ありでは胴、魔石固定ありでは初期装着石のUIDを固定する。魔石の種族情報は未知のまま。
- 旧：既存装備推薦（魔石維持）、新：新しい同時推薦、広探索：同一評価式の候補幅を拡大した高精度代理。広探索は**人間の最適化、厳密全探索、戦闘上の最適解の証明ではない**。旧の魔石モードは変更なし。装備・魔石単独の比較は MODE で選択可能。
- 全体の資産、他メンバー、Lv、習得、選択済み技能、敵編成、シードを一致させる。推薦純粋性、装備UID・魔石UID保存、装備必要Lv・重量・合法性、固定枠を検査。戦闘ごとに全員満タンで開始し、自然遠征や連戦を測るものではない。★差やクイズ正答率は現行エンジン任せ。戦闘用と答案用乱数は独立。分岐後の乱数消費順までは一致しない。
- カテゴリごとに各★の代表実編成を1つ抽出。存在しない分類は未測定とし、敵IDは開発者向けの生データのみに保存。1, 0.9, 0.8の答案正答確率、標準AI、300問打ち切り。戦術専用技能の入力が必要な一部はこのAIが選ばない。個別ジョブの最適戦術を証明しない。
- 推薦代理評価と実戦は別集計。scoreRatioは同一評価式の新／広探索であり**勝率や戦闘性能85〜90%を示さない**。旧と新は実戦のみで性能の差を判断できる。評価式が同じ場合でも広探索が必ず優越するとは限らない。新／旧／広がすべて揃うケースのみ戦闘集計する。
- 被ダメージと与ダメージは実戦の表示イベント由来（オーバーキルを含み得る）。HP/MP消費は処理境界での減少量。healingObservedは味方入力直前→解決直後のHP純増で、敵ターン回復と処理内の相殺を含まない下限的参考値。statusEntersは敵側の新規状態エントリ件数、試行の分母がないため成功**率**ではない。実行エラーやtimeoutを勝利に数えない。
- 速度はこのNode環境の壁時計（デスクトップ、スマホ実機とは異なる）。並行CPU負荷の影響、JIT、GCの制約がある。統計区間はWilson 95%で、同一編成・近接シード反復の独立性は限定的。

## 再現

```sh
# 事前: 最新mainのベース checkoutと新推薦コードのcheckoutを用意。
# base側から実行する時は SOLVER で新ソルバの絶対パスを指定。
dir=game/verification/auto-loadout
base=/path/to/base/game/js/character.js
solver=/path/to/new/game/js/auto-loadout.js
VARIANTS=old OLD_CHARACTER=$base OUT=old-all.jsonl node $dir/measure.mjs $(seq 1 12)
VARIANTS=new,wide SOLVER=$solver OUT=new-all.jsonl node $dir/measure.mjs $(seq 1 12)
# 代表6職×★×3正答率×各敵分類、同一fixture構築
jobs=warrior,knight,thief,white_mage,bard,black_mage
VARIANTS=old OLD_CHARACTER=$base JOBS=$jobs BATTLES=1 OUT=old-battle.jsonl node $dir/measure.mjs $(seq 1 12)
VARIANTS=new,wide SOLVER=$solver JOBS=$jobs BATTLES=1 OUT=new-battle.jsonl node $dir/measure.mjs $(seq 1 12)
# 倉庫負荷モード別
for mode in equipment stones both; do
  VARIANTS=new,wide MODE=$mode SOLVER=$solver JOBS=warrior,white_mage INVENTORIES=sparse,standard,rich,large LOCKS=0,1 OUT=load-$mode.jsonl node $dir/measure.mjs 1 6 12
done
python $dir/summarize.py summary/all old-all.jsonl new-all.jsonl
python $dir/summarize.py summary/battle old-battle.jsonl new-battle.jsonl
python $dir/summarize.py summary/load load-equipment.jsonl load-stones.jsonl load-both.jsonl
```

出力は追記式。再実行は新しいファイルを使用すること。通常スモークを先に行い、仮想所持品の全50職・全★代理比較、代表戦、追加負荷の順に進める。追加のSALT、DRAWS、ACCURACIESで独立試行を増やせる。全条件の直積、スマホ実機時間、自然入手・連戦、全スキル固有戦術を含む比較は測定していない。

追加の厳密比較：

```sh
# 小さい装備在庫で全合法組合せ（候補UID単位）、および固定装備で石の部分集合全探索。
# EVALUATOR は SOLVER と同じ凍結バージョンのファイルを参照する。
EVALUATOR=/path/to/new/game/js/recommendation-evaluator.js
MODE=equipment VARIANTS=new,wide,exact SOLVER=$solver EVALUATOR=$EVALUATOR JOBS=warrior,white_mage INVENTORIES=sparse OUT=exact-gear.jsonl node $dir/measure.mjs 1 6 12
MODE=stones VARIANTS=new,wide,exact SOLVER=$solver EVALUATOR=$EVALUATOR JOBS=warrior INVENTORIES=standard OUT=exact-stones.jsonl node $dir/measure.mjs 1 6 12
# 勝率の天井効果を緩和する低育成fixture。基準Lv=10×★−9、AP=40×★、他5人は前★装備。
PRESSURE=1 SALT=22111 VARIANTS=old,new,wide SOLVER=$solver JOBS=warrior BATTLES=1 ACCURACIES=.8 OUT=pressure.jsonl node $dir/measure.mjs 1 6 12
```

厳密探索の対象は、装備在庫8個（魔石なし）または固定装備と石在庫最大13個に限る。保護技能が使え、必要Lv・重量・UID・同系列装飾品・石の容量等が合法な構成で、未使用だった同職技能の回復数を優先し、同じ代理評価式を最大化する。完全な戦闘戦術探索ではない。プレイヤーの通常UIに適用する探索ではない。

候補B（候補Aから高速化した探索）を、Aと異なる凍結版としてハッシュ・別生データで管理する。Bは SOLVER=/path/to/B/game/js/auto-loadout.js として VARIANTS=new だけ再計算。compare_candidates.py --a A.jsonl --b B.jsonl は同条件のA/Bのみペア化する。既に所有するグループ専用魔石を維持した更新の別検証は ATTACHED_STONE=1（同グループ武器候補を1つ保証、初期装着専用石を実際に保持）で行う。標準fixtureは在庫に石はあるが装着石がない状態での比較で、既存石ロックを証明しない。装備固定と魔石固定の効果はこの別fixtureで確認する。
