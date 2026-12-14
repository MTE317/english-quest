"""Track repayment in battle effort until the *original target* actually clears."""
from collections import defaultdict

def episodes(trial):
    native=trial['naturalAcceptance']
    fights=native['fights']
    events=trial['economyStep4']['events']
    targets={row['trip']:row.get('target') for row in trial['route']}
    stars={row['site']:row['star'] for row in fights}
    stars.update({row['target']:row['targetStar'] for row in trial['route'] if row.get('targetStar') is not None})
    goals=defaultdict(set)
    for row in (trial.get('milestones') or {}).values():
        if row and row.get('node'):
            goals[row['node']].add(row['battle'])
    for row in (trial.get('step8') or {}).get('targetClears',[]):
        goals[row['target']].add(row['battle'])
    for row in native['clears']:
        if row['bossDefeated']:
            goals[row['site']].add(row['battle'])
    end=max((f['battle'] for f in fights),default=0)
    waves={}
    for event in sorted((e for e in events if e['kind']=='wipe'),key=lambda row:row['battle']):
        target=targets.get(event['trip'])
        if not target:
            key=('unknown',event['trip'])
            clear=None
        else:
            clear=min((b for b in goals[target] if b>event['battle']),default=None)
            key=(target,clear)
        x=waves.setdefault(key,dict(target=target,starAtWipe=event['star'],targetStar=stars.get(target),
            firstWipe=event['battle'],clearBattle=clear,repeatedWipes=0,lostGold=0))
        x['repeatedWipes']+=1
        x['lostGold']+=event['loot']['lostGold']
    for x in waves.values():
        last=x['clearBattle'] if x['clearBattle'] is not None else end
        steps=[f for f in fights if x['firstWipe']<f['battle']<=last]
        x.update(status='cleared' if x['clearBattle'] is not None else 'censored' if x['target'] else 'target-not-recorded',
                 fightsToEnd=len(steps),questionsToEnd=sum(s['questions'] for s in steps),
                 lowerThanWipe=sum(s['star']<x['starAtWipe'] for s in steps),
                 lowerThanTarget=sum(s['star']<x['targetStar'] for s in steps) if x['targetStar'] is not None else None)
    return list(waves.values())
