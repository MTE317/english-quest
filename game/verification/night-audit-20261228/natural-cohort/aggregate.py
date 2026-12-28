#!/usr/bin/env python3
"""Summarize explicitly selected earned campaign archives without counting dependent prefixes twice.
Manifest columns: series, initial_seed, accuracy, policy, archive, case_file, status, fork_trip.
Sources may be a directory or .tar.gz of a named checkpoint. Paths are relative to manifest.
An archive can contain many trajectories; case_file is required if multiple caseFile labels exist.
Missing telemetry is reported with field coverage, never inferred as zero."""
import argparse,csv,gzip,json,pathlib,statistics,tarfile,collections
P=argparse.ArgumentParser();P.add_argument('manifest');P.add_argument('outdir');P.add_argument('--archive-root',type=pathlib.Path);args=P.parse_args()
manifest=pathlib.Path(args.manifest);out=pathlib.Path(args.outdir);out.mkdir(parents=True,exist_ok=True)

def read_archive(path):
    if path.is_file() and path.name.endswith(('.jsonl','.jsonl.gz')):
        fs={path.name:path.read_bytes()}
    elif path.is_dir():
        fs={str(f.relative_to(path)): f.read_bytes() for f in path.rglob('*') if f.is_file() and (f.name.endswith(('.jsonl','.jsonl.gz','.checkpoint.json','checkpoint.json.gz','checkpoints.json.gz'))) }
    else:
        with tarfile.open(path,'r:*') as t:
            fs={m.name:t.extractfile(m).read() for m in t.getmembers() if m.isfile() and m.name.endswith(('.jsonl','.jsonl.gz','.checkpoint.json','checkpoint.json.gz','checkpoints.json.gz'))}
    return fs
def decode(p,b):return gzip.decompress(b) if p.endswith('.gz') else b
def load_rows(path,case):
    fs=read_archive(path);logs=[(n,b) for n,b in fs.items() if n.endswith(('.jsonl','.jsonl.gz'))]
    if len(logs)!=1:raise ValueError(f'{path}: expected one raw log, got {list(n for n,b in logs)}')
    name,b=logs[0]; records=[json.loads(l) for l in decode(name,b).splitlines() if l.strip()]
    all_cases=sorted({r['caseFile'] for r in records if r.get('caseFile')})
    if len(all_cases)>1 and not case:raise ValueError(f'{path}: choose one caseFile {all_cases}')
    if case:records=[r for r in records if r.get('caseFile')==case]
    rows=[r for r in records if r.get('type')=='trip']
    if not rows:raise ValueError(f'{path}: no rows')
    return rows
def observed_sum(rows,key,subkey=None):
    values=[]
    for r in rows:
        v=r.get(key)
        if subkey is not None:v=v.get(subkey) if isinstance(v,dict) else None
        if isinstance(v,(int,float)):values.append(v)
    return {'observed':len(values),'sum':sum(values) if values else None}
def stats(rows):
    out={'trips':len(rows),'outcomes':dict(collections.Counter(r['outcome'] for r in rows)),
         'battles':sum(r['battles'] for r in rows),'wins':sum(r['won'] for r in rows),
         'questions':sum(r['q'] for r in rows),'correct':sum(r['correct'] for r in rows),
         'first_trip':rows[0]['trip'],'last_trip':rows[-1]['trip'],'entry_level':rows[0]['startLvs'][0],
         'end_level':rows[-1]['lvs'][0],'entered_star':max(r['star'] for r in rows),
         'reached_star':rows[-1]['reached'],'boss_star':rows[-1]['finalBossStar'],
         'map20_clear':bool(rows[-1].get('endgameMainCleared',False)),
         'discovered':rows[-1]['discovered'],'regions':rows[-1]['regions'],
         'entry_gold':rows[0]['startGold'],'end_gold':rows[-1]['gold'],
         'net_gold':sum(r['goldDelta'] for r in rows),'gross_gold':observed_sum(rows,'lootGold'),
         'gross_party_xp':observed_sum(rows,'awardedXp'),'gross_party_ap':observed_sum(rows,'awardedAp'),
         'weapon_stars_at_entry':rows[0].get('startWeaponStars'),'end_weapons':rows[-1].get('weapon'),
         'drawn_gear':observed_sum(rows,'drawnGear'),'banked_gear':observed_sum(rows,'retainedGear'),
         'dismantled':observed_sum(rows,'dismantledGear'),
         'paid_effect_gold':observed_sum(rows,'spentEffects'),
         'actual_wipe_true':sum(r.get('wiped') is True for r in rows),
         'wipe_observed_trips':sum(isinstance(r.get('wiped'),bool) for r in rows),
         'loss_unknown_wipe':sum(r['outcome']=='loss' and not isinstance(r.get('wiped'),bool) for r in rows),
         'end_materials':rows[-1].get('materials',{}),
         'material_spend_observed_trips':sum('materialSpend'in r for r in rows),
         'town_costs':{k:observed_sum(rows,'spentTown',k) for k in ['shop','enhance','habitat','claims','sales']},
         'item_use':dict(collections.Counter({k:sum(r.get('itemUse',{}).get(k,0) for r in rows) for k in set().union(*(set(r.get('itemUse',{})) for r in rows))})),
         'learning_unique':rows[-1].get('seen'),'learning_introduced':rows[-1].get('introduced'),'learning_mastered_current':rows[-1].get('mastered')}
    for field in ['gross_gold','gross_party_xp','gross_party_ap','drawn_gear','banked_gear','dismantled','paid_effect_gold']:
        out[field+'_observed_trips']=out[field]['observed']
    out['correct_realized']=out['correct']/out['questions'] if out['questions'] else None
    out['trip_questions_median']=statistics.median(r['q'] for r in rows)
    v=sorted(r['q'] for r in rows);out['trip_questions_p90']=v[max(0,int((len(v)*.9+0.999999))-1)]
    return out
detail=[];seen=set()
for m in csv.DictReader(manifest.open(newline='')):
    key=m['series'];assert key not in seen;seen.add(key)
    paths=[pathlib.Path(p) for p in m['archive'].split('|')]
    paths=[p if p.is_absolute() else (args.archive_root or manifest.parent)/p for p in paths]
    rows=[r for path in paths for r in load_rows(path,m.get('case_file',''))]
    assert [r['trip'] for r in rows]==list(range(1,len(rows)+1)),(paths, rows[0]['trip'],rows[-1]['trip'],len(rows))
    full=stats(rows)
    fork=int(m.get('fork_trip') or 0);assert 0<=fork<len(rows)
    # Accuracy and actual seed tag consistently preserved across the raw lineage.
    assert all(abs(r['accuracy']-float(m['accuracy']))<1e-9 for r in rows),(key,'accuracy mismatch')
    stars={}
    for star in range(1,13):
      group=[r for r in rows if r['star']==star]
      if not group:continue
      t=stats(group);pre=rows[:group[0]['trip']-1];t['before_first_battles']=sum(r['battles'] for r in pre);t['before_first_questions']=sum(r['q'] for r in pre)
      stars[str(star)]=t
    detail.append({'manifest':m,'full':full,'byStar':stars,'postFork':stats(rows[fork:]) if fork else None})
(out/'cohorts.json').write_text(json.dumps(detail,indent=2,ensure_ascii=False)+'\n')
with (out/'cohorts.csv').open('w',newline='') as f:
    fields=['series','initial_seed','accuracy','policy','status','fork_trip','trips','battles','wins','questions','correct_realized','end_level','entered_star','reached_star','boss_star','map20_clear','discovered','regions','actual_wipe_true','wipe_observed_trips','loss_unknown_wipe','end_gold','gross_gold','paid_effect_gold','drawn_gear','drawn_gear_observed_trips','banked_gear','banked_gear_observed_trips','dismantled','dismantled_observed_trips','learning_introduced','learning_unique','learning_mastered_current']
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
    for x in detail:
        d={**x['manifest'],**x['full']}
        w.writerow({k:d[k]['sum'] if isinstance(d.get(k),dict) and 'sum'in d[k] else d.get(k) for k in fields})
with (out/'by-star.csv').open('w',newline='') as f:
    fields=['series','initial_seed','accuracy','policy','star','trips','first_trip','before_first_battles','before_first_questions','entry_level','end_level','battles','wins','questions','trip_questions_median','trip_questions_p90','actual_wipe_true','wipe_observed_trips','loss_unknown_wipe','entry_gold','end_gold','net_gold','gross_gold','gross_party_xp','gross_party_ap','drawn_gear','drawn_gear_observed_trips','banked_gear','banked_gear_observed_trips','dismantled','dismantled_observed_trips','paid_effect_gold']
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
    for x in detail:
        for star,s in x['byStar'].items():
            d={**x['manifest'],**s,'star':star}
            w.writerow({k:d[k]['sum'] if isinstance(d.get(k),dict) and 'sum'in d[k] else d.get(k) for k in fields})
print(f'{len(detail)} selected lineages/stages; {len(set(x["manifest"]["initial_seed"] for x in detail))} distinct initial seed labels; dependent fork count={sum(bool(x["postFork"]) for x in detail)}. Labels are experimental groups, not success-rate denominator.')
