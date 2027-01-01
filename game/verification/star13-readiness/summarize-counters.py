"""STEP4 verification output (run from repo root). No production mutations."""
import argparse, collections, csv, glob, gzip, json, pathlib, statistics
p=argparse.ArgumentParser()
p.add_argument('input',default='/tmp/eq-step4',nargs='?')
p.add_argument('--out')
args=p.parse_args()
root=pathlib.Path(args.input)
arms=['q0','q1','upper','weak','status','stones','combined','futureRace','oneStone','statusOneStone']
sites=['map1_old_road','map2_old_catacombs','map2_stoneguard_pass','map2_forest_king_gate','map2_windward_trail','map3_coral_shoals','map9_drift_beach']
names={n['id']:n['name'] for f in glob.glob('data/world_map*.json') for n in json.load(open(f))['nodes']}
raw=[]
for f in sorted(root.glob('*.jsonl')):
    if not f.name.startswith(('q0-','q1-','arms-','future-')):continue
    for line in f.open():
        if not line.endswith('\n'):continue
        r=json.loads(line)
        r['arm']=r.get('arm',f.name.split('-')[0])
        raw.append(r)
dedup={}
for r in raw:
    key=(r["site"],r["arm"],r["trial"])
    if key in dedup:
        assert {k:v for k,v in r.items() if k!="provenance"}=={k:v for k,v in dedup[key].items() if k!="provenance"},key
    else:dedup[key]=r
raw=list(dedup.values())
by={}
for r in raw:
    key=(r['site'],r['arm'],r['trial'])
    assert key not in by,key
    by[key]=r
    c=r['carry']
    assert r['site'] in sites and r['arm'] in arms
    assert c['total']==19 and sum(c['counts'].values())==19
    assert sum(c['initial'].values())-sum(c['remaining'].values())==sum(c['used'].values())
    assert all(c['initial'].get(k,0)-c['remaining'].get(k,0)==c['used'].get(k,0) for k in c['initial'])
    assert all(c['used'].get(k,0)==r['fieldUse'].get(k,0)+r['battleUse'].get(k,0) for k in c['initial'])
    assert r['provenance']['data']=='1bf8e6539b6cde31e27fe427354df87a5c83a725'
    assert r['provenance']['engine']=='db1da5cb6e5dc4556754497c76f945d16b755056'
    base=by.get((r['site'],'q0',r['trial']))
    if base:assert r['seed']==base['seed']
    assert not any(x['blocked'] for x in r['battles'])
for r in raw:
    base=by.get((r['site'],'q0',r['trial']))
    if base:assert r['seed']==base['seed'],(r['site'],r['arm'],r['trial'])
    assert len({x['kitKey'] for x in raw if x['site']==r['site'] and x['arm']==r['arm']})==1
def agg(r):
    s=collections.Counter();pol=collections.Counter();skills=collections.Counter()
    for b in r['battles']:
        diag=b.get('diagnostics') or {}
        s.update(diag.get('statuses',{}));pol.update(diag.get('policy',{}));skills.update(diag.get('skills',{}))
    last=r['battles'][-1];c=r['carry'];primary=r.get('primary') or {}
    b0=by.get((r['site'],'q0',r['trial']))
    same=all(a['enemies']==b['enemies'] for a,b in zip(b0['battles'],r['battles'])) if b0 else None
    return dict(site=r['site'],name=names[r['site']],star=r['star'],arm=r['arm'],trial=r['trial'],outcome=r['outcome'],battles=r['routeBattles'],questions=r['questions'],correct=r['correct'],knockouts=r['boardKnockouts'],remaining=c['remainingTotal'],**{'left_'+k:v for k,v in c['remainingCounts'].items()},weak_hits=sum(b['weaknessHits'] for b in r['battles']),resist_hits=sum(b['resistedHits'] for b in r['battles']),counter_actions=sum(pol.values()) if r['arm'] not in ('q0','q1') else None,enemy_statuses=json.dumps(s,ensure_ascii=False,separators=(',',':')) if r['arm'] not in ('q0','q1') else '',skills=json.dumps(skills,ensure_ascii=False,separators=(',',':')) if r['arm'] not in ('q0','q1') else '',last_role=last['role'],last_enemies='|'.join(last['enemies']),last_pre_hp_pct=round(100*last['vitalsBefore']['hp']/last['vitalsBefore']['health'],1),last_pre_mp_pct=round(100*last['vitalsBefore']['mp']/last['vitalsBefore']['mana'],1),target=primary.get('id',''),target_reached=any(primary.get('id') in b['enemies'] for b in r['battles']) if primary else None,upper_count=sum(x['reason']=='upper' for x in r.get('changes',[])),stone_count=sum(bool(x.get('item')) for x in r.get('stones',[])),race_count=sum(x.get('kind')=='race' for x in r.get('stones',[])),future_stone_count=sum(bool(x.get('future')) for x in r.get('stones',[])),formation_prefix_equal=same,seed=r['seed'],kit_key=r['kitKey'])
rows=[agg(r) for r in sorted(raw,key=lambda x:(sites.index(x['site']),arms.index(x['arm']),x['trial']))]
print('completed',len(rows),'expected',162,'battles',sum(r['battles'] for r in rows),'questions',sum(r['questions'] for r in rows))
def fmt(rs):return f"{sum(r['outcome']=='clear' for r in rs)}/{len(rs)}" if rs else '—'
print('site',*arms,sep=' | ')
for s in sites:
    print(names[s],*[fmt([r for r in rows if r['site']==s and r['arm']==a]) for a in arms],sep=' | ')
print('TOTAL',*[fmt([r for r in rows if r['arm']==a]) for a in arms],sep=' | ')
for a in arms:
    rs=[r for r in rows if r['arm']==a]
    if not rs:continue
    print(a,'losses',collections.Counter(r['last_role'] for r in rs if r['outcome']=='loss'),'avg items remaining',round(statistics.mean(r['remaining'] for r in rs),1),'mean weak hits',round(statistics.mean(r['weak_hits'] for r in rs),1),'actual statuses',sum(sum(json.loads(r['enemy_statuses']).values()) for r in rs if r['enemy_statuses']) if a not in ('q0','q1') else 'not observed','stone count',sum(r['stone_count'] for r in rs),'race stones',sum(r['race_count'] for r in rs),'same prefix',sum(r['formation_prefix_equal'] is True for r in rs),'of',len(rs))
print('STONES BY SITE')
for r in raw:
    if r['trial']==0 and r['arm'] in ['stones','combined','futureRace','oneStone','statusOneStone']:
        print(r['site'],r['arm'],[(s['job'],s.get('kind'),s.get('target'),s.get('unlock'),s.get('future')) for s in r['stones']])
if args.out:
    expected={(s,a,t) for s in sites for a in arms[:7] for t in range(3)}|{(s,'futureRace',t) for s in sites[:3] for t in range(3)}|{(sites[0],a,t) for a in ['oneStone','statusOneStone'] for t in range(3)}
    assert set(by)==expected,('missing',sorted(expected-set(by)),'unexpected',sorted(set(by)-expected))
    out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    with (out/'routes.csv').open('w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
    with (out/'routes.jsonl.gz').open('wb') as f:
        with gzip.GzipFile(fileobj=f,mode='wb',mtime=0,filename='') as z:
            for r in sorted(raw,key=lambda x:(sites.index(x['site']),arms.index(x['arm']),x['trial'])):
                z.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
