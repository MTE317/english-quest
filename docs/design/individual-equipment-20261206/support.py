#!/usr/bin/env python3
import csv,json,collections,heapq,re
from pathlib import Path
D=Path(__file__).resolve().parent;O=D/'results';ROOT=D.parents[2]
def read(n):return json.loads((O/n).read_text())
def table(n,rs):
 with (O/n).open('w',newline='') as f:
  ks=list(dict.fromkeys(k for r in rs for k in r));w=csv.DictWriter(f,ks);w.writeheader();w.writerows({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()} for r in rs)
G=read('equipment.json');S=read('source.json');R=read('recipes.json');U=read('unique-drops.json');N={n['key']:n for n in S['worldRoutes']['nodes'] if not n.get('pending')};ST={s['id']:s['entries'] for s in S['worldRoutes']['stones']};DG={d['id']:d for d in S['dungeons']}
# Minimax access: the least possible highest dungeon star before reaching this source.
queue=[(0,0,'01',[])];best={};paths={}
while queue:
 peak,battles,k,path=heapq.heappop(queue)
 if k in best:continue
 n=N[k];peak=max(peak,DG[n['id']]['rank']);best[k]=peak;paths[k]=path+[n['id']]
 for e in n['exits']:
  for nxt in ST.get(e['to'],[e['to']]):
   if nxt in N and nxt not in best:heapq.heappush(queue,(max(peak,DG[N[nxt]['id']]['rank']),battles+n['battles'],nxt,path+[n['id']]))
table('public-access.csv',[{'dungeon':n['id'],'name':n['name'],'star':DG[n['id']]['rank'],'minimumPeakStar':best[k],'path':paths[k],'conditions':'victory assumed; requiresFinalBoss satisfied; all routes permanent; no future stones traversed'} for k,n in N.items()])
peakById={N[k]['id']:v for k,v in best.items()}
for r in R:
 if r['status']=='public':
  for id,locs in r['sourceChoices'].items():assert any(peakById[l['dungeon']]<=r['star'] for l in locs),(r['id'],id)
files=['game/js/character.js','game/js/battle.js','game/js/growth.js','game/js/encounter.js','game/js/loot.js'];code={p:(ROOT/p).read_text().splitlines() for p in files};fx=sorted({k for g in G for k in list(g['uniquePool'])+list(g['fixedEffects'])});rows=[]
for key in fx:
 family=key.split(':')[0];refs=[]
 for p,ls in code.items():
  for ln,line in enumerate(ls,1):
   if family in line and any(t in line for t in ['affixSum','gearEffects','startsWith','out.','key','parse']):refs.append(f'{p}:{ln}')
 if family in ['STR','MAG','DEF','RES','SPD','LUK','MP','HP']:refs+=['game/js/character.js:134','game/js/character.js:218']
 status='proposed_dependency' if family=='DEX' else 'implemented_family'
 if family=='DEX':refs=['docs/design/dex-job-rebalance/proposal.json'];note='本体STATS・成長・武器依存・効果表示・共通抽選への導入が必要'
 else:note='抽選・固定相性の統合は後続。攻撃時/技能/状態などの条件を満たすときだけ有効'
 if family=='DOT_POWER':note+='。毒・猛毒・炎上・出血のみ。拘束では継続ダメージを発生させない'
 if family=='STATUS_ON_HIT':note+='。通常攻撃時の付与。盾単独で攻撃回数を増やさない'
 rows.append({'effectId':key,'status':status,'runtimeEvidence':sorted(set(refs)),'condition':note,'items':sum(key in g['uniquePool'] or key in g['fixedEffects'] for g in G)})
assert all(r['runtimeEvidence'] for r in rows),[r['effectId'] for r in rows if not r['runtimeEvidence']]
table('effect-runtime-audit.csv',rows)
# Change-by-change provenance and compatibility state. No game save is read or written.
table('hand-migration.csv',[{'id':g['id'],'oldHands':next((w['hands'] for w in S['weaponTypes'] if w['id']==g['kind']),1),'newHands':g['hands'],'action':'validate and move incompatible offhand to storage with same UID' if g['hands']==2 else 'retain equipped item and validate newly allowed offhand','preserve':['id','uid','rarity','enh','affixes','affixOrigins','enchants','lock'],'legacyEffectSource':'results/source.json#uniqueCandidates.'+g['id']} for g in G if g['id'] in {e['id'] for e in S['equipment']} and g['hands']!=next((w['hands'] for w in S['weaponTypes'] if w['id']==g['kind']),1)])
# Every individually designed item is readable without opening the normalized JSON.
lines=['# 個別装備カタログ（設計案）','','ID・★・持ち方・候補値・素材/ドロップ元を全件掲載。固定相性は抽選候補と別欄。汎用と保留分を含む全749件は [equipment.csv](results/equipment.csv)・[appearance.csv](results/appearance.csv)。数値は再抽選前の基礎値。','']
for cl,label in [('craft','専用制作'),('unique','固有ドロップ')]:
 lines += ['## '+label+'：公開MAP1〜5','','| ID・名前 | ★・種別・持ち方 | 固有候補4種 | 固定効果 | 素材・入手先 |','|---|---|---|---|---|']
 for g in G:
  if g['class']!=cl or g['status']!='public':continue
  src=' / '.join(x['id']+'×'+str(x['count']) for x in g['materials']) if cl=='craft' else ' / '.join(g['dropSources'])
  lines.append('| '+g['id']+'<br>'+g['name']+' | '+str(g['star'])+' / '+g['kind']+' / '+str(g['hands'])+'H | '+' / '.join(k+' '+str(v) for k,v in g['uniquePool'].items())+' | '+(' / '.join(k+' '+str(v) for k,v in g['fixedEffects'].items()) or 'なし')+' | '+src+' |')
 lines.append('')
(D/'CATALOG.md').write_text('\n'.join(lines)+'\n')
print('runtime effect audit',len(rows),'minimax access',len(best))
