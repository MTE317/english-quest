import collections, csv, json, math, pathlib, sys
source, out = map(pathlib.Path, sys.argv[1:])
out.mkdir(exist_ok=True)
totals = collections.defaultdict(collections.Counter)
ids = collections.defaultdict(set)
cells = collections.defaultdict(set)
paths=sorted(source.glob('single-*.jsonl'))
expected={f'single-{phase}-{index}.jsonl' for phase in ('screen','holdout') for index in range(32)}
actual={path.name for path in paths}
if expected!=actual:
    raise ValueError(f'missing shards: {sorted(expected-actual)}; unexpected: {sorted(actual-expected)}')
metrics = 'n wins losses timeouts other questions rounds hpSpent mpSpent initialDamagePct itemsUsed knockouts endingKnockouts incapacitations enemyActions'.split()
with (out/'cells.jsonl').open('w') as full:
    for path in paths:
        phase = path.name.split('-')[1]
        for line in path.open():
            r = json.loads(line)
            key=tuple(r[n] for n in ('id','star','grade','stage','accuracy','composition','party','partySeed','fixture'))
            if key in cells[phase] or r['n']!=4 or r['n']!=sum(r[m] for m in ('wins','losses','timeouts','other')):
                raise ValueError(f'invalid or duplicate condition: {path.name} {key}')
            cells[phase].add(key)
            ids[phase].add(r['id'])
            full.write(json.dumps(dict(phase=phase, **r), separators=(',', ':'))+'\n')
            k = tuple(r[n] for n in ['star','grade','stage','accuracy','composition','fixture'])
            for phase_group in (phase,'pooled'):
                t = totals[(phase_group,*k)]
                t.update({m:r[m] for m in metrics})
                if r['target'] is not None:
                    t['expectedWins'] += r['n'] * r['target']
                    t['targetN'] += r['n']
assert set(ids)=={'screen','holdout'} and all(len(x)==245 for x in ids.values())
assert ids['screen']==ids['holdout'] and cells['screen']==cells['holdout']
with (out/'summary.csv').open('w') as f:
    w=csv.writer(f)
    w.writerow(['phase','star','grade','stage','accuracy','composition','fixture',*metrics,'winsPct','ci95Low','ci95High','minWinsPctIfUnresolvedLost','maxWinsPctIfUnresolvedWon','targetPct','gapPp'])
    for k,t in sorted(totals.items()):
        n=t['n']; decisive=t['wins']+t['losses']; p=t['wins']/decisive if decisive else None
        if p is None: lo=hi=None
        else:
            z=1.95996398454; q=z*z/decisive
            mid=(p+q/2)/(1+q); delta=z*math.sqrt((p*(1-p)+q/4)/decisive)/(1+q)
            lo=max(0,mid-delta); hi=min(1,mid+delta)
        target=t['expectedWins']/n if t['targetN']==n else None
        w.writerow([*k,*[t[m] for m in metrics],None if p is None else p*100,None if lo is None else lo*100,None if hi is None else hi*100,100*t['wins']/n,100*(t['wins']+t['timeouts']+t['other'])/n,None if target is None else target*100,None if p is None or target is None else (p-target)*100])
