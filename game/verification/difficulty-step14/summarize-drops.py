"""Denominators: roll count to estimate per-win probabilities; items for share."""
import csv
import json
import math
import sys
from collections import Counter, defaultdict

def upper_if_zero(n):
    return 1 - .05**(1/n) if n else None

def waiting(p, q):
    if p <= 0: return ''
    if p >= 1: return 1
    return math.ceil(math.log1p(-q) / math.log1p(-p))

rarities = ('common','uncommon','rare','epic','legendary','artifact','origin','unique')
w = csv.writer(sys.stdout,lineterminator='\n')
w.writerow(('seed','star','role','classification','wins_sampled','drops_all','drops_matching','item_share_pct',
            'wins_with','per_win_pct','upper95_pct_if_none','p50_wins_to_first','p90_wins_to_first'))
for f in sys.argv[1:]:
    j=json.load(open(f))
    groups=defaultdict(list)
    for r in j['results']:
        groups[r['star'],r['role']].append(r)
    for (star,role), group in sorted(groups.items()):
        n=sum(r['winsTested'] for r in group)
        count, hits=Counter(), Counter()
        for row in group:
            count.update(row['count'])
            hits.update(row['winsWith'])
            count['named']+=sum(row['namedIds'].values())
            hits['named']+=row['winsWithNamed']
        total=sum(count[k] for k in rarities)
        for k in (*rarities,'named'):
            p=hits[k]/n
            w.writerow((j['salt'],star,role,k,n,total,count[k],round(100*count[k]/total,4),hits[k],round(p*100,4),
                        '' if p else round(100*upper_if_zero(n),4),waiting(p,.5),waiting(p,.9)))
