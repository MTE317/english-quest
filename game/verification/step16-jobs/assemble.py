"""Compare native unlock prices to real resources; don't infer unused purchases."""
import csv
import gzip
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median
import sys

book = json.loads(Path(sys.argv[1]).read_text())
jobs,kinds=book['jobs'],book['weaponKinds']
keys={j['job'] for j in jobs}
skill_job=lambda id:id.rsplit('-',1)[0].removeprefix('V2-')
campaigns=[]
for file in sorted(Path(sys.argv[2]).glob('eq12-A-*/*.json.gz')):
    with gzip.open(file,'rt') as f: root=json.load(f)
    for profile,group in root['results'].items():
        for run in group['runs']:
            campaigns.append((profile,run))
assert len(campaigns)==18
first_active=defaultdict(list)
first_used=defaultdict(list)
weapon_seen=defaultdict(list)
windows=defaultdict(list)
capacities=defaultdict(list)
balances=defaultdict(list)
for profile,run in campaigns:
    ledger=run['economyStep4']; origin=ledger['initial']['members']
    seen=set(); used=set(); weapons=set(); affordable=set()
    checkpoints=sorted((v['entry'] for v in ledger['checkpoints'].values() if 'entry' in v),key=lambda v:v['battle'])
    for c in checkpoints:
        star=c['star']
        for member,ap in zip(c['members'],c['ap']):
            balances[(profile,star)].append(ap)
            skills=member['equipped']
            kinds_at=[kinds.get(g['id']) for g in member['gear'].values() if g]
            for kind in filter(None,kinds_at):
                if kind not in weapons:
                    weapon_seen[kind].append(star);weapons.add(kind)
            j=member['job']
            if j not in seen:
                first_active[j].append((star,member.get('level',c['levels'][c['members'].index(member)])));seen.add(j)
            for id in skills:
                owner=skill_job(id)
                if owner in keys and owner!=j and owner not in used:
                    first_used[owner].append(star);used.add(owner)
        for j in jobs:
            id=j['job'];fee=j['fee']+j['firstVisitFees']
            if c['gold']>=fee+150+600 and max(c['ap'])>=(j['starterAvailability'] or 0) and id not in affordable:
                windows[id].append((star,median(c['levels']))); affordable.add(id)
observations=[]
for j in jobs:
    id=j['job']; visits=first_active[id]; inherited=first_used[id]; weapon=weapon_seen[j['startWeapon']]; gates=windows[id]
    observations.append(dict(**j,activeObservedCampaigns=len(visits),
        firstObservedActiveStar=min((x[0] for x in visits),default=None),firstObservedActiveLv=min((x[1] for x in visits),default=None),
        availableAfterPrepCampaigns=len(gates),afterPrepEarliestStar=min((x[0] for x in gates),default=None),
        afterPrepMedianFirstStar=median(x[0] for x in gates) if gates else None,
        afterPrepMedianFirstLv=median(x[1] for x in gates) if gates else None,
        equippedInheritedCampaigns=len(inherited),firstInheritedEquipStar=min(inherited,default=None),
        matchingWeaponEquippedCampaigns=len(weapon),matchingWeaponEarliestObservedStar=min(weapon,default=None)))
w=csv.DictWriter(sys.stdout,fieldnames=list(observations[0]),lineterminator='\n')
w.writeheader();w.writerows(observations)
for (profile,star), ap in sorted(balances.items()):
    print(profile,star,len(ap),round(median(ap),1),sum(n<25 for n in ap),sum(n>=500 for n in ap),file=sys.stderr)
