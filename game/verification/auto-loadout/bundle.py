#!/usr/bin/env python3
"""Bundle candidate-A evidence without duplicate overlap between time-limited shards."""
import argparse,json,gzip,subprocess,sys
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('dest');args=p.parse_args()
src=Path(args.source);dst=Path(args.dest);dst.mkdir(parents=True,exist_ok=True)
def read(names,filter_=lambda r:True):
    for f in names:
        path=src/f
        if not path.exists():continue
        lines=path.read_text().splitlines()
        for i,line in enumerate(lines):
            try:r=json.loads(line)
            except json.JSONDecodeError:
                if i!=len(lines)-1:raise
                continue
            if filter_(r):yield r
def dedup(rows):
    seen={}
    for r in rows:
        k=tuple(r.get(z) for z in ['kind','mode','star','job','profile','locked','variant','role','site','floor','seed','accuracy','pressure'])
        if k not in seen:seen[k]=r
        elif r['kind']=='battle':
            old=seen[k]
            if old!=r:raise ValueError(f'conflicting repeated battle {k}')
    return list(seen.values())
def dump(name,rows):
    f=dst/(name+'.jsonl.gz'); plain=dst/(name+'.jsonl')
    blob=''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows).encode()
    f.write_bytes(gzip.compress(blob,mtime=0))
    plain.write_bytes(blob)
    return plain
def summarize(label,paths):
    outdir=dst/label
    subprocess.run([sys.executable,str(Path(__file__).with_name('summarize.py')),str(outdir),*map(str,paths)],check=True)
allm=dedup(read(['old-all.jsonl','final-all.jsonl','final-all-4.jsonl','final-all-7.jsonl','final-all-10.jsonl']))
battle=dedup(list(read(['old-battle.jsonl'],lambda r:r['star']<=3 and r['job'] in ['warrior','white_mage']))+list(read(['final-old-battle-rest.jsonl','final-battle.jsonl','final-battle-upper.jsonl'])))
pressure=list(read(['final-pressure.jsonl']))
load=list(read(['final-load-equipment.jsonl','final-load-stones.jsonl','final-load-both.jsonl']))
exact=list(read(['final-exact-gear.jsonl']))
cpu=list(read(['final-cpu-equipment.jsonl','final-cpu-both.jsonl']))
bpressure=list(read(['B-pressure.jsonl']))
bcpu=list(read(['B-cpu-equipment.jsonl','B-cpu-both.jsonl']))
battached=list(read(['B-attached-equipment.jsonl','B-attached-stones.jsonl','B-attached-both.jsonl']))
ball=dedup(read(['B-all-1.jsonl','B-all-5.jsonl','B-all-9.jsonl']))
for label,rows in [('all',allm),('battle',battle),('pressure',pressure),('load',load),('exact',exact),('cpu',cpu),('B-pressure',bpressure),('B-cpu',bcpu),('B-attached',battached),('B-all',ball)]:
    if not rows:continue
    path=dump(label,rows)
    summarize(label+'-summary',[path])
    path.unlink()
manifest=json.loads((src/'manifest.json').read_text())
if (src/'B-code-hashes.txt').exists():
    manifest['candidateBCodeSHA256']={line.strip().split()[-1].split('/')[-1]:line.split()[0] for line in (src/'B-code-hashes.txt').read_text().splitlines()}
for name in ['B-pressure-compare.json','B-cpu-compare.json','B-all-compare.json']:
    if (src/name).exists():(dst/name).write_bytes((src/name).read_bytes())
manifest['savedCounts']={k:len(v) for k,v in [('all',allm),('battle',battle),('pressure',pressure),('load',load),('exact',exact),('cpu',cpu),('B-pressure',bpressure),('B-cpu',bcpu),('B-attached',battached),('B-all',ball)]}
(dst/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
