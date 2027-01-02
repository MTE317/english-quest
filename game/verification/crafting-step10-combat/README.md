# STEP10 戦闘・自然進行検証（公開前／ネタバレ注意）
 
検証用コードのみ。旧公開版の品質0と制作方式の固定基礎値を、同じ装備ID・6人・Lv・AP予算・戦闘/遠征seed・19個持込（HP5/MP7/治療3/蘇生3/その他1）・魔石なしで比較。前検証の装備IDを再利用し、現行の装備条件・重量・容量・UIDを毎回検証する。旧/新の価格・抽選・成長仕様は実装のまま。各地点の実配置の最高Lv（通常プールと固定戦）を基準とし、上限Lv120、装備必要Lv未満を避ける。合成装備・十分な資金・当該地点の解放を与えた比較であり自然取得した編成ではない。実際の出発、敵抽選、戦闘、HP/MP/消耗品の継続、帰還・全滅精算を使用し、勝敗を固定しない。
 
```sh
# 123地点。標準80%。各shardで同条件旧/新1本、必要に応じTRIALS=2以上。
mkdir -p /tmp/craft-combat
for i in 0 1 2; do
  SHARD=$i/3 TRIALS=1 RATES=0.8 OUT=/tmp/craft-combat/routes-80-$i.jsonl \
  node --import ./game/verification/champion-arena/memoize.mjs game/verification/crafting-step10-combat/routes.mjs &
done
wait
# 追加独立seed・正答率感度
SEED=20270103 TRIALS=1 RATES=0.95 STARS=1,4,7,12 OUT=/tmp/craft-combat/sensitivity.jsonl \
  node --import ./game/verification/champion-arena/memoize.mjs game/verification/crafting-step10-combat/routes.mjs
 
# 新規セーブから。実際の稼ぎと制作だけ。初期6人。標準と95%感度、
# PREFERENCE=stone では魔石を最初に制作する（可能な範囲）。
for seed in 20270102 20270103; do
  SEED=$seed TRIPS=60 ACCURACY=0.8 OUT=/tmp/craft-combat/natural-$seed.jsonl \
  node --import ./game/verification/champion-arena/memoize.mjs game/verification/crafting-step10-combat/natural.mjs &
done
wait
ACCURACY=0.95 SEED=20270104 PROFILE=advanced PREFERENCE=stone TRIPS=60 OUT=/tmp/craft-combat/natural-95.jsonl \
  node --import ./game/verification/champion-arena/memoize.mjs game/verification/crafting-step10-combat/natural.mjs
node game/verification/crafting-step10-combat/summarize.mjs /tmp/craft-combat/*.jsonl > /tmp/craft-combat/summary.json
```
 
検証対象コードのSHAおよびスクリプトハッシュを行ごとに記録。別コード・別設定・別seedを混ぜず、別ファイル／別checkpointを使用。自然進行はチェックポイントと同一ログを保持すれば `TRIPS` の増加で継続可能。timeoutで止まった試行は途中結果のままにし、完走としない。学習記録・学習報酬・実ブラウザは別検証であり、ここは回答正誤を同一seedで決める実戦エンジン（学習報酬倍率は基準）比較。購入、装備と魔石の制作・装備、育成、持込、遠征、回復、帰還・損失を実公開APIのテスト用MemoryStorage内で処理。本番データにアクセスしない。
 
自然方策：初期6職、持っている合法上位★装備を優先。町の正規見積と制作トランザクションを使い、初期武器種維持・重量・財産の一部を補給用に確保。上位★または空き枠への更新を優先し、同★性能の完璧な組合せ探索はしない。必要素材の不足で作れない場合は実際に攻略で集める。正規魔石は一遠征前に最大1個。実装済み戦利品探索・発見増加の見積で払える場合のみ選択し、保護を尊重。ルート選択は既知・解放済み地点と表示Lv、敗北履歴を参照する単純な方策で、最適プレイ・全ダンジョン踏破保証ではない。
 
集計：各★・同じ条件の実遠征試行。地点ごとの踏破率の等重み平均と中央値を区別、戦闘勝率は道中到達時の条件付き結果。巡数・出題数・HP/MP消耗・KO等は実遠征ごとの平均、中央値（偶数標本は中2値の平均）、P90（nearest-rank）を保存。装備充足は武器・頭・胴・腕・マント・装飾2枠×6人＝42枠（盾/副手は任意・両手武器と両立しないため除く）に対して、到達★以上を装備した割合。合成固定装備とは別に自然進行の訪問数1/3/5/10/20の到達済み記録のみ出す。有限試行は信頼区間の狭い勝率推定ではなくスクリーニング。追加独立seed・条件で確認されていないものは未達・未確認として扱う。

長期系列: `ACCURACY=0.8 PROFILE=advanced PREFERENCE=gear SEED=20270105 TRIPS=1200 MAX_WALL_MS=1800000 OUT=/tmp/craft-combat/natural-long.jsonl node --import ./game/verification/champion-arena/memoize.mjs game/verification/crafting-step10-combat/natural.mjs`（最大1200遠征、30分の安全な区切りでcheckpoint継続可能、100遠征成長/装備★/地域/解放の進展なし＋50戦闘遠征連続XP0の場合に停止）。完走を保証しない。終了事由を `.status.json` に保存。保存済み★6/11の旧参照武器各1個が★1のままであったため、同系統・同重量・正しい★の現行2モデルに置換した（両比較群を揃え、同★・重量・装備条件assertを維持）。
