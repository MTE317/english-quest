"""Summarize zero-seal native expeditions and observed-arrival twins separately."""
import collections
import csv
import json
import pathlib
import statistics
import sys

def write(path, rows):
    with path.open('w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=rows[0].keys(),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def aggregates(rows, keys):
    g=collections.defaultdict(list)
    for r in rows:g[tuple(r[k] for k in keys)].append(r)
    return sorted(g.items())

def main(input, output):
    rs, ts=[],[]
    for f in sorted(input.glob('route-*.json')):
        if not f.stem.rsplit('-',1)[1].isdigit():continue
        x=json.loads(f.read_text())
        rs+=x['rows'];ts+=x['twins']
    assert rs and ts
    assert len({(x['salt'],x['partySeed'],x['seed'],x['arm']) for x in rs})==len(rs)
    routes=[]
    for (salt,arm), rows in aggregates(rs,('salt','arm')):
        base={(x['partySeed'],x['seed']):x for x in rs if x['salt']==salt and x['arm']=='observed'}
        assert base.keys()=={(x['partySeed'],x['seed']) for x in rows}
        routes.append(dict(salt=salt,arm=arm,trials=len(rows),lineages=len({x['partySeed'] for x in rows}),
            clears=sum(x['traversed'] for x in rows),midboss_won=sum(x['midbossWon'] for x in rows),
            final_arrived=sum(x['bossReached'] for x in rows),final_won=sum(x['bossWon'] for x in rows),
            wipes=sum(x['wiped'] for x in rows),questions_p50=statistics.median(x['questions'] for x in rows),
            same_seed_delta_q_p50=statistics.median(x['questions']-base[x['partySeed'],x['seed']]['questions'] for x in rows),
            bought_total=sum(sum(buy['gold'] for buy in x['paid']) for x in rows)))
    duels=[]
    for (salt,role), rows in aggregates(ts,('salt','role')):
        for arm in ['control','HP-only','MP-only','HP-and-MP']:
            cases=[(x['control'],x['control'] if arm=='control' else x['paired'][arm]) for x in rows]
            duels.append(dict(salt=salt,role=role,arm=arm,trials=len(cases),wins=sum(y['outcome']=='win' for x,y in cases),
                gained=sum(y['outcome']=='win' and x['outcome']!='win' for x,y in cases),
                lost=sum(x['outcome']=='win' and y['outcome']!='win' for x,y in cases),
                paired_q_p50=statistics.median(y['questions']-x['questions'] for x,y in cases)))
    output.mkdir(parents=True,exist_ok=True)
    write(output/'paired-routes.csv',routes);write(output/'paired-remaining.csv',duels)

if __name__=='__main__':
    main(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
