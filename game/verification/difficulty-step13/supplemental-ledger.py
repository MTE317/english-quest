"""Raise coverage only on actual matched effects; retain baseline and gates."""
import argparse
import csv
import json
import sys

p=argparse.ArgumentParser()
p.add_argument('ledger')
p.add_argument('supplemental',nargs='*')
p.add_argument('--select',action='store_true')
a=p.parse_args()
with open(a.ledger,encoding='utf-8',newline='') as f:
    ledger={r['id']:r for r in csv.DictReader(f)}
assert len(ledger)==849
eligible={k for k,r in ledger.items() if r['kind']=='passive' and not r['focusedLv1'] and (
  r['Lv1']!='effect-observed' or r['maxLevelResult']!='effect-observed')}
if a.select:
    print(','.join(sorted(eligible)))
    sys.exit(0)
w=csv.writer(sys.stdout,lineterminator='\n')
w.writerow(('id','job','name','level','baseline','matched_result','matched_trigger','seed'))
done={}
for path in a.supplemental:
    with open(path,encoding='utf-8') as f:
        for row in json.load(f):
            k=row['id']
            assert k in eligible and row['kind']=='passive'
            levels=row['levels']
            assert [v['level'] for v in levels]==sorted({1,int(ledger[k]['maxLv'])})
            for i,v in enumerate(levels):
                key=k,v['level']; baseline=ledger[k]['Lv1' if i==0 else 'maxLevelResult']
                if key in done and done[key][5]=='effect-observed':
                    continue
                trigger=v.get('triggerAction') or ';'.join(v.get('statKeys',[])+v.get('entryEvidence',[]))
                if v['result']=='effect-observed' and not trigger and v.get('normalAttackEvidence'):
                    trigger='native attack matched delta'
                if v['result']=='effect-observed': assert trigger,(k,v)
                done[key]=(k,row['job'],row['name'],v['level'],baseline,v['result'],trigger,v['seed'])
for key in sorted(done):w.writerow(done[key])
