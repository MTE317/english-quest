#!/usr/bin/env python3
"""Save measured evidence only; tolerate a single incomplete trailing line while a run is active."""
import json,gzip,sys,subprocess
from pathlib import Path
src=Path(sys.argv[1]);dst=Path(sys.argv[2]);dst.mkdir(parents=True,exist_ok=True)
counts={}
names=['old-settle-b264','old-rng-settle','new-settle','final-settle','rng-0','rng-1','old-economy','new-economy','final-economy','old-battle','old-battle-upper','new-battle-low','new-battle-mid','final-battle-low','final-battle-mid','final-battle-upper','final-battle-12','frozen-all-fixtures','old-natural-100','new-natural-100','final-natural-100','final-natural-long','new-effects-reference','new-effects-3slot','final-effects-reference','final-effects-3slot','final-lowstar-decay','final-rare-route','final-rare-target','earned-boss-final','capped-diagnosis','repaired-diagnosis','fresh-repaired','repaired-natural','repaired-mid-diagnosis','180-natural-diagnosis','180-earned-boss','180-earned-route','final-long-diagnosis']
for n in names:
 f=src/(n+'.jsonl')
 if not f.exists():continue
 rows=[]
 lines=f.read_text().splitlines()
 for i,l in enumerate(lines):
  try:json.loads(l);rows.append(l)
  except json.JSONDecodeError:
   if i!=len(lines)-1:raise
 counts[n]=len(rows)
 (dst/(n+'.jsonl.gz')).write_bytes(gzip.compress(('\n'.join(rows)+'\n').encode(),mtime=0))
for n in ['old-natural-100','new-natural-100','final-natural-100','earned-boss','capped-final','repaired-natural','fresh-repaired','repaired-mid','180-natural','final-long']:
 f=src/(n+'.checkpoint.json')
 if f.exists():(dst/(n+'.checkpoint.json.gz')).write_bytes(gzip.compress(f.read_bytes(),mtime=0))
f=src/'earned-boss-checkpoint.json'
if f.exists():(dst/'earned-boss-checkpoint.json.gz').write_bytes(gzip.compress(f.read_bytes(),mtime=0))
subprocess.run([sys.executable,str(Path(__file__).with_name('summarize.py')),str(src),str(dst)],check=True)
(dst/'manifest.json').write_text(json.dumps({'oldBase':'b264c0f45ad07fbcf770f4a0c3f8dc019eba07f0','preShim':'b12d4e7a','postShim':'b56e1889','counts':counts,'note':'All saved data from synthetic or fresh simulation states. No user save. Post-shim later UI/allowlist changes excluded from these measured engine versions.'},indent=2))
