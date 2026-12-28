# STEP2 — verification-only organic campaign policies

Separate from the 2026-12-28 night audit; historical evidence is unchanged.
The campaign is derived from its archived discovery-navigation candidate
(`night-audit-20261228/noeffect-navigation-diagnostic/discovery-endgame-focus.mjs.txt`);
the battle driver is adapted from `night-audit-natural/replay-combat.mjs`.
No edits to production game code, master data, saved player data or balance.

## Policy arms (not optimal or calibrated human play)

| Policy | Exploration | Equipment & enhancements | Preparation & combat | Return |
|---|---|---|---|---|
| beginner | Basic frontier with longer failure penalty decay | Legal stock-only greedy; retain 1 per band; +2/+4 ceilings | 1 optional effect; basic existing action heuristic; limited recovery | Initial available feather for <=2 survivors; does not buy replacement |
| standard | Frontier; retry decay 8 trips; stall 8 | Native recommendation every 3 trips; retain 3; +3/+5 | 2 optional effects; native recovery; support-aware battle choices/taunt | Replenish actual feather when affordable; HP/MP/party-survival thresholds |
| advanced | Progressive, earlier stalled-route attention | Native recommendation every 2; retain 4; +4/+7 | Up to 3 optional effects; native recovery; warned attacks, boss ultimate, field refresh | More cautious; up to 2 earned-gear scouts per star |
| completionist | Progressive with more weight for side discoveries and un-cleared sites | Retain 6; otherwise advanced-like | Same tactical style as advanced | Same cautious return/scout |

Completionist is an exploration-prioritizing approximation, not a promise to
complete every collection. All four use a fixed initial six-member party.
The runner considers authored placed enemy levels and route conditions; it is
a developer-informed policy, not a blinded player or a speedrun benchmark.
The old simplified AP/skill-priority heuristic remains and special multi-input
skills are skipped; no claim of optimal skill usage. Legal native inventory,
reward, gold, materials and learning paths are used, including the starter
feather and paid replacements. Retreats count separately from clears, and
watchdog exits are not fabricated defeats. Accuracy is a seeded Bernoulli
probability per question rather than an exact percentage quota.

## Run and reproduce

Node 22+. At repository root:

```sh
node --test game/tests/step2-simulation-policy.test.js
node game/verification/step2-simulation/check-checkpoint.mjs
MAX_TRIPS=8 WORKERS=4 node game/verification/step2-simulation/run-matrix.mjs /tmp/eq-step2-screen screen-a
```

The output directory must not exist. Matrix runs 4 profiles x 4 accuracy
targets (100%, 90%, 80%, 70%) per seed with isolated in-memory saves and
learning storage, JSONL per run, stderr and summary JSON. It exits nonzero on
a blocked action/watchdog/process error. It reports actual correct answers,
questions, battles/wins, trips/clears, defeats/wipes/retreats, reached star,
discovery/region count, gold, costs, levels, weapons and AP spend.
A cap ends the campaign at a town boundary (battle cap may be exceeded by
the remainder of the final expedition). This screen cannot support an
endgame/difficulty/economy conclusion: no final-star extrapolation.

For the next phase run paired seed cohorts to the actual MAP20 main clear
or explicitly censored at a cap:

```sh
MAX_TRIPS=600 MAX_BATTLES=5000 WORKERS=4 node game/verification/step2-simulation/run-matrix.mjs /tmp/eq-step2-long a b c
```

Long runs may take substantial time. Report non-completions and watchdog
separately; never treat a cap as a clear or infer failure from incomplete
progress. More seeds, different party composition, arena and no-effect
sensitivity are needed before final balance decisions. `EFFECTS=none`
runs a zero-paid-effects cohort with the same profiles.

For checkpoint/resume of a single run:

```sh
PROFILE=standard MAX_TRIPS=8 CHECKPOINT=/tmp/eq-step2-standard-a.json node game/verification/step2-simulation/campaign.mjs .9 a > /tmp/eq-step2-prefix.jsonl
PROFILE=standard MAX_TRIPS=30 CHECKPOINT=/tmp/eq-step2-standard-a.json node game/verification/step2-simulation/campaign.mjs .9 a > /tmp/eq-step2-suffix.jsonl
```

Use a new checkpoint filename for each seed, policy, rate and effect mode.
Exact checkout, engine dependency Git trees, runner hash, profile, seed,
accuracy, effect mode and per-battle question cap must match. Trip/battle
caps may be extended. No imports of old nightly checkpoint, prefix or
arbitrarily constructed gear, level, discovery or unlock data are accepted.
Checkout SHA and dependencies are recorded at execution; verification-only
commits alter checkout SHA, so compare engine tree hashes and runner hash
for equivalent engine/runner when starting a **new** campaign.

## Initial evidence

`baseline-screen.json` records all 16 fresh-save cells, eight trips each,
single seed `screen-a`, pinned production checkout `de44096b`. All exited
normally without blocked actions. All were still on the ★1 cleared band:
this is a runner acceptance screen, not the ★1–12 balancing baseline.
The paired checkpoint check (2 then 4 trips versus 4 uninterrupted with
standard / 90% / resume-a) matched the entire summary except wall time;
an advanced-profile resume was rejected. The long, multi-seed endgame
cohort remains necessary before STEP3 numerical changes.
