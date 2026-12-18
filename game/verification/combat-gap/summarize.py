"""Aggregate the verification JSONL. Identical seeds are compared separately."""
import argparse
import json
from collections import Counter, defaultdict
from statistics import median
from math import sqrt

def interval(wins, n):
    z = 1.95996398454
    center = (wins / n + z * z / (2 * n)) / (1 + z * z / n)
    delta = z * sqrt((wins / n) * (1 - wins / n) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [round(100 * max(0, center - delta), 2), round(100 * min(1, center + delta), 2)]

p = argparse.ArgumentParser()
p.add_argument('paths', nargs='+')
args = p.parse_args()
for path in args.paths:
    groups = defaultdict(list)
    with open(path, encoding='utf8') as src:
        for line in src:
            r = json.loads(line)
            groups[(r['site'], r['role'], r['lv'], r['gap'], r['accuracy'], r['policy'], r['k'], r['speed'], r['armorStep'])].append(r)
    for key, rows in sorted(groups.items()):
        counts = Counter(x['outcome'] for x in rows)
        print(json.dumps({
            'file': path, 'condition': key, 'n': len(rows), 'wins': counts['win'],
            'losses': counts['loss'], 'timeouts': counts['timeout'], 'winWilson95Pct': interval(counts['win'], len(rows)),
            'enemyZero': sum(x['enemyActions'] == 0 for x in rows),
            'enemyBeforeInput': sum(x['enemiesBeforeFirstAlly'] > 0 for x in rows),
            'openingKnockouts': sum(x['openingKnockouts'] for x in rows),
            'oneHitKnockouts': sum(h['oneHitKo'] for x in rows for h in x['hits'].values()),
            'openingSupportTurns': sum(x['openingSupportTurns'] for x in rows),
            'guards': sum(x['guards'] for x in rows), 'heals': sum(x['heals'] for x in rows),
            'winnerHpPctMedian': median([x['hpRemainingPct'] for x in rows if x['outcome'] == 'win']) if counts['win'] else None
        }, ensure_ascii=False))
