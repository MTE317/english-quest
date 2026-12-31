# Player skill description / effect audit (2026-12-31)

Baseline public game: main `5e8dece` (#1075), checked against `b53e07a` (#1077) for integration. #1077 changed enemy information disclosure, not player skills or battle computation. 50 jobs, 895 skill IDs (495 actives, 350 passives, 50 ultimates), 3,832 valid skill levels (2,156 / 1,626 / 50). Full effective-level UI render scan and targeted assertions in `game/tests/player-skill-description-audit.test.js` and `game/tests/skill-upgrade-preview.test.js`. Corrected stale maximum-level values in detail prose, counter increments, condition-dependent targeting, damage-required status removal, and the active cover damage display (+22.5%, not +45%). These are description corrections, not a combat balance change. The active cover constant is shared between runtime and UI to prevent drift.

## Current public native resolver smoke

Reused the fixed-equipment Phase B probe with the actual public loader, ordinary seed sequence 41/2027/930217, legal learned/equipped/upgraded test skills, synthetic resources and controlled encounter states (not natural progression).

| Type | Skill IDs attempted | Observed any effect at one or both endpoints | Both endpoints (or single legal level) observed | Observed / attempted endpoints |
|---|---:|---:|---:|---:|
| Active | 495 | 495 | 495 | 917 / 917 |
| Passive | 350 | 303 | 299 | 590 / 684 |
| Ultimate | 50 | 50 | 50 | 50 / 50 |
| Total | 895 | 848 | 844 | 1557 / 1651 |

The first native endpoint pass observed 479 active, 216 passive and 50 ultimate IDs. Sixteen expansion actives blocked by generic fixtures were retested with explicit prerequisites and actual `expandedChoices`; all resolved with observable changes. 137 passive IDs lacking one or both endpoints were retested with supplementary context 4 and up to the first three seeds. Nine additional passive IDs were confirmed using the prior dedicated native trigger fixtures; both fixture suites passed after the seed for the two-handed damage comparison was changed from 41 (both attacks missed under current accuracy) to 930217 (both landed). 16 additional endpoints and 21 intermediate levels were confirmed, with exact effect/control measurements in dedicated-passives.jsonl. The CSV is a compact exact-ID/rank ledger and retains unsuccessful initial observations. Observed means at least one relevant runtime output/observable effect differed; does not prove every claimed effect, condition, RNG outcome, or inherited synergy. 47 passive IDs still lack observed effects in these fixtures (not a finding that they are broken). Targeted existing and newly added tests separately assert specific effects. The intermediate ranks received UI/structured-data review and 21 explicit dedicated passive comparisons, not exhaustive runtime testing. Previous #991 measurements used older data and are not counted as new observations.

Reproduce: run each job list or all jobs with `EQ13_EXPECTED_SKILL_COUNT=895 EQ13_OUT=/tmp/baseline.jsonl node game/verification/battle-phase-b-skills/skill-probe-fixed-base.mjs`. Set `EQ13_SKILL_IDS` to the comma-delimited unobserved active IDs and `EQ13_EXPANSION_CONTEXT=1` for controlled expansion prerequisites. For unobserved passive endpoints, use `EQ13_PASSIVE_CONTEXTS=4 EQ13_SEED_LIMIT=3 EQ13_SKILL_IDS=...`. Write each run to a separate new output file (probe appends). CSV results reflect the union rather than replacing failed initial measurements.

Enemy scope and evidence: [enemy-description-audit](../enemy-description-audit/README.md).
