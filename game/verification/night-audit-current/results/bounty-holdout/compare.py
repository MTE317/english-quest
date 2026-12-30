import collections,json,pathlib,sys
out=pathlib.Path(__file__).resolve().parent
paths={'all':out.parent/'campaign/campaign-a-1.jsonl','skip':out/'campaign-a-1.jsonl'}
def rows(path):
    trips=[];summary=None
    for line in path.read_text().splitlines():
        try:r=json.loads(line)
        except json.JSONDecodeError:continue
        if r['type']=='trip':trips.append(r)
        elif r['type']=='summary':summary=r
    return trips,summary
def summarize(rs):
    if not rs:return {}
    last=rs[-1];battles=[b for r in rs for b in r['diagnostics']]
    return dict(n=len(rs), outcomes=collections.Counter(r['outcome'] for r in rs),wipes=sum(r.get('wiped') is True for r in rs),
        battles=sum(r['battles'] for r in rs),wins=sum(r['won'] for r in rs),questions=sum(r['q'] for r in rs),
        maxAttempted=max(r['star'] for r in rs),reached=last['reached'],finalBossStar=last['finalBossStar'],
        lv=last['lvs'],gold=last['gold'],equippedWeapons=[w['star'] for w in last['weapon']],
        apAwarded=sum(r['awardedAp'] for r in rs),apSpent=sum(r['apSpent'] for r in rs),
        dropped=sum(r['drawnGear'] for r in rs),retained=sum(r['retainedGear'] for r in rs),
        battleOutcomesByRole=collections.Counter(b['role']+':'+b['outcome'] for b in battles),
        bountyChoices=collections.Counter(c['choice'] for r in rs for c in r.get('bountyChoices',[])) if all('bountyChoices' in r for r in rs) else None,
        returnMaterials=sum(sum(r.get('returnedMaterials',{}).values()) for r in rs))
allrows={mode:rows(path) for mode,path in paths.items()}
a,b=(allrows[mode][0] for mode in ('all','skip'))
n=min(33,len(a),len(b))
ks=('site','outcome','q','battles','won','gold','lvs','awardedAp','retainedGear')
firstDifference=next((x['trip'] for x,y in zip(a,b) if any(x[k]!=y[k] for k in ks)),None)
result={'commonN':n,'firstDifference':firstDifference,'first33':{mode:summarize(trips[:n]) for mode,(trips,summary) in allrows.items()},'latest':{mode:{**summarize(trips),'cutoff':summary and summary['cutoff']} for mode,(trips,summary) in allrows.items()}}
print(json.dumps(result,ensure_ascii=False,indent=2))
