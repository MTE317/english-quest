#!/usr/bin/env python3
"""Write paired comparisons. Affordability denominator excludes replicated battle seeds."""
import csv, sys, collections, statistics
rows=list(csv.DictReader(open(sys.argv[1])))
groups=collections.defaultdict(list)
for r in rows:
 groups[tuple(r[k] for k in ['site','star','profile','stage','id'])].append(r)
out=[]
for group, samples in sorted(groups.items()):
 by_case=collections.defaultdict(dict)
 for r in samples:
  if r['arm']!='unobserved':by_case[r['partySeed'],r['seed']][r['arm']]=r
 teams={r['partySeed']:r['provenance'] for r in samples}
 for baseline in ['a','s','k']:
  pairs=[(v[baseline],v['i']) for v in by_case.values() if baseline in v and 'i' in v]
  p=len(pairs)
  if baseline!='a' and not p:continue
  dp=lambda k:statistics.median(int(b[k])-int(a[k]) for a,b in pairs) if p else ''
  win=lambda r:r['outcome']=='win'
  out.append([
    *group,baseline,len(teams),sum(v.startswith(('paid','existing')) for v in teams.values()),
    sum(v=='paid+upgrade' for v in teams.values()),sum(v=='paid+exchange' for v in teams.values()),
    sum(v=='short-essence' for v in teams.values()),sum(v=='short-mana-or-gold' for v in teams.values()),
    p,sum(win(a) for a,b in pairs),sum(win(b) for a,b in pairs),
    sum(win(b) and not win(a) for a,b in pairs),sum(win(a) and not win(b) for a,b in pairs),
    sum(b['applied']=='true' for a,b in pairs),sum(b['answer']=='true' for a,b in pairs),
    sum(a['outcome']=='censored' for a,b in pairs),sum(b['outcome']=='censored' for a,b in pairs),
    dp('questions'),dp('rounds'),dp('hpLoss'),dp('mpSpend'),dp('remainingBossHp')])
with open(sys.argv[2],'w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(('site star profile stage item baseline observedParties affordableParties upgradeParties mixedParties essenceShortParties manaGoldShortParties paired winsBaseline winsItem gainedWin lostWin itemApplied correctAnswers censoredBaseline censoredItem deltaQuestionsP50 deltaRoundsP50 deltaHpLossP50 deltaMpSpendP50 deltaRemainingBossHpP50').split());w.writerows(out)
