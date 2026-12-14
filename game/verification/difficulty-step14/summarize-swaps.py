"""Export owned and controlled comparisons with denominators kept separate."""
import collections
import csv
import json
import pathlib
import statistics
import sys
source=pathlib.Path(sys.argv[1]); dest=pathlib.Path(sys.argv[2])

def write(name, rows):
    if not rows:return
    with (dest/name).open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader();w.writerows(rows)

numbers=('hp','mp','str','dex','mag','mnd','def','res','spd','luk','normal','heal','spell','weight')
battle=collections.defaultdict(list)
table=[];groups=collections.defaultdict(list)
for file in sorted([*source.glob('owned-*.json'), *source.glob('controlled-*.json')]):
    mode,star,*t=file.stem.split('-')
    kind=t[0] if t else 'rarity'
    j=json.loads(file.read_text())
    for r in j['rows']:
        def stat(which,key):
            spot=r[which]
            n=spot.get('weight') if key=='weight' and mode=='controlled' else spot['stats'].get(key)
            return n
        quality=r.get('quality',r.get('tierGroup'))
        a,b=r['old'],r['new']
        base=dict(mode=mode,contrast=kind,star=int(star),stage=r['stage'],party_seed=r['partySeed'],job=r['job'],slot=r['slot'],
                old_id=a['id'],old_name=a['name'],old_star=a['star'],old_quality=a.get('quality',a.get('tier')),
                old_enh=a['enh'],old_element=a.get('element'),old_fixed=json.dumps(a['fixed'],ensure_ascii=False),old_affixes=json.dumps(a['affixes'],ensure_ascii=False),
                new_id=b['id'],new_name=b['name'],new_star=b['star'],new_quality=b.get('quality',b.get('tier')),
                new_enh=b['enh'],new_element=b.get('element'),new_fixed=json.dumps(b['fixed'],ensure_ascii=False),new_affixes=json.dumps(b['affixes'],ensure_ascii=False),
                quality_group=quality)
        for x in numbers:
            a1=stat('old',x);b1=stat('new',x)
            base['old_'+x]=a1;base['new_'+x]=b1
            base['delta_'+x]=round(b1-a1,3) if a1 is not None and b1 is not None else None
        for z in r['combat']:
            key=mode,kind,int(star),z['role']
            battle[key].append(z)
        base.update(battle_pairs=len(r['combat']),old_wins=sum(z['old']['outcome']=='win' for z in r['combat']),
                    new_wins=sum(z['new']['outcome']=='win' for z in r['combat']))
        table.append(base)
        groups[(mode,kind,int(star))].append(base)
dest.mkdir(parents=True,exist_ok=True)
write('gear-swaps.csv',table)
write('gear-swap-summary.csv',[dict(mode=k[0],contrast=k[1],star=k[2],role=k[3],pairs=len(v),
   old_win=sum(x['old']['outcome']=='win' for x in v),new_win=sum(x['new']['outcome']=='win' for x in v),
   paired_win_gain=sum(x['old']['outcome']!='win' and x['new']['outcome']=='win' for x in v),
   paired_win_loss=sum(x['old']['outcome']=='win' and x['new']['outcome']!='win' for x in v),
   median_question_delta=statistics.median(x['new']['questions']-x['old']['questions'] for x in v),
   median_mp_use_delta=statistics.median(x['new']['mpSpent']-x['old']['mpSpent'] for x in v))
   for k,v in sorted(battle.items())])
print({k:len(v) for k,v in sorted(groups.items())})
