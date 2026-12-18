"""Aggregate the verification JSONL. Identical seeds are compared separately."""
import argparse
import json
from collections import Counter, defaultdict
from statistics import median

p = argparse.ArgumentParser()
p.add_argument('paths', nargs='+')
args = p.parse_args()
for path in args.paths:
    groups = defaultdict(list)
    with open(path, encoding='utf8') as src:
        for line in src:
            r = json.loads(line)
            groups[(r['site'], r['role'], r['gap'], r['accuracy'], r['policy'])].append(r)
    for key, rows in sorted(groups.items()):
        counts = Counter(x['outcome'] for x in rows)
        print(json.dumps({
            'file': path, 'condition': key, 'n': len(rows), 'wins': counts['win'],
            'losses': counts['loss'], 'timeouts': counts['timeout'],
            'enemyZero': sum(x['enemyActions'] == 0 for x in rows),
            'enemyBeforeInput': sum(x['enemiesBeforeFirstAlly'] > 0 for x in rows),
            'openingKnockouts': sum(x['openingKnockouts'] for x in rows),
            'oneHitKnockouts': sum(h['oneHitKo'] for x in rows for h in x['hits'].values()),
            'openingSupportTurns': sum(x['openingSupportTurns'] for x in rows),
            'guards': sum(x['guards'] for x in rows), 'heals': sum(x['heals'] for x in rows),
            'winnerHpPctMedian': median([x['hpRemainingPct'] for x in rows if x['outcome'] == 'win'] or [0])
        }, ensure_ascii=False))
