# STEP5d — V4 release candidate: all-star controlled expeditions and earned campaign

**Release gate: NOT satisfied.** Main retains the old adventure rules. The
release flag is on only in the draft release-candidate PR. Do not merge it until
the earned campaigns and public CI satisfy the launch criteria. No approved
V4 affix range, cap, dungeon profile, or material price was changed.

## Native controlled expeditions

83 full expedition samples: S2 (Rare +3), 48 primary samples across ★1–12;
21 secondary seed samples across ★4,5,6,8,9,10,12; 14 S3 (70% Epic/30%
Legendary +5) samples at those seven stars. Level, gear and earned-level AP are
explicit fixtures, not organically earned. Shop, paid effect, native battle,
loot and final settlement are actual game operations. The upper-stage sample
uses AP at level 70 for higher levels (conservative). Fixture support supplies
are not claimed as rewards obtained in the campaign.

- Every ★ has at least one new-system clear; at ★9 the clear is S3, not S2.
- ★12 S2 new 90%: 51 questions, support 80%: 52, support 100%: 50; S3 new
  90%: 26 and support 100%: 23 questions, first seed.
- Combined 19 paired S2 90% cases: old 11/19, new 7/19. Both old/new are
  seeded random rolls, and the old mode does not use old alchemy. Two seeds
  are not a precise probability estimate. New mode with support at 100%
  clears nine of twelve primary S2 cases. ★4–6 deserve more tuning;
  ★9–10 also challenge S2. Do not interpret selected successes as win rates.
- 12 follow-up paired tests at ★4,5,6,9,10,12 evaluated a 2x core-affix
  fallback weight on Common–Rare. Original 3/12 vs candidate 3/12; one win
  moved from ★6 to ★4, no improvement. Reject this candidate. The patch
  is supplied for reproducibility only; **not applied**.
- Stat probe uses 16 draws per mode at ★1,4,5,6,9,12. Do not infer combat
  success from core-stat average alone.
- Full sample results in stage-expedition-results.jsonl, rejected-weight-results.jsonl,
  affix-stat-results.jsonl. These are isolated test budgets; negative net
  gold includes up-front consumables (unused stock retained), so does not
  directly establish sustainable full-game economy.

## Natural progression from actual prior town saves

No injected gear, G, AP, levels or discovery after the starting save.
All three campaigns completed through at least ★5. The new policy initially
over-farmed low-rank cleared routes; the repeat-cleared-rank option is a
verification tactic correction, not a change to the game. Paid return-feather
scouting is limited to four per star. No free warps. Recommendation is called
every eight trips; otherwise legal owned gear is greedily equipped. The actual
earned paladin job change in the 100% chain is retained; other job probes
remain separate. Table below is the saved snapshot for resumption, not a
completion claim.

| Target accuracy | Reached ★ | Trips | Level | Questions | G | Loot equipment | Effects G | Return-feather G |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 100% | 5 | 242 | 48 | 7315 | 499440 | 2489 | 182160 | 85000 |
| 90% | 5 | 242 | 46 | 7846 | 512845 | 2545 | 148330 | 60000 |
| 80% | 5 | 201 | 46 | 8081 | 203235 | 2420 | 175320 | 45000 |

The cumulative campaign gold delta reconciles to the original 10,000G (less
the separately paid 500G paladin job in the 100% chain). Totals match complete
expedition rows, including losses. See campaign-final-summary.json for
first clears, material income/spend, inventories and per-star outcomes; the
compressed checkpoint includes each fully settled town save and all rows.
No saved checkpoint at ★12 yet; ★6–12 organic progression and income/spending
along the transition are not verified by this snapshot.

## Release candidate and CI

Candidate uses the actual enabled balance file; current V4 tests cover all
123 sites, status/affix caps, no reforge, paid 3-slot selection, reward
replacement and persistence. First public CI had 84 failures out of 2601
tests, mainly obsolete V3 fixture assumptions, and browser failures on
retired tabs and the crystal reward quantity. Candidate now explicitly pins
historical V3 contract fixtures, not the production loader, and checks
current V4 behavior in public-facing tests. Full CI must be rerun and all
remaining failures inspected rather than accepted as expected.

Next: continue earned checkpoints, investigate ★4–6 and ★9–10 with more
paired seeds and representative legal gear; compare changes using unchanged
approved caps/values unless a genuine redesign is accepted. Verify per-star
gold, mana, essence, luck-crystal and job material budgets, and green CI with
V4 on. Only after the gate is satisfied should the release flag be enabled
in main.
