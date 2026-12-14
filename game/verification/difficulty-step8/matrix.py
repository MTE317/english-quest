"""Emit the fixed paired discovery, independent holdout and accuracy sensitivity schedule."""
import json

def matrix():
    modes=('beginner','standard','expert','enhancement','enchantment','consumables','saving')
    rows=[]
    def group(mode, rate, starts, cohort):
        for start in starts:
            rows.append(dict(policy=mode,rate=rate,start=start,count=3,cohort=cohort,limit=300))
    for mode in modes:
        group(mode,80,(1,4,7,10),'primary')
        group(mode,80,(101,104),'holdout')
    for mode in modes[:3]:
        for rate in (60,65,95):
            group(mode,rate,(1,4),'sensitivity')
    assert len(rows)==60, len(rows)
    assert len({(x['policy'],x['rate'],x['start']) for x in rows})==len(rows)
    return {'include':rows}

if __name__=='__main__':
    print(json.dumps(matrix(),separators=(',',':')))
