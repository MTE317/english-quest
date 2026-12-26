# STEP8-3 verification only

See [STEP8-3.md](STEP8-3.md) for the design, results and limitations. Base is the STEP8-2 draft and its real town checkpoints. No public game files changed. Generated runners are omitted; regenerate from source patches below. Use Node 24 (memoize uses module registerHooks) and the actual current game data. No network, browser, save injection into a natural campaign or altered production entrypoint.

```sh
cd /path/to/english-quest
D=game/verification/step8-3
patch -o "$D/early-campaign.mjs" game/verification/step8-natural/campaign.mjs < "$D/early-campaign.patch"
patch -o "$D/replay-candidate.mjs" game/verification/difficulty-step5/replay-combat.mjs < "$D/replay-candidate.patch"
for spec in '317 .8 three' '811 .8 current' '811 .8 three' '317 1 three'; do
  set -- $spec
  id="$1-$2-$3"
  SEED=$1 ACCURACY=$2 REVIVE_VARIANT=$3 LAST_STAR=2 MAX_RUNS=75 BATCH_LEARNING=1 \
    STATE_FILE="/tmp/new-s83-$id.state.json" node "$D/early-campaign.mjs" > "$D/results/early-$id.jsonl"
done
node "$D/revive.mjs" > "$D/results/revive.json"
node "$D/transactions.mjs" > "$D/results/transactions.json"
node "$D/incense-reserve.mjs" > "$D/results/incense-reserve.json"
node --import "./$D/recommend-target-hook.mjs" "$D/recommend.mjs" > "$D/results/recommend.json"
MEMO=1 node --import ./game/verification/champion-arena/memoize.mjs "$D/arena.mjs" > "$D/results/arena.jsonl"
FRESH_ONLY=1 SEED_COUNT=3 node --import ./game/verification/champion-arena/memoize.mjs "$D/matched-sites.mjs" > "$D/results/matched-fresh.jsonl"
STARS=5 SEED_COUNT=2 node --import ./game/verification/champion-arena/memoize.mjs "$D/matched-sites.mjs" > "$D/results/matched-sites.jsonl"
ROAD_TUNE=1 SEED_COUNT=4 node --import ./game/verification/champion-arena/memoize.mjs "$D/matched-sites.mjs" > "$D/results/road-tuning.jsonl"
node --import ./game/verification/champion-arena/memoize.mjs "$D/boss-tuning.mjs" > "$D/results/boss-tuning.jsonl"
EXTENDED=1 node --import ./game/verification/champion-arena/memoize.mjs "$D/boss-tuning.mjs" > "$D/results/boss-extended.jsonl"
CONFIRM=1 node --import ./game/verification/champion-arena/memoize.mjs "$D/boss-tuning.mjs" > "$D/results/boss-confirm.jsonl"
node --test "$D/results.test.mjs"
```

For a fresh run, use a nonexistent state-file path or remove the previous verification state file explicitly. The actual first matched-site process ran default stars and was stopped after all 15 ★5 sites finished; the committed rows contain only ★5. Later upper stars have the full fresh-battle matrix and targeted boss comparisons. Recipe/gear hook modifications are local to verification; the public data and skill/loot functions remain unchanged. Gzipped raw results may be inspected with `gzip -dc`. The test supports either raw or gzipped logs (raw takes priority). Generated candidate files can be removed after use. Note the historical seed317 baseline comes from STEP8-2, while seed811 is a fresh paired comparison; the 30% new item was unused during the cheap-priority early campaign.
