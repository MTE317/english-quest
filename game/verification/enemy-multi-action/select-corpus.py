"""Select deterministic legal-history coverage without creating new party states."""
import collections
import gzip
import json
import sys

out, *sources = sys.argv[1:]
seen = collections.defaultdict(set)
with gzip.open(out, 'wt', encoding='utf8') as target:
    for name in sources:
        with gzip.open(name, 'rt', encoding='utf8') as src:
            for line in src:
                row = json.loads(line)
                if row.get('diary') or row.get('profile') not in ('standard', 'expert') or not row.get('game'):
                    continue
                comp = row.get('composition') or 'balanced'
                key = row['star'], row['stage'], comp, row['profile']
                seed = row['partySeed']
                if seed in seen[key] or len(seen[key]) >= (2 if comp == 'balanced' else 1):
                    continue
                seen[key].add(seed)
                target.write(line.rstrip()+'\n')
assert seen
print(json.dumps({'stageCompositionCells': len(seen), 'savedStates': sum(map(len, seen.values()))}))
