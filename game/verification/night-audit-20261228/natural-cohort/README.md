# Natural campaign cohort parser
Verification-only. Explicit manifest input: `series,initial_seed,accuracy,policy,archive,case_file,status,fork_trip`. Inputs are the immutable compressed synthetic game snapshots saved in the separate audit checkpoint branch; paths relative to manifest. `archive` accepts a raw JSONL(.gz), snapshot directory, or tar.gz containing one raw JSONL including cumulative prefix. For a segmented lineage, list the nonoverlapping stage files or archives in chronological order separated by `|`; their concatenation must be contiguous. If a combined snapshot contains multiple `caseFile` labels specify exactly one. The program asserts contiguous chronological trip records, identical nominal accuracy, and no duplicate series name.

A dependent policy fork, MAP20 target continuation, and early cap of the same fresh seed are not independent campaigns. `fork_trip` means the source prefix already exists at that trip; post-fork is computed separately. Do not sum full rows across stages of one initial seed. `status` is provided by the verified run manifest: a policy-censored run is distinct from an engine loss or hard gameplay gate; a battle limit applies at expedition boundaries. The program does not infer completion from a high star; the actual final-map flag must be true. Initial seed labels indicate series lineage, not the denominator for statistical confidence across policies. Some early historic telemetry fields were not logged; the CSV includes field observation counts for gear and unknown wipe status, JSON includes observation counts for each numeric flow. Never treat unknown as zero.

```sh
python game/verification/night-audit-20261228/natural-cohort/aggregate.py selected-manifest.csv /tmp/eq-cohorts
```

Outputs: cohorts.csv, by-star.csv, cohorts.json (detailed party level/gear, G, resource flows, paid effects, learning current label, and post-fork metrics). The per-star net G sums actual trip deltas rather than last balance minus first across non-contiguous trips. Repeated within-series battles are not independent samples. Human elapsed time not measured.

## Interim selection as of 01:21 JST (December 29)
The selected manifest contains 63 stages and 50 distinct initial seed labels. It is deliberately not a win-rate denominator (includes capped/partial control/fork pairs and the paired no-effect seed). For the frozen shared discovery policy only, terminal samples documented here are 100% 8 clears/10 starts (two undiscovered final caps; the 100% cohorts target first regional ★12 then continue toward the final), 90% 7/10, 80% 5/10, and 70% 2/11. These are small independent-seed samples, not population estimates; the observation window is capped, so a nonclear is not proof of inability.
Earlier policy and dependent forks are separated.

To reproduce these artifacts, checkout audit checkpoint branch commit 8cb113d9800c2a729bd18fb3aab4b1d5863b389c into a separate local checkout. The archive base directory is `game/verification/night-audit-natural/results/recovery-checkpoints/`. Copy `../noeffect-navigation-diagnostic/focused.jsonl.gz` from the audit evidence checkout to a temporary copy of that directory as `noeffect-focus-suffix.jsonl.gz` (do not edit checkpoint originals). Then run:
```sh
python aggregate.py selected-manifest-interim.csv /tmp/eq-interim --archive-root /path/to/copied/recovery-checkpoints
python summarize-shared.py /tmp/eq-interim/cohorts.csv /tmp/eq-interim/shared-summary.json
```
Per-star CSV includes observed telemetry counts for gear and wipe status. JSON gzip contains full per-series/per-star fields and post-fork summaries. It is a dated intermediate selection, to be extended with additional independent cohorts.

`shared-by-star-summary.csv` is the independent-terminal sample only. It reports counts reaching each star, first entry level/trip/cumulative questions, medians for total visits to that star, economic flows and gear retention. Later revisits are included in the star's total (not contiguous progression). The answer-only 30-second assumptions are scenarios, not measured human daily completion times. Recompute with:
```sh
python summarize-shared-by-star.py /tmp/eq-interim/cohorts.csv /tmp/eq-interim/by-star.csv /tmp/eq-interim/shared-by-star-summary.csv
```

AP and material telemetry extension: for every trip with start AP, actual awarded AP and the six earned members' end AP recorded, implied training AP consumption is `start + awarded - end`. This is a reconciled net flow, not invented spending; negative trip count and observation coverage retained. It does not apply to unlogged prior stages or external job/arena transfers. JSON includes each material ID's gross loot, actual spend, disassembly yield and net stock delta with observed trip counts. CSVs include the five current material families and AP medians; raw material flows can overlap because disassembly is a separate supply path, so do not add net delta to gross supply a second time.

All four target sample counts are now complete (41 terminal fresh starts). Optional 100-o was stopped after 41 trips to avoid unnecessary repetition and excluded. The terminal-censor audit separately records actual final-site attempts and last 20 trip outcomes/discovery; a capped run without a final fight is not a boss loss. Identify late solved-route caps versus attrition/ongoing progression from these fields and original raw logs. End-material family balances are the final observed stock, not cumulative acquisition.
