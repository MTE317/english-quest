# Current active enemy catalog action smoke (2026-12-29 00:52 JST)
Baseline current production data: main e0b3ab77a3144aa5bc10478431086e456a0f8592, #942 tests-only a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f. All 698 active catalog IDs have a source, and actually announced an enemy action. 452 legal authored formations: 290 ordinary, 88 fixed, 45 bounty, 17 arena, 12 rare. The current encounter constructor selects a single existing authored ordinary pattern using a verification-only row override; fixed/bounty/rare use actual constructors. Source/site/floor tactics and scoped rules applied. Current legal prebuilt common+3 same-star kit at fixed levels; six players repeatedly defend with correct answers, up to 6 rounds. 15,491 actual guard questions, 4,872 enemy action announcements, zero blocked commands, invalid numeric values or exceptions. Four valid defeat outcomes; other 448 ends are deliberate six-round caps, not victories. No actual earned inventories or natural campaign win proof.

Of 2,051 unique monster × declared action-name endpoints in the tested contextual profiles, 1,744 distinct endpoints were announced (307 unobserved, 253 monsters). There are 1,843 total distinct announced monster×name pairs including generated fallback/charge/rare names, not an interchangeable denominator. This is not all skill conditions, all placement-star variants, or every formation tested. Developer-only raw contains names and identifiers; do not reproduce spoilers in user reports.

```sh
node game/verification/night-audit-20261228/enemy-catalog-action-smoke.mjs > enemy-catalog-action-smoke.jsonl
```
Raw compressed file, summary and explicit unobserved set retained. Candidate next step is independent conditional action testing without changing game data; unobserved during guard-only conditions alone does not prove failure.

## Conditional follow-up: all 307 remaining declared names exercised (00:55 JST)

The follow-up uses the actual source formation (for bounties, any positive-weight authored escort count), current contextual skill profile including `reassessEnemyProfile`, explicit synthetic conditions for HP/phase/resource/status/companions, and **actual `redesignChoices` availability checks**. Only the chosen action's priority changes inside the disposable battle; its resource consumption, required conditions, effects, cooldowns, scopes and targets remain intact. Execution requires the selected skill ID as lastSkill and actual announcement; charged actions release through the native end-round path and are not counted merely because their cue appeared. Numerical integrity is checked.

Initial 307-name attempt observed 301, five unresolved because three bounty seed draws happened to include no escorts, and one name lookup missed a current status reassessment rename. This was a test-fixture omission, not a bug. Restricting the existing positively weighted escort-count draw and previewing the actual post-reassessment name resolved all six under the current engine. No invented companions, enemy master change or action power change. Full repeat on the updated source: 307/307 executed, 0 unresolved, 0 exceptions.

```sh
CONDITIONAL_FILE=game/verification/night-audit-20261228/enemy-catalog-unobserved.json node game/verification/night-audit-20261228/enemy-catalog-action-smoke.mjs > conditional.jsonl
```

All 2,051 unique monster × declared action-name endpoints in the tested contextual profiles now have execution evidence (1,744 normal guard-only + 307 isolated conditional). Not a claim every action *ID*, phase/source variant, natural frequency, targeting permutation or combination was exhaustively executed. Initial and supplemental logs show fixture improvement, final raw records reproduce the final runnable algorithm.
