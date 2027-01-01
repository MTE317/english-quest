"""Aggregate actual STEP8 trial evidence, keeping prior holdouts distinct."""
import argparse, collections, csv, gzip, json, pathlib, statistics

p=argparse.ArgumentParser()
p.add_argument("source",type=pathlib.Path)
p.add_argument("--out",type=pathlib.Path,required=True)
a=p.parse_args()
rows=[]
for f in sorted(a.source.glob("*.jsonl")):
    for line in f.read_text().splitlines():
        r=json.loads(line)
        r["sourceFile"]=f.name
        rows.append(r)
assert rows
def group(r):
    return tuple(r[k] for k in ('site','stage','plan','levelPlus','tactical','routeRecovery','routeCarry'))
keys=[(*group(r),r['trial']) for r in rows]
assert len(keys)==len(set(keys)), "duplicate cases"
def win(r):return r['outcome'] in ('win','clear')
def used(r):return r['carry']['total']-r['carry']['remainingTotal']
def battles(r):return r.get('routeBattles',1)
def blocked(r):return sum(b['blocked'] for b in r.get('battles',[r]))
for r in rows:
    c=r['carry']
    assert r["kind"]=="arena" and r["site"].startswith("champion_arena_") and r["stage"] in ("standard","counter","rich")
    assert c["total"]==(20 if r["tactical"] else 19)
    t=r["tuning"][0]["after"]; e=r["enemy"]; assert all(e[k]==t[k] for k in ("hp","str","mag","actions"))
    assert e["actions"]==2
    assert c['total']<=20 and c['remainingTotal']==sum(c['remaining'].values())
    assert c['total']==sum(c['initial'].values())
    assert used(r)==sum(c['used'].values())
    for id,n in c['initial'].items():assert n-c['remaining'].get(id,0)==c['used'].get(id,0)
    assert r['outcome'] in ('win','loss','clear','timeout','retreat')
groups=collections.defaultdict(list)
for r in rows:groups[group(r)].append(r)
a.out.mkdir(parents=True,exist_ok=True)
with (a.out/'summary.csv').open('w',newline='') as fp:
    w=csv.writer(fp,lineterminator='\n')
    w.writerow(['site','stage','plan','levelPlus','tactical','routeRecovery','routeCarry','n','wins','win_pct','meanItemsUsed','meanWinItems','medianQuestions','timeouts','blocked'])
    for k,rs in sorted(groups.items()):
        ws=[r for r in rs if win(r)]
        w.writerow([*k,len(rs),len(ws),round(100*len(ws)/len(rs),1),round(statistics.mean(map(used,rs)),1),round(statistics.mean(map(used,ws)),1) if ws else '',statistics.median(r['questions'] for r in rs),sum(r['outcome']=='timeout' for r in rs),sum(map(blocked,rs))])
with gzip.GzipFile(filename=str(a.out/'trials.csv.gz'),mode='wb',mtime=0) as zipf:
    import io
    with io.TextIOWrapper(zipf,encoding='utf-8',newline='') as fp:
        w=csv.writer(fp,lineterminator='\n')
        w.writerow(['site','stage','plan','levelPlus','tactical','routeRecovery','routeCarry','trial','outcome','itemsUsed','itemsLeft','questions','correct','rounds','battleCount','blocked','lastEnemies'])
        for r in rows:
            b=r.get('battles',[])
            w.writerow([*group(r),r['trial'],r['outcome'],used(r),r['carry']['remainingTotal'],r['questions'],r['correct'],r['rounds'],battles(r),blocked(r),'+'.join(b[-1]['enemies']) if b else r.get('enemy',{}).get('id')])
for kind in ['expedition','arena']:
    rs=[r for r in rows if r['kind']==kind]
    for i in range(0,len(rs),36 if kind=='expedition' else 48):
        size=36 if kind=='expedition' else 48
        path=a.out/f'{kind}-{i//size+1:02}.jsonl.gz'
        with gzip.GzipFile(filename=str(path),mode='wb',mtime=0) as fp:
            for r in rs[i:i+size]:fp.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
print('STEP8',len(rows),'routes',sum(r['kind']=='expedition' for r in rows),'arena',sum(r['kind']=='arena' for r in rows),'battles',sum(map(battles,rows)),'questions',sum(r['questions'] for r in rows),'correct',sum(r['correct'] for r in rows),'blocked',sum(map(blocked,rows)),'timeouts',sum(r['outcome']=='timeout' for r in rows))
for k,rs in sorted(groups.items()):
    ws=[r for r in rs if win(r)]
    print(*k,f'{len(ws)}/{len(rs)}','won used',round(statistics.mean(map(used,ws)),1) if ws else '-')
