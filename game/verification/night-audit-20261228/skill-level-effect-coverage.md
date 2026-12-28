# Current all-level skill effect endpoint coverage (2026-12-29 01:08 JST)

All 850 current skills (461 active, 339 passive, 50 ultimate), 3,698 total legal levels from the current master. Level 1/max endpoints were already verified in the earlier audit: 1,568 unique endpoints. This pass exercises all 2,130 intermediate levels (2..max-1) using the same real current battle resolver/legality fixtures, not just data definitions.

- General intermediate probe: 1,789 effect-observed, 341 not observed (all passive, 115 IDs); all active middle levels observed effects.
- Follow-up using each passive's previously validated context: context4 82 IDs/246 intermediate levels and context6 26 IDs/78 intermediate levels, all observed. Some levels already observed in the general pass.
- Seven remaining dedicated passive IDs tested at levels2/3/4: 21/21 observed, matching disabled-passive control; four levels had already been observed by earlier intermediate probes.
- Union by exact (skill ID, skill level): **3,698/3,698 distinct effect-observed**. No missing endpoint after appropriate triggers; no new actual bug established in these fixtures. Individual performance or effect presence at each level is not proof every numerical increase is optimal or monotonic, every inheritance/multi-skill interaction is correct, or all 850 can be learned within one natural campaign. Current native AP/MP/capacity validation is separate. Artificial unlocked jobs/AP exist only for isolated fixtures.

Reproduce from repository root:
```sh
EQ13_LEVELS=intermediate node game/verification/night-audit-20261228/skill-probe-current.mjs > skill-probe-intermediate.json
# derive context ID lists from general intermediate results and verified endpoint table
python - <<'PY'
import csv,json,collections
bad={x['id'] for x in json.load(open('skill-probe-intermediate.json')) if any(l['result']!='effect-observed' for l in x['levels'])}
d=collections.defaultdict(set)
for r in csv.DictReader(open('game/verification/night-audit-20261228/skill-effect-endpoints.csv')):
 if r['id'] in bad:d[r['source']].add(r['id'])
for c in ['context4','context6']:open(c+'.txt','w').write(','.join(sorted(d[c])))
PY
EQ13_LEVELS=intermediate EQ13_PASSIVE_CONTEXTS=4 EQ13_SKILL_IDS="$(cat context4.txt)" node game/verification/night-audit-20261228/skill-probe-current.mjs > skill-probe-intermediate-context4.json
EQ13_LEVELS=intermediate EQ13_PASSIVE_CONTEXTS=6 EQ13_SKILL_IDS="$(cat context6.txt)" node game/verification/night-audit-20261228/skill-probe-current.mjs > skill-probe-intermediate-context6.json
node game/verification/night-audit-passives/intermediate-passives.mjs > game/verification/night-audit-passives/intermediate-passives.jsonl
# Retain compressed intermediate files alongside earlier endpoint registry.
python game/verification/night-audit-20261228/summarize-skill-levels.py game/verification/night-audit-20261228
```

The committed all-level ledger and zipped raw JSON retain exact observed trigger/action and evidence. No gameplay code changed by these tests.
