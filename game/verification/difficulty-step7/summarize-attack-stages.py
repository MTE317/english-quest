"""Combine seven attack-summary JSON results. Input requires exact C and all stages."""
import csv
import json
import sys
from pathlib import Path

folder,out=map(Path,sys.argv[1:3])
summary=[json.loads((folder/f'summary-{star}.json').read_text()) for star in range(1,8)]
rows=[]
for star,s in enumerate(summary,1):
    assert s['totals']['itemIds']==24 and s['totals']['itemIdsMeasured']==24
    assert all(r['star']==star for r in s['complete'])
    assert {r['stage'] for r in s['coverageSummary']}=={'S0','S1','S2','S3','S4'}
    assert all(r['paidIds']==0 for r in s['coverageSummary'] if r['stage']=='S0')
    for r in s['complete']:
        powers=r['candidate']
        assert [p['multiplier'] for p in powers]==[.5,.75,1,1.25,1.5,'C']
        for p in powers:
            rows.append({**{k:v for k,v in r.items() if k!='candidate'},**p})
with out.open('w',newline='') as f:
    w=csv.DictWriter(f,list(rows[0]))
    w.writeheader()
    w.writerows(rows)
print(sum(s['totals']['pairedCases'] for s in summary),'same-state comparisons;',len(rows),'effect rows')
