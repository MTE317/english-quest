#!/usr/bin/env python3
"""Paired comparison of legal synthetic gear arms at identical level/AP/skills/stone effects."""
import argparse
from summarize import read,key,index,pairedrows,write

MODES=('standard','under','rich')
RELEASE=('enemyProfileRevision','enemyBehaviorRevision','enemyBossRevision',
         'enemyBossReleaseIds','enemyIndividualReleaseIds','bossPlacements','individualPlacements','ordinaryProfiles')

def compare(rows):
    groups={m:[] for m in MODES}
    kits={}
    for row in rows:
        mode=row['mode']
        if mode not in groups: raise ValueError(f'Not a gear comparison mode: {mode}')
        gear=row['gearComparison']
        expected_star=max(1,row['star']-1) if mode=='under' else row['star']
        expected_quality=0 if mode=='under' else 3 if mode=='rich' else 1
        if (gear['gearStar'],gear['quality'])!=(expected_star,expected_quality):
            raise ValueError('Incorrect gear condition')
        if len(gear['comparison'])!=6:raise ValueError('Invalid party metadata')
        kit=(row['star'],mode)
        if kit in kits and kits[kit]!=gear:raise ValueError(f'Inconsistent gear fixture: {kit}')
        kits[kit]=gear
        groups[mode].append(row)
    if not groups['standard']:raise ValueError('Missing standard control')
    result=[]
    for mode in ('under','rich'):
        before=index([{**row,'mode':mode} for row in groups['standard']])
        after=index(groups[mode])
        if set(before)!=set(after):raise ValueError(f'Missing or unmatched comparison cells: {mode}')
        for k in before:
            b,a=before[k],after[k]
            if any(b[field]!=a[field] for field in RELEASE):
                raise ValueError(f'Mixed encounter revisions: {k}')
            if b['gearComparison']['trainingKey']!=a['gearComparison']['trainingKey']:
                raise ValueError(f'Level/AP/skill/stone effects changed: {k}')
            if any(x['memberId']!=y['memberId'] or x['job']!=y['job']
                   for x,y in zip(b['gearComparison']['comparison'],a['gearComparison']['comparison'])):
                raise ValueError(f'Party changed: {k}')
        for row in pairedrows(before,after):
            # Count exposed gear-dependent skill and dedicated-stone changes
            # by distinct member/gear fixture, not repeated battle attempts.
            sample={}
            for r in after.values():
                if (row['star'] in ('all',r['star']) and row['role'] in ('all',r['role'])
                    and row['accuracy']==r['accuracy']):
                    for m in r['gearComparison']['comparison']:
                        sample[(r['star'],m['memberId'])]=m
            row['distinctMemberFixtures']=len(sample)
            row['weaponGroupChanges']=sum(m['weaponGroupBefore']!=m['weaponGroupAfter'] for m in sample.values())
            row['stoneGroupRemaps']=sum(len(m['stonesChanged']) for m in sample.values())
            row['newlyEquipmentBlockedSkills']=sum(len(m['newlyEquipmentBlocked']) for m in sample.values())
            row['newlyEquipmentAvailableSkills']=sum(len(m['newlyEquipmentAvailable']) for m in sample.values())
            result.append(row)
    return result

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--input',nargs='+',required=True)
    p.add_argument('--out',required=True)
    args=p.parse_args()
    write(args.out,compare(read(args.input)))
