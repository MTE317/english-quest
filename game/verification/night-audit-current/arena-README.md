# Current native arena replay audit

Run **after** the current production enemy/skill/equipment changes have converged
and current natural campaign checkpoints have been generated. This script makes
no changes to public masters or production saves. Older Dec 28 checkpoints are
not eligible; do not edit their SHA to make them pass.

```sh
BASE_SHA=<full-current-game-commit> \
ARENA_ACCURACIES=1,.9,.8 ARENA_TRIALS=3 ARENA_RETRIES=3 \
node game/verification/night-audit-current/earned-arena.mjs \
  /path/to/arena-checkpoints-tag-accuracy/ \
  /path/to/checkpoint-tag-accuracy.json > arena-current.jsonl
```

- A checkpoint must be an actual completed town campaign snapshot: source
  baseline SHA, game, saved learning entries, completed trip, positive battle
  question count, campaign accuracy and current equipment/magic-stone schemas.
  A source cannot come from another engine/master commit merely because its
  stats look plausible. The script checks the current checkout's data/game JS
  against the baseline, including working-tree changes. A later harness-only
  commit is allowed when those production paths are unchanged.
- The script selects the earliest supplied earned gate snapshot by trip. Each
  job-tier experiment independently replays prior **native** admission and
  battles on that exact source; it cannot transfer previous job grants from
  other saves. A missing prerequisite or review pool produces an unavailable
  row, not a fabricated test party. Champion tiers 1–12 use the native
  regional-clear admission test independently. The campaign itself may not use
  arenas; these are conditional replays, not a claim about earned unlock timing
  in the ongoing campaign.
- Every question uses a word ID actually admitted into the current public
  review pool from that source's learning history. Answers are deterministic
  correctness draws, not an evaluation of the quiz authoring/choice UI. Review
  history is read-only during this replay; no external learning progress or save
  is written. The native battle, current fixed gear, equipped magic-stone
  snapshot, enemy action-count pin, HP/MP recovery and costs are used.
- Reopen the saved battle and post-battle settlement checkpoints. The native
  victory settlement checks one-time job grants and champion materials/gold,
  including repeat wins. A loser/escape must preserve all prechallenge
  inventory/progression and gate state. A diagnostic question-limit timeout
  rolls back and is labeled timeout, not a native loss. Outcome-conditioned
  repeats/retries are separate rows and must not be pooled into an independent
  first-attempt win rate.
- Report each checkpoint hash, actual source/measurement accuracy, seed,
  trial/retry, arena type/rank, questions, rounds, HP/MP consumed, actions,
  equipment and inventory before/after, admission and settlement result.
  Rank/seed coverage may be sparse; absence of earned checkpoints means
  unmeasured. A few seeded runs do not establish precision win rates.
- Default attempts are three independent seeded trials at each correctness
  level, up to three attempts per trial; repeat-victory probe is conditional on
  an actual win. Job prerequisites are replayed only as needed. For a small
  diagnostic use `ARENA_ACCURACIES=1 ARENA_TRIALS=1 ARENA_RETRIES=1`.
- Smoke test only (no campaign data):
  `node --test game/tests/audit-earned-arena.test.js`.
  The explicitly synthetic fixtures set a test gate and one real reviewed
  vocabulary item, then exercise actual escape/rollback and current battle.
  The one-time reward branch gives the separate test-only party levels via
  normal growth, leaves the enemy and gear unchanged and wins through the
  real battle engine. These fixtures never enter the earned checkpoint CLI and
  are not evidence of natural difficulty.

## 夜間検証 2026-12-31〜01-01

現行の実戦AIは `step2-simulation/replay-combat.mjs` を使用する（旧 `night-audit-natural` ではなく、現行の対象指定、行動制約、実行確認を使う）。受け取った実取得checkpointに `config.engineTrees` が記録されている場合、Gitで確認した基準data/game/js treeと照合する。検証manifestにランナーと現行AIのハッシュ、各観測に戦闘HP/MP消費・道具・与被ダメージを追加。

実取得チェックポイント・今回の戦闘記録・検証結果は [NIGHT-20261231-ARENA.md](NIGHT-20261231-ARENA.md) を参照。本番コード・ゲームデータには変更なし。最新の並行UI変更後のセーブであると仮定しないこと。
