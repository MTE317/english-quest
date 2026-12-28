# Natural campaign cohort parser
Verification-only. Explicit manifest input: `series,initial_seed,accuracy,policy,archive,case_file,status,fork_trip`. Inputs are the immutable compressed synthetic game snapshots saved in the separate audit checkpoint branch; paths relative to manifest. `archive` accepts a raw JSONL(.gz), snapshot directory, or tar.gz containing one raw JSONL including cumulative prefix. If a combined snapshot contains multiple `caseFile` labels specify exactly one. The program asserts contiguous chronological trip records, identical nominal accuracy, and no duplicate series name.

A dependent policy fork, MAP20 target continuation, and early cap of the same fresh seed are not independent campaigns. `fork_trip` means the source prefix already exists at that trip; post-fork is computed separately. Do not sum full rows across stages of one initial seed. `status` is provided by the verified run manifest: a policy-censored run is distinct from an engine loss or hard gameplay gate; a battle limit applies at expedition boundaries. The program does not infer completion from a high star; the actual final-map flag must be true. Initial seed labels indicate series lineage, not the denominator for statistical confidence across policies. Some early historic telemetry fields were not logged; the CSV includes field observation counts for gear and unknown wipe status, JSON includes observation counts for each numeric flow. Never treat unknown as zero.

```sh
python game/verification/night-audit-20261228/natural-cohort/aggregate.py selected-manifest.csv /tmp/eq-cohorts
```

Outputs: cohorts.csv, by-star.csv, cohorts.json (detailed party level/gear, G, resource flows, paid effects, learning current label, and post-fork metrics). The per-star net G sums actual trip deltas rather than last balance minus first across non-contiguous trips. Repeated within-series battles are not independent samples. Human elapsed time not measured.
