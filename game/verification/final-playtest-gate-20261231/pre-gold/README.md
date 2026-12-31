# 先行自然進行（ゴールド改定前）

基準は `20e897d16a0cf043046c697f3b5140d2d661696d`。新規セーブ・実際の報酬/資産、初期6職、学習日誌なし。FOCUS=noneを明示して旧選択を使わない。現行の変化したAP・抽選・技能・素材を素早く通しで確認するための短期回帰。旧長期検証#1039–1041をやり直す目的ではない。seed、正答率、方策、任意戦・効果利用が異なるため、プレイヤー方策間の因果的な勝率比較ではない。

リポジトリ直下、検証当時のSHAのcheckoutで実行。出力用ディレクトリを新規作成して OUT に設定。

```sh
OUT=/tmp/eq-final-playtest
mkdir -p "$OUT"
for row in 'advanced 1 a 70 standard safe' 'standard .9 b 40 none skip' 'beginner .8 c 25 none skip'; do
 read -r profile accuracy seed n effects bounty <<< "$row"
 env PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1 BASE_SHA=$(git rev-parse HEAD) \
   PROFILE="$profile" MAX_TRIPS="$n" STOP_TARGET=map20-main FOCUS=none \
   EFFECTS="$effects" BOUNTY_POLICY="$bounty" \
   CHECKPOINT="$OUT/$profile-checkpoint.json" ARENA_CHECKPOINT_DIR="$OUT/$profile-arena" \
   node game/verification/magic-b7/campaign.mjs "$accuracy" "$seed" > "$OUT/$profile.jsonl"
done
env BASE_SHA=$(git rev-parse HEAD) ARENA_ACCURACIES=1 ARENA_TRIALS=1 ARENA_RETRIES=1 \
  node game/verification/night-audit-current/earned-arena.mjs "$OUT/advanced-arena" > "$OUT/arena.jsonl"
```

gzipの生データは各遠征・最後のsummaryを保持。実行結果は上限で打ち切る。参考になるが全編攻略時間の推定・最終バランス確定ではない。実取得checkpointのゲーム進行のみを使い、ユーザーの実セーブは一切変更しない。
