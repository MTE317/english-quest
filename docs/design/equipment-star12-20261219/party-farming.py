"""Analytical acquisition simulation (not combat). Uses generated master / live category weights."""
import csv, random, statistics, json
from collections import Counter, defaultdict
from pathlib import Path
P=Path(__file__).parent
rows=[x for x in csv.DictReader((P/'future-common.csv').open()) if x['star']=='8']
weights={'weapon':40,'armor':30,'shield':5,'cloak':10,'accessory':15}
groups=defaultdict(list)
for r in rows:groups[(r['category'],r['kind'])].append(r)
leaves=list(groups)
n=Counter(k[0] for k in leaves)
raw=[weights[k[0]]/n[k[0]] for k in leaves]
# Initial job archetypes, Lv70; all one-hand users use a weight-legal shield.
need=Counter({('weapon','sword'):2,('weapon','dagger'):1,('weapon','staff'):1,('weapon','instrument'):1,('weapon','tome'):1,('shield','shield'):1,('shield','great_shield'):1,('shield','small_shield'):3,('cloak','cloak'):6,**{('accessory',k):3 for k in ('ring','bracelet','necklace','charm')},**{('armor',f'{w}:{s}'):2 for w in ('heavy','medium','light') for s in ('head','body','arm')}})
assert sum(need.values())==47
def draw_prob(target):
    if target is None:return raw
    cat,kind=target
    mul=5 if cat in ('armor','shield','cloak') else 10
    return [v*(mul if k[0]==cat and (cat in ('shield','cloak') or cat=='armor' and k[1].split(':')[0]==kind.split(':')[0] or k[1]==kind) else 1) for k,v in zip(leaves,raw)]
def run(seed,retain,adaptive,strict,cost=0):
    rng=random.Random(seed);remain=need.copy();battles=0;incenses=0;mana=0
    probabilities=raw
    while sum(remain.values()) and battles<10000:
        if adaptive and battles%5==0:
            # At one expedition per five battles, target the greatest outstanding / baseline frequency.
            target=max((k for k in remain if remain[k]>0),key=lambda k:remain[k]/raw[leaves.index(k)])
            if not cost or mana>=cost:
                probabilities=draw_prob(target);incenses+=1;mana-=cost
            else:probabilities=raw
        battles+=1
        # Assumption: 1–2 bodies (equal chance), each 40% mana, retained with scenario p.
        if cost:
            mana+=sum(rng.random()<.4*retain for _ in range(rng.choice((1,2))))
        for _ in range(rng.choices((2,3,4),(25,50,25))[0]):
            key=rng.choices(leaves,probabilities)[0]
            if remain[key]<=0 or rng.random()>=retain:continue
            r=rng.choices(groups[key],[float(x['brandWeight']) for x in groups[key]])[0]
            if strict and r['role']!='standard':continue
            if key[0]=='weapon' and key[1] in ('staff','instrument','sword','dagger') and r['hands']!='1':continue
            # Exact subtype stock; same-kind roles acceptable in flexible scenario.
            remain[key]-=1
    return battles,incenses
results=[]
for retain in (.7,1):
 for adaptive in (False,True):
  for strict in (False,True):
   draws=[run(20261219+i,retain,adaptive,strict) for i in range(1000)]
   b=sorted(x[0] for x in draws); inc=statistics.mean(x[1] for x in draws)
   results.append({'retention':retain,'incenseUnlimited':adaptive,'incenseCost':0 if adaptive else None,'standardOnly':strict,'runs':len(b),'slots':47,'meanBattles':round(statistics.mean(b),1),'medianBattles':b[499],'p90Battles':b[899],'meanIncenses':round(inc,1)})
for cost in (10,5):
 for strict in (False,True):
  draws=[run(20261219+i,.7,True,strict,cost) for i in range(1000)]
  b=sorted(x[0] for x in draws)
  results.append({'retention':.7,'incenseUnlimited':False,'incenseCost':cost,'standardOnly':strict,'runs':len(b),'slots':47,'meanBattles':round(statistics.mean(b),1),'medianBattles':b[499],'p90Battles':b[899],'meanIncenses':round(statistics.mean(x[1] for x in draws),1)})
(P/'party-farming.json').write_text(json.dumps(results,indent=2)+'\n')
print(results)
