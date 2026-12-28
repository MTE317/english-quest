# 2026-12-28 overnight audit — present public A+D earned-play harness

Baseline commit `e0b3ab77a3144aa5bc10478431086e456a0f8592`, PR #941.
The historical `step8-natural` harness imported retired V3 workshop, mana/essence
job payments, and pre-D map travel. `adventure-v4/campaign.mjs` was closer to D
but forced V4 off at load then reinstalled it, used legacy mana reserve/quotes,
skipped bounty encounters (unavailable on public UI), and synthetic answers
without the public LearningStore/QuestionPicker/learning XP multiplier.
Neither should be treated as current organic evidence unchanged.

This fork loads the exact unmodified public game data with `loadLiveData()`,
starts a new public save via `createNewGame` + `GameSession` v5, checks A=2,
D discovery version=1, no retired mana/essence/powder, legal gear required levels,
nonnegative stock and 6-member roster. No manufactured funds, gear, AP, XP,
materials, or discovered sites. All movement uses legal discovered entries,
native `startRun`, `startNextBattle`, `afterBattle`, loot transactions,
paid adventure quotes, saved wilderness state and actual return/whole-loss paths.
Bounty is automatically challenged, matching the current dungeon page at
`showRun()` (not historic 'skip'). Player policy may retreat between battles with
an actual feather; not attempting tactical flee/retry inside a battle.
The role-aware stock-only equipment recommendation is used every 3 trips,
with simple deterministic greedy legal equip on intervening trips.
Route scoring only considers discovered entries and source discovery
conditions. It reads placed enemy level rather than stale node level,
and uses native discovery success and rescue. The estimated route score,
skill/target choice and side-route selection are *agent heuristics*,
not proof of an optimal player, nor UI action timing or actual learnability.
A fixed initial-job roster is measured; job unlocking/transfer and arena
are not included in these natural series. Individual arena verification is
separate. No user save is touched.

The old replay driver is forked, not edited. Uses current combat APIs
`nextTurn`, `prepareQuizAction`, `actionOptions`, `resolvePending`.
Uses the modern multiple-ultimate list, explicit current taunt status skill
when the tank is healthy and a boss remains untaunted; visible warning guard.
It does not use the retired alchemy branch. The imported heuristic
`chooseAction` still estimates damage/skill usefulness, not the native model's
actual policy; only actions allowed by public engine are executed, with blocked
selections counted. Special choice-heavy skills remain unmodeled.
Field supplies used through game APIs. Threshold recovery vs native
`autoRecover(useItems:true)` is a policy diagnostic, not a production change.
Additional effects selected by affordable current native quote, with one
normal condition including discovery where available and one zero-slots arm.
Not an exhaustive 0–3 slot allocation study.

Each battle uses the actual QuestionPicker, LearningStore + SRS, public
learning reward weights before resolution, and reports reason counts.
Correctness is seeded synthetic Bernoulli; no actual multiple-choice selection,
pronunciation, answer timeouts, language transfer or real learning is measured.
Daily schedule 180 answers/day, 30 seconds/answer, fixed initial selected
lesson `00` (807 of 1600 questions initially available; other lesson selection
not simulated), native daily limit and due/retry logic. One writer
flushes actual learning ledger at the battle boundary, asserts answer
total matches, and does not measure concurrent tabs or write failures.
Native battle settlement supplies observed gross XP/AP; wipes can lose
progress. Per-trip records preserve entered star, current level, earned
gear, spend, gross reward, material deltas and settled town state.

## Repeat

Node 24 from repository root. For initial standard 100% run:

```sh
mkdir -p /tmp/audit
MAX_TRIPS=150 MAX_BATTLES=1100 CAMPAIGN_RECOMMEND_EVERY=3 \
CHECKPOINT=/tmp/audit/100-a.checkpoint.json \
node game/verification/night-audit-natural/campaign.mjs 1 a \
  > /tmp/audit/100-a.jsonl
```

Change accuracy to .9 / .8 / .7 and seed tag to b, c etc with separate
checkpoints. `EFFECTS=none` and `RECOVERY_POLICY=native` are separate
sensitivity settings. Same seeds permit *policy* comparison but branch
moves and loot alter later RNG consumption, so not fixed-state causal battle A/B.
For speed `MEMO=1 node --import ./game/verification/champion-arena/memoize.mjs ...`
is optionally used in battle only; exact identical all trip fields were
checked over first 3 trips (7 fights, 77 answers) in 100% seed a; not global
proof that caching preserves all jobs/skills at higher tiers. No memo
during load, settlement, equip or recovery. The replay checkpoint contains
only generated town save and learning storage, not actual user data. Resume
by appending output with the same policy, accuracy and seed; preserve only
trip rows up to durable checkpoint. A watchdog is an unresolved aborted
battle, never fabricated as a game wipe. Reaching a time/trip/battle limit
is incomplete/censored. The stopping criterion is **first regional boss of
★12**—not completion of all ★12 sites nor final MAP20. Final MAP20 main-site
clear is tracked independently when present.

```sh
python game/verification/night-audit-natural/summarize.py /tmp/audit/*.jsonl
```

Data logs are subject to actual trial coverage, not implied by scripts or
historical archives. CIs, independent large samples and full-star play
remain outstanding unless explicitly reported. Raw results are nonsynthetic
progression apart from policy/questions, not human browser results.

## Overnight queue and coverage

`bash game/verification/night-audit-natural/run-queue.sh /path/to/results`
runs at most two campaigns concurrently; standard 100% and 80% first,
then a conservative route policy / no effects, then 90% / 70%, independent
seed b, and native between-battle recovery (caps 60/30 trips; the queue can
be extended with larger caps in a future run). Do not start a duplicate
queue while a process is still active. Current outputs prior to enhanced
logging include material net balances and town spend but not every
gross per-material and retained-gear field. Summary reports covered-trip
counts separately for newer detailed telemetry. Native `afterBattle().wiped`
distinguishes actual wipe from engine rollback; older "loss" rows do
not establish true wipe and should not be called all-wipe results.

The prepared-route comparison only filters known sites whose placed enemy
mean level is above current party; a fixed boss must be no more than one
level above. If no lower-risk site exists it still chooses an available site.
The same seed and unchanged public game data are used; a different route
changes subsequent RNG/loot. This tests a player preparation policy, not
an alternative enemy balance.

After the screening queue has finished, extend the same four independently
checkpointed accuracy campaigns without fresh grants:

```sh
LONG_TRIPS=300 bash game/verification/night-audit-natural/run-queue.sh /path/to/results extend
```

The upper 1600-battle cutoff remains as a guard. Final synthetic learning
progress and per-case clear metrics come only from durable trip records.

The most informative early paired comparison was ordinary frontier vs
conservative preparation at 100% seed a: approximately 909 answers each,
same attained Lv11, but preparation achieved a ★1 regional boss while
ordinary frontier had only reached a ★2 normal clear. This does not show
which approach reaches endgame faster. Preserve both capped evidence sets
before extending them. Priority extension uses exactly two workers:

```sh
LONG_TRIPS=500 LONG_BATTLES=1600 bash game/verification/night-audit-natural/run-queue.sh /path/to/results prepared-extend
```

After completion or durable interruption, other accuracy and independent
seed arms may be resumed with their own recorded checkpoints; never copy
one arm's resources into another.

`results/screening-summary.json` is the capped/paused cohort snapshot before
the two longer priority extensions. `screening-trips.jsonl.gz` preserves
the actual generated rows and `screening-checkpoints.json.gz` contains only
the synthetic, earned town state plus verification-only learning storage.
They are developer evidence, not user data or the latest ongoing results.

### Recovered progressive branch after cloud reprovisioning, Dec 28
At 21:44 JST the computer disconnected and was reprovisioned. Local
post-screening raw outputs were not recoverable. The existing remote
#947 audit branch preserved the capped screening checkpoint archive.
Recovered exact checkpoint from that archive; no game/XP/gear resources
are modified. Standard100 resumes its own trip60 at Lv24 (196 battles,
1975 questions). Progressive100 forks its own **archived prepared trip30**
at Lv11 (93 battles,909 questions,4970G), not the lost later trip105.
The latter distinction matters: prior observations of higher progress
from the lost run are not mixed into this new trajectory.

The progressive scout policy offers a known next-star ordinary route when
five of six current-tier weapons are held, party Lv is within 2 of the
current cleared-tier upper band, and town G >= max(8000,★×2500). The
placed enemy mean level must be within +5, tightened by prior losses up
to three. If no suitable normal site exists, a fixed boss may be tried
within +2, tightened on prior losses. Eligibility, cooldown and fallback
are all native route choices using earned assets. A checkpoint stores
`branchLineage` metadata; shared prefix is not independent evidence.

For the recovered fork, restore archived checkpoint and trip log, copy
prepared checkpoint to `prepared-branch-source/` and copy its trip rows
into `progressive-route-1-a.jsonl`. Resume with exactly two worker slots:

```sh
LONG_TRIPS=500 LONG_BATTLES=1600 bash game/verification/night-audit-natural/run-queue.sh /path/to/results progressive-extend
python game/verification/night-audit-natural/snapshot.py /path/to/results /new/snapshot/dir
```

The snapshot script reads durable town checkpoints first, then exposes
exact raw rows up to each checkpoint, validates their battle/question
cumulative counts, and emits compressed rows, compressed generated
checkpoints, and compact aggregate. An active snapshot is not a complete
campaign. File evidence is safe to preserve remotely; it contains only
artificial game sessions with legally earned resources.
