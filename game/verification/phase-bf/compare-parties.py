#!/usr/bin/env python3
"""Compare complete, explicitly synthetic 6-member builds against the balanced base six."""
import argparse,collections
from summarize import read,index,pairedrows,write
RELEASE=('enemyProfileRevision','enemyBehaviorRevision','enemyBossRevision',
         'enemyBossReleaseIds','enemyIndividualReleaseIds','bossPlacements','individualPlacements','ordinaryProfiles')
MODES=('balanced','physical','magic','defense_support','status','custom')

def compare(rows):
    groups=collections.defaultdict(list)
    kits={}
    for row in rows:
        mode=row['mode']; meta=row['partyComparison']; star=row['star']
        if mode not in MODES:raise ValueError('Not a complete party comparison')
        if (meta['lv'],meta['apAllocated'],meta['gearStar'],meta['quality'])!=(10*star-5,250*star,star,1):
            raise ValueError('Party test investment differs')
        if len(meta['jobs'])!=6 or len(set(meta['memberIds']))!=6:
            raise ValueError('Incomplete six-member fixture')
        k=(star,mode)
        if k in kits and kits[k]!=meta:raise ValueError(f'Mixed party fixtures: {k}')
        kits[k]=meta
        if [s['job'] for s in row['slotTelemetry']]!=meta['jobs']:
            raise ValueError('Slot telemetry does not match party roster')
        groups[mode].append(row)
    if set(groups) not in (set(MODES[:-1]),{'balanced','custom'}):
        raise ValueError('Missing party arm')
    result=[]
    for mode,rs in groups.items():
        if mode=='balanced':continue
        before=index([{**r,'mode':mode} for r in groups['balanced']]);after=index(rs)
        if set(before)!=set(after):raise ValueError(f'Incomplete party pair: {mode}')
        for k in before:
            b,a=before[k],after[k]
            if any(b[f]!=a[f] for f in RELEASE):raise ValueError(f'Mixed enemy release: {k}')
            if b['partyComparison']['memberIds']!=a['partyComparison']['memberIds']:
                raise ValueError('Character slots differ')
        result.extend(pairedrows(before,after))
    return result

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--input',nargs='+',required=True)
    p.add_argument('--out',required=True)
    a=p.parse_args()
    write(a.out,compare(read(a.input)))
