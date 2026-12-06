"""成果物の整合性。--reproduce では全計算を再実行しバイト単位で比較する。"""
import csv,hashlib,json,pathlib,re,subprocess,sys
here=pathlib.Path(__file__).resolve().parent
repo=here.parents[2]
def digest():
 return {str(p.relative_to(here)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((here/'results').glob('*')) if p.is_file()}
def rows(name):return list(csv.DictReader((here/'results'/name).open(encoding='utf-8')))
if '--reproduce' in sys.argv:
 before=digest()
 for name in ['run.mjs','extra-probes.mjs','map-probe.mjs']:
  subprocess.run(['node',str(here/name)],cwd=repo,check=True,stdout=subprocess.DEVNULL)
 assert before==digest(),'再現時にCSV/JSONが変わりました'
 subprocess.run([sys.executable,str(here/'report.py')],check=True)
p=json.loads((here/'proposal.json').read_text())
m=json.loads((here/'results/manifest.json').read_text())
mm=json.loads((here/'results/map-manifest.json').read_text())
assert m['runtimeFingerprint']==mm['sourceFingerprint']
assert m['fullFactorialCases']==sum(int(r['n'])for r in rows('factorial-summary.csv'))
assert len(rows('weapons.csv'))==16
assert len(rows('stage-weapons.csv'))==924
assert len(rows('dual-pairs.csv'))==7560
assert len(rows('unique-audit.csv'))==361
assert len(rows('map-probe.csv'))==mm['rows']
assert sum(int(r['runs'])for r in rows('map-probe.csv'))==mm['trials']
for r in rows('map-probe.csv'):
 assert 0<=float(r['completion'])<=1
 if float(r['completion'])==0:assert r['answersOnSuccess']==''
 if r['ciLow']:assert float(r['ciLow'])<=float(r['completion'])+1e-12<=float(r['ciHigh'])+1e-12
for path in (here/'results').glob('*.csv'):
 rr=list(csv.DictReader(path.open(encoding='utf-8')))
 for r in rr:
  assert None not in r,f'列数不一致 {path}'
  assert not any(v in ('NaN','Infinity','-Infinity','undefined')for v in r.values()),f'非有限値 {path}'
for doc in here.glob('*.md'):
 for target in re.findall(r'\]\(([^)]+)\)',doc.read_text()):
  if not re.match(r'\w+://',target):assert (here/target.split('#')[0]).exists(),target
print('成果物整合性OK:',len(digest()),'result files')
