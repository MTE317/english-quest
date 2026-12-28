# Natural campaign cohort parser
Verification-only. Explicit manifest input: `series,initial_seed,accuracy,policy,archive,case_file,status,fork_trip`. Inputs are the immutable compressed synthetic game snapshots saved in the separate audit checkpoint branch; paths relative to manifest. `archive` accepts a raw JSONL(.gz), snapshot directory, or tar.gz containing one raw JSONL including cumulative prefix. For a segmented lineage, list the nonoverlapping stage files or archives in chronological order separated by `|`; their concatenation must be contiguous. If a combined snapshot contains multiple `caseFile` labels specify exactly one. The program asserts contiguous chronological trip records, identical nominal accuracy, and no duplicate series name.

A dependent policy fork, MAP20 target continuation, and early cap of the same fresh seed are not independent campaigns. `fork_trip` means the source prefix already exists at that trip; post-fork is computed separately. Do not sum full rows across stages of one initial seed. `status` is provided by the verified run manifest: a policy-censored run is distinct from an engine loss or hard gameplay gate; a battle limit applies at expedition boundaries. The program does not infer completion from a high star; the actual final-map flag must be true. Initial seed labels indicate series lineage, not the denominator for statistical confidence across policies. Some early historic telemetry fields were not logged; the CSV includes field observation counts for gear and unknown wipe status, JSON includes observation counts for each numeric flow. Never treat unknown as zero.

```sh
python game/verification/night-audit-20261228/natural-cohort/aggregate.py selected-manifest.csv /tmp/eq-cohorts
```

Outputs: cohorts.csv, by-star.csv, cohorts.json (detailed party level/gear, G, resource flows, paid effects, learning current label, and post-fork metrics). The per-star net G sums actual trip deltas rather than last balance minus first across non-contiguous trips. Repeated within-series battles are not independent samples. Human elapsed time not measured.

## Interim selection as of 01:08 JST (December 29)
The selected manifest contains 58 stages and 45 distinct initial seed labels. It is deliberately not a win-rate denominator (includes capped/partial control/fork pairs and the paired no-effect seed). For the frozen shared discovery policy only, terminal samples documented here are 100% 7 clears/9 starts (two undiscovered final caps; the 100% cohorts target first regional ★12 then continue toward the final), 90% 5/8, 80% 4/8, and 70% 2/11. These are small independent-seed samples, not population estimates; the observation window is capped, so a nonclear is not proof of inability.
Earlier policy and dependent forks are separated.

To reproduce these artifacts, checkout audit checkpoint branch commit 7a70a3118799b20dfc31f7fb337b525aff102a7f into a separate local checkout. The archive base directory is `game/verification/night-audit-natural/results/recovery-checkpoints/`. Copy `../noeffect-navigation-diagnostic/focused.jsonl.gz` from the audit evidence checkout to a temporary copy of that directory as `noeffect-focus-suffix.jsonl.gz` (do not edit checkpoint originals). Then run:
```sh
python aggregate.py selected-manifest-interim.csv /tmp/eq-interim --archive-root /path/to/copied/recovery-checkpoints
python summarize-shared.py /tmp/eq-interim/cohorts.csv /tmp/eq-interim/shared-summary.json
```
Per-star CSV includes observed telemetry counts for gear and wipe status. JSON gzip contains full per-series/per-star fields and post-fork summaries. It is a dated intermediate selection, to be extended with additional independent cohorts.

`shared-by-star-summary.csv` is the independent-terminal sample only. It reports counts reaching each star, first entry level/trip/cumulative questions, medians for total visits to that star, economic flows and gear retention. Later revisits are included in the star's total (not contiguous progression). The answer-only 30-second assumptions are scenarios, not measured human daily completion times. Recompute with:
```sh
python summarize-shared-by-star.py /tmp/eq-interim/cohorts.csv /tmp/eq-interim/by-star.csv /tmp/eq-interim/shared-by-star-summary.csv
```
