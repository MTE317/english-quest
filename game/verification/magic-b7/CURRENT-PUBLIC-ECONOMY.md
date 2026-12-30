# Current public economy harness refresh (verification only)

Previous B-7 results, README and raw archives are historical evidence for their
recorded commits. They must not be interpreted as the economy of the present
1457-equipment / 738-magic-stone / 186-enemy-material catalog. Current public
measurement uses native departure and reward APIs. This file describes a
harness correction; it is not a new balance result.

## Validity / corrections

- Native conditional successful clearance is an appropriate way to measure
  the reward distribution and compare drop filters, but not success probability,
  question counts, or natural affordability. The fixture unlocks sites, gives
  a departure budget, and forces all battles to win. The starting budget is
  excluded from rewards. Optional bounties are challenged on appearance.
- Current free equipment focus is a separate equipmentFocus argument. The
  previous paid search/precise/quantity/quality options are retired and
  rejected by the live quote. No substitute is silently made. New profiles
  public-reference and public-3slot use only live paid effects, actual
  quote/payment, and synthetic pre-existing jewel stock. Their material
  debits are not drops: materials reports the net change,
  earnedMaterials reports actual post-departure acquisitions, and
  effectMaterials reports the quote payment. Likewise
  grossSettlementGold includes the departure debit, earnedGold is net.
- economy.mjs is only for current unpaid settlement rows, with matched
  exact checkout SHA, source-focus profile and endgame multiplier assumption.
  Paid synthetic rows must never fund themselves by resampling negative
  material balances into empty stock. Historical untagged rows cannot produce
  current estimates. Previous results can be reproduced from their historical
  recorded checkout rather than mixing old/new catalogs.
- A full corpus is expected. ALLOW_PARTIAL=1 is an explicit diagnostic
  option; coverage is emitted on every result, and main-route estimates are
  skipped unless every main site is represented. Rare-source estimates
  from limited samples are not proof of missing drops.
- Recipe core-equivalents use the active core payment and recipe APIs; current
  costs are still 5/15/25 with 3:1 and 5:1 conversion. Crafting remains a
  feasible greedy policy, not the global optimal or actual natural strategy.
- Optional bounty/material and drop-count differences arising from updated
  formations, enemies, or gear catalogs require remeasurement on final main.
  Old #1002 outcomes are not current numerical baselines.
- battle.mjs stock comparisons and old role/fixture scripts still require
  explicitly matched current settlement source when reused. Do not reuse
  legacy stock inputs as evidence of current natural availability.
- Natural campaign must use the separately maintained public runner
  (PUBLIC_CAMPAIGN=1 FIXED_RELEASE=1 NEW_MAGIC=1) and an exact stop
  target; old common-low-one-per-member craft behavior is a policy
  limitation, not proof that higher-grade or dedicated stones cannot be
  crafted. Do not equate conditional resampling with the natural campaign.

## Reproduce after enemy integration (same clean checkout)

    dir=game/verification/magic-b7
    SAMPLES=3 FOCUS=none EFFECT_PROFILE=none node "$dir/settle.mjs" > settlement.jsonl
    STUDIES=50 TARGET_STUDIES=12 TARGET_LIMIT=80 node "$dir/economy.mjs" settlement.jsonl > economy.jsonl
    # Free precise focus only; keep separate from paid effects and baseline:
    SAMPLES=3 FOCUS=precise EFFECT_PROFILE=none node "$dir/settle.mjs" > focus.jsonl
    # Synthetic three-slot paid-effect reference, not valid resampling input:
    SAMPLES=3 FOCUS=precise EFFECT_PROFILE=public-3slot node "$dir/settle.mjs" > paid.jsonl
    node --test "$dir/public-economy-policy.test.mjs"

Pre-integration targeted regression: five tests validate active catalog
counts, free focus plus all three actual paid slots, exact departure debits,
unavailable-jewel rejection, refusal of untagged/mixed/paid/net-negative
rows, and a distinct regional stop target. A one-site force-win smoke is
solely a runner check, not a balance measurement.
