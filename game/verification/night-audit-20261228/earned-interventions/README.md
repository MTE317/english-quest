# Bounded real-earned-state intervention comparisons (01:08 JST)

These are **dependent** paired forks from independently acquired campaign checkpoints, not additional independent new-game campaigns. Both arms start from the same actual stock, level, gear, AP and gold. No game balance parameter changes or free assets. The goal is to isolate useful player decisions, not to tune winners by altering game rules.

| Test | Baseline | Decision-only candidate | Recommendation |
|---|---|---|---|
| 70% retained gear, first five trips (source c cap) | 5 wipes, 45 drawn/0 kept | 3 wipes, 2 real paid returns, 28 drawn/14 kept, 10,000G cost | Paid return after valuable acquisitions can help; no same-star boss clear proven. |
| 80% retained gear, 10 trips (source e cap) | 44 fights, 682 questions, 8 wipes, 2 clears, 104 drawn/30 kept, G34,005 | 26 fights, 357 questions, 3 wipes, 7 paid returns, 71 drawn/39 kept, 35,000G for feathers, G93,755 | Reproduced improved retention with actual payments, but did not prove next-tier boss clear. |
| 80% gear recommendation every trip (same e) | same baseline | 43 fights, 636 questions, 9 wipes, 1 clear, 97 drawn/6 kept, G37,205 | Actual gear choices changed, no consistent benefit; do not adopt. |
| 70% matching existing paid defense (source l cap, six paired draw seeds) | 1/6 expedition clears, 447 questions, retained 12 gear across draws | 5/6, 504 questions, retained 72, actual ward purchase 6,000G +4 earned jewels each | Make existing preparation easier to understand, do not change enemy ability from n=6. |
| 100% earned early arena → legal job transfer (source k trip158, 12 trips) | 10/12 clears, 52/54 wins, 636 questions, G144,505 | 11/12, 53/54, 690 expedition +20 arena questions, G169,985 | Slight improvement but more questions and total consumptions; no universal job advantage from one source. |

The ward pair reached the same boss with identical preboss state in both arms, four loss→clear and no regressions. Although all six hypothetical paired replays could legally buy the ward from the source, the source stock supports only two purchases before new acquisition; the six results are not simultaneous repeatable campaign income. Other matching wards were unaffordable in some capped saves. The arena pair includes both actual lawful gate wins and two ranks' job unlock, an existing zero-cost lawful transfer funded by earned AP. Original combat and area identities are developer evidence; do not reveal them in player-facing summaries.

## Reproduction

Checkpoint branch commit `7a70a3118799b20dfc31f7fb337b525aff102a7f`:
- `game/verification/night-audit-natural/results/recovery-checkpoints/` holds retention control/current-tier/recommend-every-trip 80-e archives and prior 70-c archives listed in `FINAL_ARCHIVE_INDEX.csv`. Each contains exact flags, source/checkpoint, raw native trace and patch where applicable.
- `eq-ward-pair-l-results.tar.gz` contains six paired checkpoints/logs, exact source and scripts; `ward-pair-l.mjs` / `summarize-pairs.py` retained under `game/verification/night-audit-natural/`. Detailed reproduction in `ward-pair-readme.md`.
- `earned-arena-pair-final.tar.gz` contains the exact common earned source, control and arena-transfer checkpoints/trips, lineage and summary. Script `game/verification/night-audit-natural/earned-arena-campaign.mjs` uses the actual current engine and paid native operations. Treat its 12 future trips as paired starting state but endogenous later path, not matched individual encounters except the first. 

No production change is recommended from an unconfirmed or single-seed effect; actual availability, adjacent tiers and human testplay remain important.
