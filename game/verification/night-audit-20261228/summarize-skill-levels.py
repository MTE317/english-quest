"""Union of independent native endpoint fixtures by skill ID and actual level.
Earlier endpoint table is the verified level1/max evidence registry; intermediate
runs add levels2..max-1 with explicit separate dedicated triggers. Never assume
all levels scale monotonically from mere effect presence, or combinations tested."""
from pathlib import Path
import argparse,csv,json,gzip,collections
def read(p):
 return json.loads(gzip.decompress(p.read_bytes())) if p.suffix=='.gz' else json.loads(p.read_text())
def main(folder):
 master=list(csv.DictReader((folder/'skills-ap.csv').open()))
 expected={(r['id'],lv) for r in master for lv in range(1,int(r['maxLevel'])+1)}
 rows={}
 def add(id,lv,job,kind,source,status,trigger=''):
  k=(id,int(lv));assert k in expected,k
  if status!='effect-observed':return
  rows.setdefault(k,{'id':id,'job':job,'kind':kind,'level':lv,'status':status,'source':source,'trigger':trigger})
 for r in csv.DictReader((folder/'skill-effect-endpoints.csv').open()):
  add(r['id'],r['level'],r['job'],r['kind'],r['source'],r['status'],r.get('trigger',''))
 for suffix in ('','-context4','-context6'):
  path=folder/('skill-probe-intermediate'+suffix+'.json.gz')
  for r in read(path):
   for level in r['levels']:add(r['id'],level['level'],r['job'],r['kind'],'intermediate'+suffix,level['result'],level.get('triggerAction',''))
 for line in (folder.parent/'night-audit-passives/intermediate-passives.jsonl').read_text().splitlines():
  r=json.loads(line)
  assert r['baseline']!=r['withPassive'],r['id']
  add(r['id'],r['level'],r['id'].split('-')[1],'passive','intermediate-dedicated-passive','effect-observed',r['proof'])
 assert not expected-rows.keys(),sorted(expected-rows.keys())
 fields=['id','job','kind','level','status','source','trigger']
 with (folder/'skill-level-effect-ledger.csv').open('w',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
  for key in sorted(rows):w.writerow(rows[key])
 print(len(master),'skills',len(expected),'expected levels',len(rows),'observed',dict(collections.Counter(r['source'] for r in rows.values())))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('folder',type=Path);a=p.parse_args();main(a.folder.resolve())
