import json,pathlib,statistics,sys,collections
p=pathlib.Path(sys.argv[1])
pairs=[]
for seed in range(1,7):
    a,b=[next(r for r in map(json.loads,open(p/f'{seed}-{arm}.jsonl')) if r['type']=='trip') for arm in ('control','ward')]
    def split(r):
       pre=[];boss=None
       for x in r['diagnostics']:
          if x['role']=='boss': boss=x; break
          pre.append(x)
       return pre,boss
    pre_a,ba=split(a);pre_b,bb=split(b)
    assert pre_a==pre_b,(seed,'pre-boss trajectories differ')
    assert a['startGold']==b['startGold'] and a['startLvs']==b['startLvs'] and a['startWeaponStars']==b['startWeaponStars']
    assert a['spentTown']==b['spentTown']
    assert a['wardProbe']['arrived']==b['wardProbe']['arrived']
    if ba:
       assert ba['hpBefore']==bb['hpBefore'] and ba['mpBefore']==bb['mpBefore']
       assert not a['wardProbe']['applied'] and b['wardProbe']['payment']==a['wardProbe']['payment']
       assert b['wardProbe']['applied'] and b['fieldGold']==6000
    pairs.append({'seed':seed,'control':{'result':a['outcome'],'wardProbe':a['wardProbe'],'boss':ba,'directQuestions':a['q'],'goldDelta':a['goldDelta'],'retainedGear':a['retainedGear'],'lootGold':a['lootGold'],'itemUse':a['itemUse']},
      'ward':{'result':b['outcome'],'wardProbe':b['wardProbe'],'boss':bb,'directQuestions':b['q'],'goldDelta':b['goldDelta'],'retainedGear':b['retainedGear'],'lootGold':b['lootGold'],'itemUse':b['itemUse']}})
out={'pairs':len(pairs),'pairedIdenticalPreBoss':len(pairs),'wardApplied':sum(x['ward']['wardProbe']['applied'] for x in pairs),'controlClear':sum(x['control']['result']=='clear' for x in pairs),'wardClear':sum(x['ward']['result']=='clear' for x in pairs),
 'convertedLossToClear':sum(x['control']['result']=='loss' and x['ward']['result']=='clear' for x in pairs),
 'convertedClearToLoss':sum(x['control']['result']=='clear' and x['ward']['result']=='loss' for x in pairs),'pairData':pairs}
for arm in ['control','ward']:
 out[arm+'Totals']={k:sum(x[arm][k] for x in pairs) for k in ['directQuestions','retainedGear','goldDelta']}
 out[arm+'Totals']['bossHpSpentMedian']=statistics.median(x[arm]['boss']['hpSpent'] for x in pairs if x[arm]['boss'])
 out[arm+'Totals']['bossQuestionsMedian']=statistics.median(x[arm]['boss']['questions'] for x in pairs if x[arm]['boss'])
print(json.dumps(out,ensure_ascii=False,indent=2))
