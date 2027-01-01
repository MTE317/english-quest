"""Prior STEP4 same-seed quality +1 and STEP5 evidence. No synthetic outcomes."""
import argparse, collections, csv, gzip, json, pathlib, statistics

p=argparse.ArgumentParser()
p.add_argument("source",type=pathlib.Path)
p.add_argument("--out",type=pathlib.Path,required=True)
a=p.parse_args()
here=pathlib.Path(__file__).parent
rows=[]
for f in sorted(a.source.glob("*.jsonl")):
    if f.name.startswith("smoke-"): continue
    for line in f.read_text().splitlines():
        r=json.loads(line)
        r["sourceFile"]=f.name
        r["version"]="post1107" if f.name.startswith("latest-") else "pre1107"
        r["levelPlus"]=r.get("levelPlus",0)
        r["tactical"]=r.get("tactical",False)
        rows.append(r)
assert len(rows)
keys=[(r['site'],r['stage'],r['plan'],r['trial'],r['version'],r['levelPlus'],r['tactical']) for r in rows]
assert len(keys)==len(set(keys)), "duplicate cases"
prior=[]
with gzip.open(here/'step4-evidence/routes.jsonl.gz','rt') as fp:
    for line in fp:
        r=json.loads(line)
        if r['arm']=='q1':
            r.update(stage='standard',plan='base',version='step4',levelPlus=0,tactical=False,sourceFile='STEP4')
            prior.append(r)
# Match standard Q1 gear and seeds. A/B/C only alter enemies.
for r in rows:
    if r['kind']=='expedition' and r['stage']=='standard':
        x=next(x for x in prior if x['site']==r['site'] and x['trial']==r['trial'])
        assert x['kitKey']==r['kitKey'], (r['site'],x['kitKey'],r['kitKey'])
        assert x['seed']==r['seed']
# No carries over the cap or unaccounted for. Failure returns stock separately.
for r in rows:
    c=r['carry']
    assert c['total']<=20 and c['remainingTotal']==sum(c['remaining'].values())
    assert c['total']-c['remainingTotal']==sum(c['used'].values())
    for id,n in c['initial'].items():assert n-c['remaining'].get(id,0)==c['used'].get(id,0)
    assert r['outcome'] in ('win','loss','clear','timeout','retreat')
def win(r):return r['outcome'] in ('win','clear')
def used(r):return r['carry']['total']-r['carry']['remainingTotal']
def battlecount(r):return r.get('routeBattles',1)
def blocked(r):return sum(b['blocked'] for b in r.get('battles',[r]))
def group(r):return (r['version'],r['site'],r['stage'],r['plan'],r['levelPlus'],r['tactical'])
groups=collections.defaultdict(list)
for r in prior+rows:groups[group(r)].append(r)
a.out.mkdir(parents=True,exist_ok=True)
with (a.out/'summary.csv').open('w',newline='') as fp:
    w=csv.writer(fp,lineterminator='\n');w.writerow(['version','site','stage','plan','levelPlus','tactical','n','wins','win_pct','meanItemsUsed','meanWinItems','medianQuestions','timeouts','blocked'])
    for k,rs in sorted(groups.items()):
        ws=[r for r in rs if win(r)]
        w.writerow([*k,len(rs),len(ws),round(100*len(ws)/len(rs),1),round(statistics.mean(map(used,rs)),1),round(statistics.mean(map(used,ws)),1) if ws else '',statistics.median(r['questions'] for r in rs),sum(r['outcome']=='timeout' for r in rs),sum(map(blocked,rs))])
with (a.out/'trials.csv').open('w',newline='') as fp:
    w=csv.writer(fp,lineterminator='\n');w.writerow(['version','site','stage','plan','levelPlus','tactical','trial','outcome','itemsUsed','itemsLeft','questions','correct','rounds','battleCount','blocked','lastEnemies','tuned'])
    for r in prior+rows:
        b=r.get('battles',[])
        w.writerow([*group(r),r['trial'],r['outcome'],used(r),r['carry']['remainingTotal'],r['questions'],r['correct'],r['rounds'],battlecount(r),blocked(r),'+'.join(b[-1]['enemies']) if b else r.get('enemy',{}).get('id'),json.dumps([t for x in b for t in x.get('tuning',[])] if b else r.get('tuning',[]),separators=(',',':'))])
# Keep each compressed evidence chunk small enough to upload.
for kind in ['expedition','arena']:
    rs=[r for r in rows if r['kind']==kind]
    for i in range(0,len(rs),48):
        path=a.out/f'{kind}-{i//48+1:02}.jsonl.gz'
        with gzip.GzipFile(filename=str(path),mode='wb',mtime=0) as fp:
            for r in rs[i:i+48]:fp.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
print('STEP5',len(rows),'routes',sum(r['kind']=='expedition' for r in rows),'arena',sum(r['kind']=='arena' for r in rows),'battles',sum(map(battlecount,rows)),'questions',sum(r['questions'] for r in rows),'correct',sum(r['correct'] for r in rows),'blocked',sum(map(blocked,rows)),'timeouts',sum(r['outcome']=='timeout' for r in rows),'prior matched',len(prior))
for site in sorted({r['site'] for r in rows}):
    print(site)
    for k,rs in sorted(groups.items()):
        if k[1]!=site:continue
        ws=[r for r in rs if win(r)]
        print(' ',k[0],k[2],k[3],'Lv+'+str(k[4]),'tac' if k[5] else '',f'{len(ws)}/{len(rs)}','won used',round(statistics.mean(map(used,ws)),1) if ws else '-')
