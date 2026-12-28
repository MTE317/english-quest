#!/usr/bin/env python3
"""Paired summaries for fixed-kit job role substitution; no job ranking."""
import csv, json, math, statistics, sys
from collections import defaultdict, Counter
from pathlib import Path
if len(sys.argv)<3:raise SystemExit('usage: <results.csv> <screen.jsonl> [holdout.jsonl ...]')
rows=[]
for p in sys.argv[2:]:
    seen=set()
    for line in Path(p).read_text().splitlines():
        if not line.strip():continue
        r=json.loads(line);k=(r['policy'],r['job'],r['star'],r['site'],r['role'],r['seed'],r['acc'])
        if k in seen:raise ValueError('duplicate '+str(k))
        seen.add(k);r['source']=Path(p).stem;rows.append(r)
sets=defaultdict(list)
for r in rows:sets[(r['source'],r['policy'],r['job'],r['star'],r['role'])].append(r)
pool={(r['source'],r['policy'],r['job'],r['star'],r['site'],r['role'],r['seed'],r['acc']):r for r in rows}
mean=lambda a:round(statistics.mean(a),3) if a else ''
median=lambda a:round(statistics.median(a),3) if a else ''
def wilson(w,n):
    z=1.95996398454;p=w/n;c=(p+z*z/(2*n))/(1+z*z/n);h=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n);return round(100*(c-h),2),round(100*(c+h),2)
out=[]
for (src,policy,job,star,role),rs in sets.items():
    ref=rs[0]['comparison'];pairs=[(r,pool.get((src,policy,ref,star,r['site'],r['role'],r['seed'],r['acc'])))for r in rs];pairs=[(r,b)for r,b in pairs if b]
    wins=[r for r in rs if r['outcome']=='win'];legal=Counter();uses=Counter()
    for r in rs:legal.update(r['legal']);uses.update(r['uses'])
    ls={k for k in legal if k.startswith('V2-')};us={k for k in uses if k.startswith('V2-')}
    lo,hi=wilson(len(wins),len(rs));both=[r['questions']-b['questions']for r,b in pairs if r['outcome']==b['outcome']=='win']
    out.append(dict(source=src,policy=policy,job=job,roleSlot=rs[0]['slot'],baseJob=ref,star=star,role=role,n=len(rs),wins=len(wins),ci95lo=lo,ci95hi=hi,timeouts=sum(r['outcome']=='timeout' for r in rs),pairedN=len(pairs),pairedBaseWins=sum(b['outcome']=='win'for r,b in pairs),betterWin=sum(r['outcome']=='win'and b['outcome']!='win'for r,b in pairs),worseWin=sum(r['outcome']!='win'and b['outcome']=='win'for r,b in pairs),pairedBothWin=len(both),bothWinQuestionDeltaMedian=median(both),questionsMedian=median([r['questions']for r in rs]),winsQuestionsMedian=median([r['questions']for r in wins]),slotTurns=sum(r['slotTurns']for r in rs),skillsLegal=len(ls),skillsUsed=len(us),skillUses=sum(uses[k]for k in us),normalUses=uses['attack'],roleItemUses=sum(r['roleItems']for r in rs),roleRejected=sum(r['roleRejected']for r in rs),roleActualDamageMean=mean([r['roleDamage']for r in rs]),roleDamageTakenMean=mean([r['roleDamageTaken']for r in rs]),roleHPRecoveredOnActionMean=mean([r['roleHPRecoveredOnAction']for r in rs]),roleMPRecoveredOnActionMean=mean([r['roleMPRecoveredOnAction']for r in rs]),roleMpSpentMean=mean([r['roleMpSpent']for r in rs]),roleControls=sum(r['roleControls']for r in rs),coverWindows=sum(r['coverEvents']for r in rs),roleEvades=sum(r['roleEvades']for r in rs),partyHpPctMean=mean([r['partyHpPct']for r in rs]),partyMpPctMean=mean([r['partyMpPct']for r in rs]),koMean=mean([6-r['alive']for r in rs]),itemsUsedMean=mean([r['itemsUsed']for r in rs]),legalSkillIds='|'.join(sorted(ls)),usedSkillIds='|'.join(sorted(us)),neverChosenLegalIds='|'.join(sorted(ls-us))))
with open(sys.argv[1],'w')as f:
    w=csv.DictWriter(f,fieldnames=out[0].keys());w.writeheader();w.writerows(out)
print('battles',len(rows),'groups',len(out),'wins',sum(r['outcome']=='win'for r in rows),'timeouts',sum(r['outcome']=='timeout'for r in rows),'rejected',sum(r['rejected']for r in rows))
