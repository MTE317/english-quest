# Consecutive wrong answer sensitivity (checklist 19, 61)
Production data/engine e0b3ab77a3144aa5bc10478431086e456a0f8592 (#942 only tests). 2026-12-28 21:59–22:00 JST. Fixed legal S2 kit, 4 representative sites ★3/6/9/12, 20 enemy draws per available role/site, standard party with explicit taunt diagnostic, nominal accuracy 90/80/70%. 420 matched conditions, 840 native single battles. No game balance or learned curriculum changes. Native resolvePending receives correct/incorrect; no fixed damage surrogate. Iid vs stationary binary Markov, correlation 0.6: P(correct | correct)=p+(1-p)r, P(correct | wrong)=p(1-r). First answer uses p. Same answer RNG seed and combat seed, but changed decisions can diverge random consumption. Realized accuracy on stopping battles varies; not equal exact per-battle correct counts. 100% is identical regardless of error correlation.

| Nominal accuracy | Normal wins iid/clustered | Boss wins iid/clustered | Boss gained/lost | Total questions iid/clustered | Longest wrong streak iid/clustered |
|---|---:|---:|---:|---:|---:|
| 90% | 60/60, 60/60 | 31/80, 31/80 | 11/11 | 3631/3520 | 3/12 |
| 80% | 60/60, 60/60 | 22/80, 23/80 | 11/10 | 3702/3565 | 4/12 |
| 70% | 60/60, 60/60 | 13/80, 12/80 | 7/8 | 3820/3603 | 6/17 |

Even though aggregate wins change by ≤1, the result of 58/240 paired boss trials changes (29 gains and 29 losses). Long incorrect streaks can be far more severe; no evidence to change penalties based on aggregate wins alone. Shorter total questions may mean faster failure, not better tempo. Realized pooled accuracy iid/clustered 90.06/90.31%, 79.96/80.90%, 69.11/71.30%; stopping selection matters. One seed family and fixed party, not a natural-play result. Human errors are not necessarily Markov; this is a sensitivity exercise not psychometric validation.

Reproduce both arms, from repository root:
```sh
SITES=map2_windward_trail,map4_firmament_altar,map6_blizzard_gates,map17_origin_tree MODE=field DRAWS=20 SALT=93017 POLICY=taunt ACC=.9,.8,.7 STAGES=S2 ROLES=normal,boss ANSWER_CORRELATION=0 node --import ./game/verification/champion-arena/memoize.mjs game/verification/night-audit-20261228/combat.mjs 3 6 9 12
# Repeat with ANSWER_CORRELATION=.6
```
Default correlation zero retains original iid rule and RNG stream. CSV matched per star and role, compressed JSONL includes individual conditions and observed wrong streaks.
