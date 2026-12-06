"""Repeat reduced simulations twice; default full reports are never overwritten."""
import os,subprocess,hashlib,pathlib,json,tempfile
base=pathlib.Path(__file__).resolve().parent
outputs=[]
with tempfile.TemporaryDirectory(prefix='eq-enchant-repro-') as temp:
 for suffix in ['a','b']:
  out=pathlib.Path(temp)/suffix;out.mkdir()
  env={**os.environ,'EQ_OUTPUT':str(out),'EQ_ROLL_N':'2000','EQ_SUPPLY_N':'8','EQ_UNIQUE_N':'10','EQ_EXTRA_N':'2000'}
  for script in ['rolls.mjs','supply.mjs','extra.mjs','combat.mjs','probes.mjs']:
   subprocess.run(['node',str(base/script)],env=env,check=True,stdout=subprocess.DEVNULL)
  outputs.append({p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.iterdir()) if p.is_file()})
 assert outputs[0]==outputs[1], [k for k in outputs[0] if outputs[0][k]!=outputs[1].get(k)]
 result={'identical':True,'files':len(outputs[0]),'baseline':json.loads((base/'proposal.json').read_text())['baseline'],'conditions':{'rollN':2000,'supplyN':8,'uniqueN':10,'extraN':2000},'hashes':outputs[0]}
 (base/'results/reproducibility.json').write_text(json.dumps(result,indent=2)+'\n')
 print('Reproducibility matched',len(outputs[0]),'files')
