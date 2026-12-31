from pathlib import Path
import json, collections, statistics,gzip,hashlib,math,argparse
parser=argparse.ArgumentParser();parser.add_argument('--input',required=True,type=Path);parser.add_argument('--output',required=True,type=Path);args=parser.parse_args()
source=args.input
target=args.output;target.mkdir(parents=True,exist_ok=True)
def rows(p):
 return [json.loads(line) for line in p.read_text().splitlines() if line]
def dist(a):
 if not a:return None
 a=sorted(a);p=(len(a)-1)*.9;i=math.floor(p)
 return {'n':len(a),'mean':round(statistics.mean(a),3),'median':statistics.median(a),'p90':round(a[i]+(a[math.ceil(p)]-a[i])*(p-i),3)}
def wilson(n,w):
 if not n:return None
 z=1.959963984540054;p=w/n;d=1+z*z/n;c=(p+z*z/(2*n))/d;e=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d
 return [round(max(0,c-e),4),round(min(1,c+e),4)]
def summarize(r):
 n=len(r);w=sum(x.get('outcome')=='win' for x in r)
 return {'n':n,'wins':w,'winRate':round(w/n,4) if n else None,'CI95':wilson(n,w),'outcomes':dict(collections.Counter(x.get('outcome') for x in r)),'questions':dist([x['questions'] for x in r]),'rounds':dist([x['rounds'] for x in r]),'hpSpent':dist([x['hpSpent'] for x in r]),'mpSpent':dist([x['mpSpent'] for x in r]),'knockouts':dist([x['endingKnockouts'] for x in r]),'blocked':sum(x.get('blocked',0) for x in r)}
def groups(r,key):
 o=collections.defaultdict(list)
 for x in r:o[key(x)].append(x)
 return {str(k):summarize(v) for k,v in sorted(o.items())}
def reduce_campaign(r):
 trips=[x for x in r if x.get('type')=='trip'];s=[x for x in r if x.get('type')=='summary']
 if not s: return {'status':'incomplete','completedTrips':len(trips),'last':trips[-1] if trips else None,'blocked':sum(x.get('type')=='blocked' for x in r)}
 s=s[-1];total=s['totals']
 lev={};gear={};appear={}
 for x in trips:
  star=x['star']
  lev.setdefault(star,{'trip':x['trip'],'level':x['startLvs'],'weapons':x['startWeaponStars']})
  if x['outcome']=='clear':gear[star]={'trip':x['trip'],'lv':x['lvs'],'weapons':x['weapon']}
  appear[star]=appear.get(star,0)+1
 return {'status':'complete','trips':s['trip'],'accuracy':s['accuracy'],'profile':s['profile'],'effects':s['effectMode'],'cutoff':s['cutoff'],'level':s['lvs'],'highestClear':s['reached'],'highestRegionalBoss':s['finalBossStar'],'gold':s['gold'],'wins':total['wins'],'battles':total['battles'],'clears':total['clears'],'wipes':total.get('wipes',0),'retreats':total['retreats'],'questions':total['questions'],'actualAccuracy':round(total['correct']/total['questions'],4),'gearDrawn':total['gearLoot'],'gearReturned':sum(x['retainedGear'] for x in trips),'crafts':total.get('magicCrafted',0),'lootSearchUses':total.get('effectCounts',{}).get('loot_search',0),'APearned':total.get('awardedAp',0),'APspent':total.get('apSpend',0),'XPearned':total.get('awardedXp',0),'spentShop':total.get('shop',0),'spentMagic':total.get('magicSpend',0),'sellGold':total.get('sales',0),'lootGold':total.get('lootGold',0),'materialLoot':total.get('materialLoot',{}),'materialSpend':total.get('materialSpend',{}),'materialEnd':s['materials'],'firstArrival':lev,'latestClear':gear,'tripsPerStar':appear}
manifest=[];buckets=collections.defaultdict(list);campaigns={};pairs={}
for f in sorted(source.glob('**/manifest.json')):
 m=json.load(f.open());p=f.parent;label=p.relative_to(source).as_posix().replace('/','__')
 rr=rows(p/'raw.jsonl')
 # Evidence compressed, exact bytes with deterministic gzip header.
 for n in ['manifest.json','raw.jsonl','kits.jsonl','fixtures.jsonl','checkpoint.json','diagnostics.log','summary.json','paired.json']:
  file=p/n
  if not file.exists():continue
  blob=file.read_bytes()
  dest=target/(label+'__'+n+'.gz')
  dest.write_bytes(gzip.compress(blob,mtime=0))
 manifest.append({'label':label,'manifest':m,'rows':len(rr)})
 if m['mode']=='campaign':campaigns[label]=reduce_campaign(rr)
 elif label.startswith('all-sites-'):buckets['all-sites'].extend(rr)
 elif label.startswith('battles-'):buckets[p.name].extend(rr)
 elif 'parties' in label:buckets['parties'].extend(rr)
 elif 'jobs' in label:buckets['jobs'].extend(rr)
 else:buckets[label].extend(rr)
res={'manifest':manifest,'single':{},'campaigns':campaigns}
for k,rs in buckets.items():
 res['single'][k]={'overall':summarize(rs),'sites':len(set(x['site'] for x in rs)),'byRole':groups(rs,lambda x:x['role']),'byStarRoleAccuracy':groups(rs,lambda x:(x['star'],x['role'],x['accuracy']))}
 if k in ('jobs','parties'):res['single'][k]['byJobOrParty']=groups(rs,lambda x:x['mode'])
if 'q0-none' in buckets:
 base=buckets['q0-none'];id=lambda x:(x['star'],x['site'],x['floor'],x['seed'],x['mode'],x['accuracy']);a={id(x):x for x in base}
 for key in ['q0-stones','q1-none','q3-none']:
  if key not in buckets:continue
  b={id(x):x for x in buckets[key]}
  if a.keys()!=b.keys():continue
  assert all(a[k]['enemies']==b[k]['enemies'] for k in a)
  pairs[key]={'n':len(a),'lossToWin':sum(a[k]['outcome']!='win' and b[k]['outcome']=='win' for k in a),'winToLoss':sum(a[k]['outcome']=='win' and b[k]['outcome']!='win' for k in a),'byStar':{str(st):{'n':sum(k[0]==st for k in a),'beforeWins':sum(k[0]==st and a[k]['outcome']=='win' for k in a),'afterWins':sum(k[0]==st and b[k]['outcome']=='win' for k in a)} for st in range(1,13)}}
res['paired']=pairs
(target/'summary.json').write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
(target/'SHA256SUMS').write_text(''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in sorted(target.iterdir()) if p.name!='SHA256SUMS'))
print(json.dumps({'scenarioCount':len(manifest),'single':{k:{'sites':v['sites'],**v['overall']} for k,v in res['single'].items()},'campaigns':{k:{n:v.get(n) for n in ['status','trips','level','highestClear','highestRegionalBoss','gold','battles','wins','wipes','clears','questions','crafts','lootSearchUses','gearDrawn','gearReturned']} for k,v in campaigns.items()},'paired':pairs},ensure_ascii=False,indent=2))
