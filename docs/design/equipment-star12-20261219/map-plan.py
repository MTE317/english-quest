"""Read PR #722 encounter design (not yet merged) and current main's live nodes.
Usage: python map-plan.py PATH_TO_722_DOC [PATH_TO_750_JSON]
No runtime files are modified.
"""
import re,csv,json,sys
from pathlib import Path
p=Path(__file__).parent
enc=Path(sys.argv[1]).read_text()
m6=json.load(open(sys.argv[2])) if len(sys.argv)>2 else None
details={str(s['key']):s for s in m6['sites']} if m6 else {}
rows=[]
for m in re.finditer(r'^### MAP(\d+) .*?\n(.*?)(?=^### MAP\d+ |\Z)',enc,re.M|re.S):
    mapid=int(m[1])
    for x in re.finditer(r'^#### #(\d+) ★(\d+) (.+?)（(\d+)戦）\s*\n(.*?)(?=^#### #|\Z)',m[2],re.M|re.S):
        key,star,name,total,body=x[1],int(x[2]),x[3],int(x[4]),x[5]
        fixed=re.search(r'^- 固定・賞金首：(.+)$',body,re.M)
        assert fixed,key
        mid=len(re.findall('中ボス\\d+戦目',fixed[1]))
        boss=len(re.findall('最終ボス\\d+戦目',fixed[1]))
        bounty='任意賞金首' in fixed[1]
        if key in details:
            s=details[key]
            assert s['star']==star and s['battles']==total and s['name']==name,key
            assert int(s['expectedFullClearNoBounty']['bossClassBattles'])==mid+boss,key
        normal=total-mid-boss
        assert normal>=0
        # Existing ranked rule: ordinary E[K]=3; each final boss yields one common
        # (when a named roll hits, additional common). Midboss common fallback lower 0.55.
        # No named/drop odds from enemies are counted here; bounty replacement reduces an ordinary slot.
        low=3*normal+boss+.55*mid
        high=3*normal+boss+mid
        role=re.search(r'^- 主：(.*)$',body,re.M)
        rows.append(dict(map=mapid,site=key,star=star,name=name,totalBattles=total,normalBattles=normal,midboss=mid,boss=boss,optionalBounty=bounty,theme=role[1] if role else '',pool=f'common_s{star}',normalGearMean=3*normal,commonFullClearLow=round(low,2),commonFullClearHigh=high,categoryWeights='40|30|5|10|15',incense=f'mana_star_{star}',source='#750 + #722' if key in details else '#722 draft',note='★11–12 requires supply/installer extension first' if star>=11 else ''))
assert len(rows)==78,len(rows)
assert sum(r['totalBattles'] for r in rows)==388
assert sum(r['normalBattles'] for r in rows)==329
assert sum(r['midboss']+r['boss'] for r in rows)==59
assert sum(r['optionalBounty'] for r in rows)==24
with (p/'map6-20-common-drop-plan.csv').open('w') as f:
    writer=csv.DictWriter(f,fieldnames=rows[0].keys());writer.writeheader();writer.writerows(rows)
from collections import Counter
print('Map draft 78 sites',Counter(r['star'] for r in rows))
# Preparation: don't require drops from the very same high-difficulty node.
# Report earlier-tier fixed effect sources, same-star alternatives, and random fallback.
status={'毒':'poison','猛毒':'toxic','火傷':'burn','出血':'bleed','呪い':'curse','睡眠':'sleep','麻痺':'paralysis','凍結':'freeze','スタン':'stun','石化':'petrify','束縛':'bind','恐怖':'fear','沈黙':'silence','封印':'seal','暗闇':'blind','混乱':'confusion','魅了':'charm','挑発':'taunt','魔力漏出':'weaken','死の宣告':'doom'}
gear=[]
for f in ('current-common.csv','future-common.csv'):
    gear.extend(csv.DictReader((p/f).open()))
prep=[]
for site in rows:
    theme=site['theme']
    for name,id in status.items():
        if name=='毒' and '猛毒' in theme and not re.search(r'[（,、]毒[、,）]',theme):continue
        if name not in theme:continue
        key='STATUS_RES:'+id
        candidates=[g for g in gear if json.loads(g['fixed']).get(key,0)>0 and int(g['star'])<=site['star']]
        previous=[g for g in candidates if int(g['star'])<site['star']]
        best=max((int(g['star']) for g in previous),default=0)
        earlier=[g['id'] for g in previous if int(g['star'])==best]
        same=[g['id'] for g in candidates if int(g['star'])==site['star']]
        prep.append(dict(site=site['site'],star=site['star'],status=id,earlierStar=best or '',earlierFixed='|'.join(earlier),sameStarFixed='|'.join(same),plan='既存ランダム耐性／解除薬・解除役を確保。該当★の別地点で共通品を先行取得可能。固定品の入手は攻略必須にしない。'))
with (p/'status-preparation.csv').open('w') as f:
    writer=csv.DictWriter(f,fieldnames=prep[0].keys());writer.writeheader();writer.writerows(prep)
print('status prep',len(prep),'no earlier/same',sum(not x['earlierFixed'] and not x['sameStarFixed'] for x in prep))
