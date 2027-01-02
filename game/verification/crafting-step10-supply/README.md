# STEP10: material supply and economy, conditional native settlement

**Draft verification only. Do not merge/publish.** The runner intentionally
loads the four crafting opt-in flags; normal public data and real saves are
never read or changed. Preliminary source is PR #1137 head
`80fbf186ee7a6059188daa878e3d0ea422d20d5c`. Re-run on final STEP9-10 head
before interpreting results as integrated system evidence.

## What this measures

- All 123 non-pending sites, stars 1–12, repeated successful clear at each site
  independently. Every site starts at the actual starter gold, actual starter
  six-person party, no earned materials, no injected equipment. Site discovery
  and recipe progress are deliberately granted for this **conditional** fixture.
- Actual `GameSession`, `startRun`, `startNextBattle`, `afterBattle`,
  `flushPendingLoot`, `returnToTown` APIs. Enemy HP is set to zero and the
  battle outcome forced to win; every encountered bounty is challenged by
  default. The actual battle-settlement, material and gold logic runs, including
  first-clear rewards once. No questions, combat item purchases, survival,
  tactical wins, natural progression access or true win-rate claims.
- Paired independent seeds. Ordinary-target baseline/no-search and surplus-only
  search arms. The latter buys search only with the actual available stock
  using the production reserve allocator. A separate protected-target arm
  prioritizes a target requiring local rare material, when such a visible
  option exists. No crafting is executed in this supply runner: it supplies
  exact receipt and consumption streams for the independent crafting allocator.
- Every expedition checks actual stock and gold ledger reconciliation and no
  direct gear reward. Every paid search checks baseline and target reserves.
  A separate sale branch on a disposable copy executes actual material sale
  transactions, keeps four units of each sellable stock plus one selected
  recipe's requirements, and leaves main stock unmodified. Sale revenue is
  not added to the primary stock/G stream.
- Checkpoints 1, 3, 5, 10, 20. Raw per-expedition rows contain seed and material
  IDs (developer-only evidence; spoiler-free aggregate report intentionally
  omits names). Summary sampling unit is site × independent series at each
  checkpoint, equally weighted, not per-battle or encounter-weighted. Median is
  conventional sample median; P90 nearest rank. Two independent samples per
  site are preliminary; use pooled star distributions or more trials for a
  statistical decision.

## Reproduce

Commands from repository root, Node 22+ and Python 3, no network dependencies
when checkout available:

```bash
mkdir -p /tmp/craft-supply /tmp/craft-protected
for shard in 0 1 2 3; do
  node game/verification/crafting-step10-supply/measure.mjs --trials 2 \
    --shard "$shard/4" --out "/tmp/craft-supply/$shard.jsonl" &
done
wait
for shard in 0 1; do
  node game/verification/crafting-step10-supply/measure.mjs --trials 1 \
    --arms search --target protected --shard "$shard/2" \
    --out "/tmp/craft-protected/$shard.jsonl" &
done
wait
python game/verification/crafting-step10-supply/summarize.py \
  --out /tmp/craft-supply-summary /tmp/craft-supply/*.jsonl /tmp/craft-protected/*.jsonl
```

Extend trials with `--offset 2 --trials 2` (independent sequences), `--trips N`,
`--stars 1,2,...`, `--site internal-id` or compare `--bounty skip`. Each
output is incremental JSONL, with a completion row. Summary rejects incomplete
streams unless explicitly requested with `--allow-incomplete`. Source SHA and
flags in every shard metadata. Wall-time values (ms) are diagnostics, not
expected to be identical across reruns. For reproducibility compare records
excluding such timings and metadata SHA.

```bash
node game/verification/crafting-step10-supply/measure.mjs --stars 1 \
  --shard 0/10 --trials 1 --trips 3 --out /tmp/craft-smoke.jsonl
python game/verification/crafting-step10-supply/summarize.py \
  --out /tmp/craft-smoke-summary /tmp/craft-smoke.jsonl
```

Unit/actual-runtime regressions from #1137 are reused for the 869 configured
drop rows, the 56 rare habitats, all 12 search payment lists, crafted reward
schema, and 42 fixed boss recipes. This runner adds repeated cumulative
settlement and cash/inventory assertions, not a new drop formula. Enemy
material drop rates can be cross-checked against the actual immutable
`CRAFT_DROP_ROWS`; measured whole-expedition counts include all authored
formation and special reward effects, not an attempt at per-enemy rate
inference from those aggregated counts.

The separate STEP10 craft allocator and live-combat progression runner should
consume these records, not infer craft availability from purely expected
counts or treat successful runs as achievable win rates. No balance value
changed.
