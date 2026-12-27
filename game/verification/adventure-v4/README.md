# STEP5 — V4 native-engine verification
Run from the repository root (Node 24). The published balance config is not
modified by this verification; it loads independent V3/V4 masters and enables
V4 in memory. Seeded samples, not an organic progression save.

```sh
mkdir -p /tmp/eq-v4
for starset in '1 2 3' '4 5 6' '7 8 9' '10 11 12'; do
  tag=${starset%% *}
  RUN_ROWS=1 SAMPLES=24 node game/verification/adventure-v4/loot.mjs $starset \
    >/tmp/eq-v4/loot-$tag.jsonl 2>/tmp/eq-v4/ledger-$tag.jsonl
  DRAWS=1 node game/verification/adventure-v4/combat.mjs $starset \
    >/tmp/eq-v4/combat-$tag.jsonl
  ROUTE=1 node game/verification/adventure-v4/combat.mjs $starset \
    >/tmp/eq-v4/route-$tag.jsonl
done
node game/verification/adventure-v4/ledger.mjs /tmp/eq-v4/ledger-*.jsonl >/tmp/eq-v4/ledger.jsonl
node game/verification/adventure-v4/status.mjs >/tmp/eq-v4/status.jsonl
# Targeted follow-up route samples, both old and new.
for star in 8 10; do
  for seed in a b; do
    ROUTE=1 ROUTE_SEED=$seed node game/verification/adventure-v4/combat.mjs $star \
      >/tmp/eq-v4/extra-$star-$seed.jsonl
  done
done
node game/verification/adventure-v4/summarize.mjs \
  "$(echo /tmp/eq-v4/loot-*.jsonl | tr ' ' ',')" /tmp/eq-v4/ledger.jsonl \
  "$(echo /tmp/eq-v4/combat-*.jsonl | tr ' ' ',')" \
  "$(echo /tmp/eq-v4/route-*.jsonl | tr ' ' ',')" \
  "$(echo /tmp/eq-v4/extra-*.jsonl | tr ' ' ',')" > /tmp/eq-v4/summary.json
```

- Loot: all 123 published sites, 24 seeded clears per site per mode. Actual
  formation, reward, common gear, affix, material and salvage engines.
  Counts condition on every fight being won; exclude roaming bounty substitution,
  rare species, one-off catalog/arena rewards and the cost of consumables.
  No additional-compensation or G multipliers. Sword + STR + Epic-or-higher is
  an example criterion, not a universal item-quality score.
- Ledger: identical sampled reward rows, real quote/debit with no invented
  starting stock. 24 clears per star; site round-robin. Targeted searches only
  when affordable; rarity only after the same site's first clear. Disassemble
  non-matching common gear. Job materials use live costs; trial availability
  is assumed at that star and six job unlock payments requested per tier.
  Job unlock battle, job change, shop, enhancement, death, rare encounters and
  catalog progression are not simulated. Gold balances therefore are gross
  combat rewards less specified payments, not a full play economy.
- Combat: initial six jobs/level/AP/base gear/rarity/enhancement fixed; old
  random common affixes without old theme assistance vs new random common
  affixes with the site's profile. Same seed and enemy formation, 100% quiz
  accuracy. S1 common +0, S2 rare +3, S3 70% Epic/30% Legendary +5. Offense
  additional third comparison S2 physical +15%; no defense/encounter effects
  in this experiment. Finite stock, native action/combat. Each case is a draw,
  not a precise win-rate estimate.
- Route: S2 gear fixture at each star, one representative site per star, native
  fights carry HP/MP/XP/AP and inter-battle item use. Equipment is not upgraded
  and loot is not paid into the combat fixture; not progression from ★1 to ★12.
- Status: actual maximum-roll Origin weapon and two accessories, current
  affinity tier and boss rate engine; assumes no competing proc status.

## Natural campaign (STEP5 second phase)

`campaign.mjs` starts a fresh game with the default six jobs, activates V4 only in
its in-memory data, and calls the native expedition and battle settlement APIs.
Level, XP, AP, gear, materials, discovery and gold are earned rather than injected.
The heuristic equips owned legal gear, learns skills, buys supplies, enhances and
dismantles owned gear, buys affordable guild information, and quotes up to three
additional effects. Native loss/retreat paths apply. This is a synthetic-answer
RPG test, not a browser/manual run; it does not play the learning catalog, change
jobs, use the arena, accept bounties, or represent optimized player decisions.

Fresh run, with a trip budget and a resumable town checkpoint (outside the repo):

```sh
MAX_TRIPS=220 CHECKPOINT=/tmp/eq-campaign-100.json node game/verification/adventure-v4/campaign.mjs 1 a > /tmp/eq-campaign-100.jsonl
```

Resume using the same checkpoint, accuracy/seed, and a larger cumulative
`MAX_TRIPS` (append to JSONL). The watchdog reports unfinished battles as blocked,
not as losses. `ADVANCE_POLICY_AFTER=N` reproduces the exploratory run's first N
trips with the initial conservative level-based routing; subsequent trips scout
visible one-star-higher nodes according to actual party and weapon level. The
recorded cases changed routing after 39/38/36 expeditions respectively. No game
balance parameters are modified by that policy change.

`campaign-summary.json` records the observed snapshots; the compressed
`campaign-checkpoints.json.gz` contains the synthetic town checkpoints and
prior JSONL rows, so later validation can resume without injecting progression.
See `docs/adventure-effects-v4-step5b.md` for exact scope and reproduction.

## STEP5 continuation: reserve / tactics / paid scouting

The main three chains resume the original town saves, rather than reinjecting
levels/gear. Use `CAMPAIGN_POLICY=baseline|reserve` to compare spending policies;
reserve protects 3/5 tier-matching mana from enhancements until an expedition
effect can spend it. `CAMPAIGN_TACTICS=standard|adaptive|prepared|scout` selects
the original heuristic, native boss preparation/cheap farming, role-aware
preparation, or paid return-feather scouting. The scout tactic banks actual
higher-rank gear via the native return procedure, without marking a clear.
Policy transitions are in the saved log metadata; they are experimental,
not part of the release gameplay. See the STEP5c report for the caveats.

Extract the newest three real simulated town checkpoints and complete expedition
logs, with the appropriate accuracy and seed retained:

```sh
python - <<'PY'
import gzip, json, pathlib
b=json.load(gzip.open('game/verification/adventure-v4/campaign-continuation-checkpoints.json.gz','rt'))
for row in b['cases']:
    c=row['checkpoint']; k=round(c['accuracy']*100)
    pathlib.Path(f'/tmp/eq-v4-next-{k}.json').write_text(json.dumps(c))
    pathlib.Path(f'/tmp/eq-v4-next-{k}.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in row['trips']))
PY
CAMPAIGN_POLICY=reserve CAMPAIGN_TACTICS=scout MAX_TRIPS=220 CHECKPOINT=/tmp/eq-v4-next-80.json node game/verification/adventure-v4/campaign.mjs .8 a >> /tmp/eq-v4-next-80.jsonl
```

Native arena/job probe (fork the input, output to a different file), and
isolated, non-settling boss comparison:

```sh
CAMPAIGN_JOB_TARGET=ninja node game/verification/adventure-v4/campaign-job-probe.mjs /tmp/input-town.json /tmp/job-town.json
node game/verification/adventure-v4/campaign-boss-probe.mjs /tmp/input-town.json map2_windward_trail 2
```

`campaign-continuation-summary.json` records observed progression and comparisons;
`campaign-continuation-probes.json.gz` records the independent forks, including
job/boss probe inputs/results. The first actual paladin change belongs to the
100% campaign; the second-tier forks and isolated boss draws do not. The old
affix comparison uses the fixed earned gear rarity/level/IDs/enhancement, not a
full old-system progression. See docs/adventure-effects-v4-step5c.md.

## STEP5d controlled full-expedition comparison / earned continuation

The full expedition rows use fixed star-specific S2/S3 fixtures and actually
buy supplies and settle all loot. No simulated results replace an organic
campaign. Run from the root:

```sh
for s in '1 4 7 10' '2 5 8 11' '3 6 9 12'; do
  node game/verification/adventure-v4/stage-expedition.mjs $s
done
STAGE_SEED=b STAGE_MODES=old:90,new:90,support:90 node game/verification/adventure-v4/stage-expedition.mjs 4 5 6 8 9 10 12
STAGE_GEAR=3 STAGE_MODES=new:90,support:100 node game/verification/adventure-v4/stage-expedition.mjs 4 5 6 8 9 10 12
node game/verification/adventure-v4/affix-stat-probe.mjs 1 4 5 6 9 12
```

The rejected 2x lower-rarity stat fallback weight is recorded in
`rejected-core-weight.patch` and its sampled result logs only. It is not
a gameplay change. Compare with the matching original S2 seed/accuracy.
The verifier explicitly forces V3 for comparison data before enabling V4
in memory, so both modes are reproducible even when the release flag is on.

Resume from settled town checkpoints in campaign-final-checkpoints.json.gz
using the same extraction snippet above (replace the archive name). Latest
test-only policy:

```sh
CAMPAIGN_POLICY=reserve CAMPAIGN_TACTICS=scout CAMPAIGN_SCOUT_LIMIT=4 \
CAMPAIGN_PROGRESSION=1 CAMPAIGN_RECOMMEND_EVERY=8 \
CAMPAIGN_EARLY_ADVANCE_MARGIN=5 CAMPAIGN_REPEAT_CLEARED_RANK=1 \
MAX_TRIPS=600 CHECKPOINT=/tmp/eq-v4-next-80.json \
node game/verification/adventure-v4/campaign.mjs .8 a >> /tmp/eq-v4-next-80.jsonl
```

The latest snapshot is **not** ★12 earned progression. See
`docs/adventure-effects-v4-step5d.md` for the outstanding release gate.
