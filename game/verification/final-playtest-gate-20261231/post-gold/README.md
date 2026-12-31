# STEP6 ゴールド正式実装後の最終確認

ベース: `ffa5ca84d8ddba78a18f45ae040733247cd1e606`（#1056統合後）。後続の闘技場ゲート統合 `94295ca3d523f377666f3bd31cd097562bd309b9` の2遠征再確認は別ファイル。

前回のゴールド改定前記録と同じ方策とseedにして短く比較する。正答率、方策間の因果的比較・上位自然攻略の検証ではない。人工条件は条件付き踏破精算のみとし、自然進行・素材売却診断には実取得の合成プレイヤーセーブを用いた。実利用者のセーブにアクセスしない。

```sh
# #1056統合コミットを checkout したリポジトリのルートで
OUT=/tmp/eq-post-gold
mkdir -p "$OUT"
for row in 'standard .9 b 40 none skip' 'advanced 1 a 15 standard safe'; do
 read -r profile accuracy seed n effects bounty <<< "$row"
 env PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1 BASE_SHA=$(git rev-parse HEAD) \
   PROFILE="$profile" MAX_TRIPS="$n" STOP_TARGET=map20-main FOCUS=none \
   EFFECTS="$effects" BOUNTY_POLICY="$bounty" \
   CHECKPOINT="$OUT/$profile-checkpoint.json" ARENA_CHECKPOINT_DIR="$OUT/$profile-arena" \
   node game/verification/magic-b7/campaign.mjs "$accuracy" "$seed" > "$OUT/$profile.jsonl"
done
SAMPLES=1 FIRSTS=repeat FOCUS=none EFFECT_PROFILE=none SALES=.3,.7 \
 node game/verification/magic-b7/settle.mjs > "$OUT/conditional.jsonl"
node --test game/tests/{public-gold-economy,fixed-equipment-economy-live,magic-stone-economy-live,adventure-v4-payments-rewards,fixed-public-rewards,public-campaign-policy,guild-habitat-rewards,study-journal}.test.js
# 採取済み30遠征checkpointの再現（金額・セーブ整合性の独立分岐）
gzip -dc game/verification/final-playtest-gate-20261231/post-gold/sale-probe-checkpoint.json.gz > "$OUT/sale-probe-checkpoint.json"
node game/verification/final-playtest-gate-20261231/post-gold/sale-craft-probe.mjs "$OUT/sale-probe-checkpoint.json"
# #1055統合後94295caで下記の短い再確認を別出力
env PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1 BASE_SHA=$(git rev-parse HEAD) \
 PROFILE=standard MAX_TRIPS=2 STOP_TARGET=map20-main FOCUS=none EFFECTS=none BOUNTY_POLICY=skip \
 node game/verification/magic-b7/campaign.mjs .9 b > "$OUT/latest-smoke.jsonl"
node --test game/tests/{public-gold-economy,inheritance-trial,job-arena-v2-combat,champion-arena}.test.js
```

魔石制作の意図的分岐は在庫の余剰だけを売り、制作後のG・素材・装着状態がリロード後も一致するかを検証。自然シリーズの値には加算しない。
