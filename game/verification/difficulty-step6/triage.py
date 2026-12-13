#!/usr/bin/env python3
"""Build a verification-only STEP6 screen from the immutable STEP5 artifact."""
import argparse
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path

BASE=Path(__file__).resolve().parent
ROLES=('normal','elite','midboss','boss','bounty')
STAGES=('S0','S1','S2','S3','S4')
TEMPO={'normal':(1,3),'elite':(2,4),'midboss':(3,6),'boss':(4,8),'bounty':(4,8)}
FIXED_ORDER={'map5_sector_zero':1,'map5_central_elevator':2,'map5_sealed_corridor':3,'map1_well':4}
ROLE_LABEL={'normal':'通常','elite':'強敵','midboss':'中ボス','boss':'ボス','bounty':'賞金首'}
FIELDS_BATTLE='siteId siteName star stage role encounterId enemyIdSets sampleSource profile accuracy diary n wins omitted rate expected deltaPp wilson95Low wilson95High partyBootstrap95Low partyBootstrap95High partyStateCount partySourceCount screeningTrialCount evidence roundsMedian roundsMedianOnWins questionsMedian hpSpentMean mpSpentMean hpRemainingPctMedian mpRemainingPctMedian knockoutsMean initialDamagePctObserved initialDamagePctMedian initialDamageHighRate incapacitationsMean resistedHitsMean'.split()
FIELDS_TRIP='siteId siteName star stage sampleSource profile accuracy diary n wins omitted rate wipeCount wipeRate returnCount returnRate bossReachKnown bossReached bossReachRate bossOutcomeKnown bossWins bossWinGivenReach midbossReachKnown midbossReached midbossReachRate midbossOutcomeKnown midbossWins midbossWinGivenReach siteReachKnown siteReached siteReachRate roundsMedian questionsMedian battlesMedian targetBattlesMedian hpSpentMean mpSpentMean hpRemainingPctMedian mpRemainingPctMedian bossEntryHpMedian bossEntryMpMedian itemsUsedMean alchemyUsedMean knockoutsMean'.split()
RECOMMEND={
    'weak_normal':'No bulk buff. If already slow, avoid HP inflation; inspect party damage and STR/MAG/SPD only if especially short and harmless.',
    'weak_elite':'Confirm elite modifiers and associated normal formation under matched seeds. Preserve distinct role and avoid extending long fights.',
    'weak_midboss':'Separate encounter mechanics and attrition. Compare HP/DEF/RES only if the S2/S3 fight is short; otherwise test act timing/damage.',
    'weak_boss':'Verify real stage and preparation and separate tactical defeat from traversal; avoid buffing through a mere S0 difference.',
    'weak_bounty':'First verify eligibility/repeatability, hunt tactics and approach attrition; full-HP isolated victory is not bounty-capture rate.',
    'strong_enemy':'Pair native runs under the same legal saves. Split opening damage (STR/MAG/SPD) from sustained mitigation (HP/DEF/RES).',
    'slow_fight':'Check HP/DEF/RES and action/quiz cadence after comparing wins and all fights; do not strengthen by adding bulk.',
    'fast_watch':'Reference only. Durations below guide do not alone justify buffs.',
    'opening_damage':'Compare first-round targeting, action order, and avoidable damage before testing STR/MAG/SPD.',
    'status_watch':'Record the exact status behavior and verify naturally available prevention; no rules changes based on this screen.',
    'attribute_watch':'Compare accessible elemental alternatives on the same saved party; affinity changes not justified by hit count alone.',
    'composition_gap':'Verify composition contrast on same source and encounter; include equipped skills and role changes before tuning enemy.',
    'composition_limited':'Matched evidence too small or not directionally robust; no claim of composition-specific disadvantage.',
    'route_attrition':'Separate approach, site arrival, midboss, and boss. Compare legal consumables/targeting first, then only causal numeric lever.',
    'route_approach_loss':'Reproduce movement and unlocked route before attributing attrition to target-site enemy.',
}

def read(path):
    with path.open(encoding='utf-8-sig',newline='') as file:
        yield from csv.DictReader(file)

def f(x):
    return float(x) if x not in ('',None) else None

def take(r,fields):
    return {k:r.get(k,'') for k in fields}

def pick(r):
    return r['accuracy']=='80' and r['diary']=='false' and r['profile']=='standard' and r['sampleSource'].startswith('core:')

def supplement(r):
    return (r['accuracy']=='80' and r['diary']=='false' and r['stage'] in ('S3','S4')
        and r['sampleSource'].startswith(('profiles:','s4-extension:')))

def confidence(r):
    if not f(r['n']): return 'unmeasured'
    if r['evidence']=='screened': return 'screened'
    return 'provisional' if not f(r['omitted']) else 'incomplete'

def classify_battle(r):
    """Side-independent descriptive probes; directional screens are inherited from STEP5."""
    flags=set(json.loads(r['flags'] or '[]'))
    n=f(r['n']) or 0
    if not n: return {}
    role=r['role']; delta=f(r['deltaPp']); result={}
    if 'too_weak' in flags: result['weak_'+role]='screened'
    if 'too_strong' in flags: result['strong_enemy']='screened'
    if 'large_gap_unconfirmed' in flags and delta is not None:
        result['weak_'+role if delta>0 else 'strong_enemy']='exploratory'
    if r['stage'] in ('S2','S3'):
        med=f(r['roundsMedian']); winmed=f(r['roundsMedianOnWins'])
        lo,hi=TEMPO[role]
        if med is not None and (med>hi or (winmed is not None and winmed>hi)):
            result['slow_fight']='descriptive' if n>=30 else 'exploratory'
        if med is not None and med<lo:
            result['fast_watch']='descriptive' if n>=30 else 'exploratory'
    if (f(r['initialDamageHighRate']) or 0)>=.30:
        result['opening_damage']='descriptive' if (f(r['initialDamagePctObserved']) or 0)>=30 else 'exploratory'
    if 'status_countermeasure_probe' in flags: result['status_watch']='descriptive'
    if 'attribute_countermeasure_probe' in flags: result['attribute_watch']='descriptive'
    return result

def classify_site(r):
    found={}
    n=f(r['n']) or 0
    if not n: return found
    if (f(r['wipeRate']) or 0)>=.30 and (f(r['rate']) or 0)<.70:
        found['route_attrition']='descriptive' if n>=24 else 'exploratory'
    if r.get('siteReachRate') and float(r['siteReachRate'])<.70:
        found['route_approach_loss']='descriptive' if n>=24 else 'exploratory'
    return found

def write(out, name, records, fields=None):
    records=list(records)
    fields=fields or list(dict.fromkeys(k for r in records for k in r))
    with (out/name).open('w',encoding='utf-8',newline='') as file:
        w=csv.DictWriter(file,fieldnames=fields,lineterminator='\n')
        w.writeheader()
        w.writerows(records)

def core_candidates(r, flags, scope):
    selected='core' if pick(r) else 'supplement'
    for flag,tier in flags.items():
        yield {'siteId':r['siteId'],'siteName':r['siteName'],'star':r['star'],'stage':r['stage'],
          'scope':scope,'role':r['role'],'encounterId':r.get('encounterId',''),'stratum':selected,
          'category':flag,'assessment':tier,'n':r['n'],'wins':r['wins'],'observedRate':r['rate'],
          'targetRate':r['expected'],'deltaPp':r['deltaPp'],'partySources':r['partySourceCount'],
          'nextCheck':RECOMMEND[flag]}

def materialize(source, out):
    sites={}; slots=defaultdict(list); formation=[]; exped=[]; candidates=[]
    source_sites=set()
    for r in read(source/'battles.csv'):
        if r['scope'] not in ('site','formation') or not (pick(r) or supplement(r)): continue
        sid=r['siteId']; sites[sid]=(int(r['star']),r['siteName'])
        flags=classify_battle(r)
        o=take(r,FIELDS_BATTLE)
        o.update(stratum='core' if pick(r) else 'supplement',
            observation='targeted_bounty_full_hp' if r['role']=='bounty' else 'isolated_full_hp',
            minimumGuideRounds=TEMPO[r['role']][0] if r['stage'] in ('S2','S3') else '',
            maximumGuideRounds=TEMPO[r['role']][1] if r['stage'] in ('S2','S3') else '',
            roundsP90='',p90Evidence='not_available_in_step5_aggregate',triage='|'.join(flags))
        candidates.extend(core_candidates(r,flags,r['scope']))
        if r['scope']=='site':
            slots[(sid,r['stage'],r['role'])].append(o)
            if pick(r): source_sites.add(sid)
        else: formation.append(o)
    no_class=Counter((r['siteId'],r['stage'],r['role']) for r in read(source/'coverage.csv')
        if r['accuracy'] in ('','80') and r['diary']=='false' and ((r['profile']=='standard' and r['sampleSource'].startswith('core:')) or supplement({**r,'accuracy':'80'})))
    assert len(source_sites)==45, f'expected 45 core sites, found {len(source_sites)}'
    site_rows=[]
    all_slots=defaultdict(Counter)
    order=lambda sk:(sk[1][0],sk[0])
    for sid,(star,name) in sorted(sites.items(),key=order):
        for stage in STAGES:
            for role in ROLES:
                k=(sid,stage,role)
                if slots[k]:
                    site_rows.extend({**r,'coverage':'measured'} for r in slots[k])
                    all_slots[sid]['measured'] += 1
                else:
                    why='not_rolled_in_sampled_states' if no_class[k] else 'not_measured'
                    site_rows.append({'siteId':sid,'siteName':name,'star':star,'stage':stage,'role':role,'coverage':why})
                    all_slots[sid][why] += 1
    for r in read(source/'expeditions.csv'):
        if r['scope']!='site' or not (pick(r) or supplement(r)): continue
        flags=classify_site(r)
        candidates.extend(core_candidates(r,flags,'expedition'))
        exped.append({**take(r,FIELDS_TRIP),'stratum':'core' if pick(r) else 'supplement','observation':'patrol_with_bounties_skipped',
            'targetedBountyCapture':'not_measured','roundsP90':'','p90Evidence':'not_available_in_step5_aggregate','triage':'|'.join(flags)})
    comparisons=[]
    for r in read(source/'compositions.csv'):
        if r['accuracy']!='80' or r['diary']!='false':continue
        flag='composition_gap' if r['flag']=='composition_gap' else 'composition_limited'
        comparisons.append({**r,'triage':flag,'nextCheck':RECOMMEND[flag]})
        if flag=='composition_gap':
            candidates.append({**r,'scope':'composition','category':flag,'assessment':'matched_screen','n':r['matchedTrials'],'nextCheck':RECOMMEND[flag]})
    order_ledger=lambda a:(int(a['star']),a['siteId'],a['stage'],a.get('role',''),a.get('stratum',''),a.get('sampleSource',''),a.get('encounterId',''))
    for rows in [site_rows,formation,exped]: rows.sort(key=order_ledger)
    candidates.sort(key=lambda a:(FIXED_ORDER.get(a['siteId'],99),a['assessment']!='screened',order_ledger(a),a['scope'],a['category']))
    summary=[]
    for sid,(star,name) in sorted(sites.items(),key=lambda x:(FIXED_ORDER.get(x[0],99),*order(x))):
        s=[r for r in candidates if r['siteId']==sid and r['scope'] in ('site','expedition') and r['stratum']=='core']
        cats=Counter(r['category'] for r in s)
        summary.append({'priority':FIXED_ORDER.get(sid,''),'siteId':sid,'siteName':name,'star':star,
            'gradeCellsMeasured':all_slots[sid]['measured'],'gradeCellsNotRolled':all_slots[sid]['not_rolled_in_sampled_states'],
            'gradeCellsUnmeasured':all_slots[sid]['not_measured'],
            'coreWinRateScreenedFlags':sum(r['assessment']=='screened' for r in s),
            'coreExploratoryFlags':sum(r['assessment']=='exploratory' for r in s),
            'screenFlags':'|'.join(f'{key}:{n}' for key,n in sorted(cats.items())),
            'confirmedCompDisadvantage':sum(r['siteId']==sid and r['triage']=='composition_gap' for r in comparisons),
            'bountyPatrolAccepted':'no','bountyCaptureRate':'not_measured'})
    out.mkdir(parents=True,exist_ok=True)
    write(out,'triage-sites.csv',summary)
    write(out,'triage-cells.csv',site_rows)
    write(out,'triage-formations.csv',formation)
    write(out,'triage-expeditions.csv',exped)
    write(out,'triage-candidates.csv',candidates)
    write(out,'triage-compositions.csv',comparisons)
    return {'sites':len(summary),'siteRows':len(site_rows),'formations':len(formation),'expeditions':len(exped),'compositions':len(comparisons),
      'coreDirectionalSiteRows':dict(Counter(r['category'] for r in candidates if r['scope']=='site' and r['stratum']=='core' and r['assessment']=='screened')),
      'winRateOppositeCoverageFlags':dict(Counter(r['assessment'] for r in candidates if r['scope']=='site' and r['stratum']=='core')),
      'siteCoverage':dict(Counter(r['coverage'] for r in site_rows)),
      'coreSiteCandidates':dict(Counter(r['category'] for r in candidates if r['scope']=='site' and r['stratum']=='core')),
      'coreExpeditionCandidates':dict(Counter(r['category'] for r in candidates if r['scope']=='expedition' and r['stratum']=='core'))}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('artifact',type=Path,help='Extracted STEP5 aggregate artifact directory')
    p.add_argument('--out',type=Path,default=Path('out-step6-triage'))
    args=p.parse_args()
    print(json.dumps(materialize(args.artifact,args.out),ensure_ascii=False,indent=2))
