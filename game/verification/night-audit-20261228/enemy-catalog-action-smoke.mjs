// Every active catalog ID in a legally authored habitat/formation (or arena/rare path).
// Controlled gear/levels; guard-only player actions so enemies have opportunities.
// This is a runtime smoke, not natural progression, balance, or complete skill coverage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {redesignChoices,advanceRedesignPhase} from '../../js/enemy-actions-v2.js';
import {reassessEnemyProfile} from '../../js/status-balance.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {catalogMonsters} from '../../js/monster-catalog.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {rareHabitatId,makeRare} from '../../js/rare-species.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,canEquip,maxHp,maxMp} from '../../js/character.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {dropRefreshPool} from '../../js/drop-refresh.js';
const d=await loadLiveData(), active=catalogMonsters(d), ids=new Set(active.map(m=>m.id)), rules=activeWorldEnemyCombatRules(d);
const only=new Set(process.argv.slice(2)), sites=d.worldRoutes.nodes.filter(x=>!x.pending), siteMap=new Map(sites.map(x=>[x.id,x]));
const source=new Map(),candidates=[];
const floors=d.dungeonFloors.filter(x=>siteMap.has(x.dungeonId));
function add(foes,meta){if(!foes.length)return;const key=foes.map(e=>e.monsterId).sort().join('|')+'/'+meta.site+'/'+meta.kind;const candidate={foes,meta,key};candidates.push(candidate);for(const e of foes){if(!ids.has(e.monsterId))continue;if(!source.has(e.monsterId))source.set(e.monsterId,[]);source.get(e.monsterId).push(candidate);}}
function random(seed){return ()=>{seed=(seed+0x6d2b79f5)>>>0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
let seenPool=new Set();
for(const row of floors){
 const node=siteMap.get(row.dungeonId),context={site:node.id,star:node.rank,floor:row.floor};
 if(row.worldFixedEncounter){add(makeEncounter(d,node.id,row.floor,random(22),{boss:true}),{...context,kind:'fixed',formation:row.worldFixedEncounter.id});continue;}
 const f=row.worldEncounter?.formation;if(!f)continue;
 for(const p of f.patterns??[]){
  const key=node.id+'/'+p.id+'/'+p.enemies.join('|');if(seenPool.has(key))continue;seenPool.add(key);
  // Select exactly one existing authored pattern using the real encounter constructor.
  // Never invent species/positions or alter combat stats; not a probability sample.
  const override={...row,worldEncounter:{...row.worldEncounter,formation:{...f,counts:{[p.count]:100},patterns:[{...p,weight:100}]}}};
  const foes=makeEncounter(d,node.id,row.floor,random(33),{rowOverride:override});
  assert.deepEqual(foes.map(e=>e.monsterId).sort(),[...p.enemies].sort());
  add(foes,{...context,kind:'ordinary',formation:p.id});
 }
}
for(const node of sites){
 for(const option of node.bounties??[]){
  const row=floors.find(r=>r.dungeonId===node.id&&r.floor===option.floors[0]);
  for(let n=0;n<3;n++){const foes=makeWorldBountyOffer(d,node.id,row,option,'all',random(911+n)).enemies;add(foes,{site:node.id,star:node.rank,floor:row.floor,kind:'bounty',formation:option.id});}
 }
 if(rareHabitatId(d,node.id)){
  const rare=makeRare(node.id),base=candidates.find(x=>x.meta.site===node.id&&x.meta.kind==='ordinary');
  if(base){const foes=structuredClone(base.foes);if(foes.length===8)foes.pop();foes.push(rare);add(foes,{...base.meta,kind:'rare',formation:rare.monsterId});}
 }
}
for(const m of active.filter(x=>x.arenaOnly))add([makeEnemy(d,m.id,{lv:m.fixedStats?.level??m.rank*10,boss:true})],{site:'arena',star:m.rank,floor:0,kind:'arena',formation:m.id});
const missing=[...ids].filter(id=>!source.has(id));assert.equal(missing.length,0,'Uncovered catalog IDs '+missing.join(','));
const target=new Set(only.size?[...only]:ids);
const templates=new Map();
function party(star){
 if(templates.has(star))return structuredClone(templates.get(star));
 const g=createNewGame(d,defaultPartySpecs(d)),pool=dropRefreshPool(d,star).flatMap(r=>r.defs);
 for(const m of g.party){
  m.lv=Math.min(120,Math.max(5,star*10-3));
  m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
  for(const k of Object.keys(m.equip))m.equip[k]=null;
  const job=d.jobsById.get(m.job),weight=job.startArmorWeight;
  for(const slot of ['weapon','body','head','arm','offhand','cloak','accessory1','accessory2']){
   const def=pool.find(e=>slot==='weapon'?e.slot==='weapon'&&e.kind===job.startWeapon:slot==='offhand'?e.slot==='shield'&&e.kind==='small_shield':['head','body','arm'].includes(slot)?e.slot===slot&&e.armorWeight===weight:slot==='cloak'?e.slot==='cloak':e.slot==='accessory');
   if(!def)continue;
   const gear=makeGear(g,def.id,{rarity:'common'});gear.enh=3;
   if(canEquip(d,m,slot,gear).ok)m.equip[slot]=gear;
  }
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);assert(Number.isFinite(m.hp)&&m.hp>0);
 }
 templates.set(star,structuredClone(g));return g;
}
const tested=new Set(), actioned=new Set(), declared=new Map(), observed=new Map();let index=0,failed=0;
const picked=[];
while(target.size){
 // Greedy set-cover among real authored formations; prefer matching rare/arena
 // and full fixed/bounty formation to an isolated enemy.
 let best=null,score=0;
 for(const c of candidates){
  const count=new Set(c.foes.filter(e=>target.has(e.monsterId)).map(e=>e.monsterId)).size;
  if(!count)continue;
  if(count>score){score=count;best=c;}
 }
 assert(best,'missing uncovered candidates');
 for(const e of best.foes)target.delete(e.monsterId);
 picked.push(best);
}
// Optional conditional follow-up: preserve the real chosen action definition and
// its availability checks, give it selection priority only in a disposable battle.
// Construct explicitly synthetic state to exercise the author's conditional branch.
// No inference about normal trigger frequency or natural progression.
if(process.env.CONDITIONAL_FILE){
 const unresolved=JSON.parse(readFileSync(process.env.CONDITIONAL_FILE,'utf8'));
 // Guarantee each already-authored positive-weight escort count in the
 // follow-up. The basic smoke used three draws; uncommon escort counts may
 // have been missed. Restrict the existing count draw only, not escort IDs.
 for(const node of sites)for(const option of node.bounties??[])for(const floor of option.floors??[]){
  const row=floors.find(r=>r.dungeonId===node.id&&r.floor===floor);
  for(const [count,weight] of Object.entries(option.escortCounts))if(weight>0){
   const o={...option,escortCounts:{[count]:weight}};
   const foe=makeWorldBountyOffer(d,node.id,row,o,'all',random(1700+Number(count))).enemies;
   add(foe,{site:node.id,star:node.rank,floor,kind:'bounty-escort-control',formation:option.id});
  }
 }
 const cache=new Map(), previewCache=new Map();
 const actual=(c)=>{if(!cache.has(c.key))cache.set(c.key,prepareBenchmarkEnemies(c.foes,{...rules,dungeonId:c.meta.site,floor:c.meta.floor}));return cache.get(c.key);};
 const preview=(c)=>{if(!previewCache.has(c.key)){const foes=structuredClone(actual(c));for(const e of foes)reassessEnemyProfile(e,d.monsters.get(e.monsterId)?.rank);previewCache.set(c.key,foes);}return previewCache.get(c.key);};
 const wanted=Object.entries(unresolved).flatMap(([id,names])=>names.map(name=>({id,name})));
 const limit=Number(process.env.CONDITIONAL_LIMIT??wanted.length),offset=Number(process.env.CONDITIONAL_OFFSET??0);
 let ok=0,notEligible=0,notFound=0,errors=0,processed=0;
 for(const {id,name} of wanted.slice(offset,offset+limit)){
  processed++;const options=source.get(id)??[], matching=[];
  for(const c of options){const prepared=preview(c),i=prepared.findIndex(e=>e.monsterId===id&&e.skillProfile?.skills?.some(s=>s.name===name));if(i<0)continue;const sk=prepared[i].skillProfile.skills.find(s=>s.name===name);matching.push({c,i,sk,number:prepared.length});}
  if(!matching.length){notFound++;console.log(JSON.stringify({type:'conditional',id,name,outcome:'no-profile-source'}));continue;}
  matching.sort((a,b)=>b.number-a.number);
  let attempts=[],hit=null;
  // Repeated patterns from the same site/companion arrangement do not improve the condition.
  const unique=new Map();for(const x of matching){const k=x.c.meta.site+'|'+actual(x.c).map(e=>e.monsterId).join('|');if(!unique.has(k))unique.set(k,x);}
  for(const {c,i,sk} of [...unique.values()].slice(0,12)){
   try{
    const g=party(Math.max(1,Math.min(12,c.meta.star))),b=createBattle(d,g,{enemies:structuredClone(actual(c)),seed:410080+processed,canFlee:false}),e=b.enemies[i];
    const w=sk.when??{},minPhase=w.minPhase??0,maxPhase=w.maxPhase??Infinity;
    b.round=Math.max(1,w.fromRound??1);b.redesignPlayerActions=10;
    e.redesignPhase=minPhase;
    const thresholds=e.skillProfile.redesignPhaseThresholds??[];
    const phaseHp=minPhase?thresholds[minPhase-1]??100:100;
    e.hp=Math.max(1,Math.floor(e.maxHp*Math.min(phaseHp,w.selfHpAtMost??100)/100));advanceRedesignPhase(e);
    if(e.redesignPhase>maxPhase){attempts.push({site:c.meta.site,why:'fixture phase constraint',phase:e.redesignPhase,when:w});continue;}
    const out=w.outputAtLeast??sk.outputCost??0;
    if(out>0)e.buffs.coreOutput=[out,9999];
    if(['heal','cover','buff','barrier','resource'].includes(sk.kind)){
     for(const u of b.enemies){
      if(sk.kind==='heal'||w.targetHpAtMost!==undefined)u.hp=Math.max(1,Math.floor(u.maxHp*(w.targetHpAtMost??40)/100));
      if(w.unbuffedStat)delete u.buffs[w.unbuffedStat];
      if(w.targetNotBuffed)delete u.buffs[w.targetNotBuffed];
     }
    }else{
     const m=g.party[0],a=b.allies[0];m.hp=Math.max(1,Math.floor(maxHp(d,m)*(w.targetHpAtMost??100)/100));
     const status=w.targetHas??w.targetHasAny?.find(s=>s!=='petrify')??w.targetHasAny?.[0]??w.afterPlayerActionSinceStatus;
     if(status){a.statuses[status]={turns:3,n:1,actor:0};a.redesignStatusClock={[status]:0};}
     if(w.targetLacks)delete a.statuses[w.targetLacks];
    }
    const eligible=g.party.flatMap((m,j)=>m.hp>0&&!b.allies[j].statuses.petrify?[j]:[]);
    const choices=redesignChoices(d,g,b,i,eligible,maxHp),choice=choices.find(x=>x.skill.id===sk.id||x.skill.name===name);
    if(!choice){attempts.push({site:c.meta.site,kind:sk.kind,why:'not eligible with constructed state',when:w,mp:e.mp,skillMp:sk.mp,phase:e.redesignPhase,existingFriends:b.enemies.length-1,choices:choices.map(x=>x.skill.id)});continue;}
    // Priority changes only the verification fixture's selection, not the
    // requirements, resource consumption, effect parameters or definition.
    e.skillProfile.skills=e.skillProfile.skills.map(s=>{
     const priority=s.id===sk.id?1:0;
     return {...s,priority,priorityOnce:false,...(s.phaseVariants?{phaseVariants:Object.fromEntries(Object.entries(s.phaseVariants).map(([k,v])=>[k,{...v,priority,priorityOnce:false}]))}:{})};
    });
    const events=[],before={mp:e.mp,hp:g.party.map(x=>x.hp),enemyHp:b.enemies.map(x=>x.hp)};
    const onEnemyAction=(j,n)=>events.push({j,name:n,round:b.round});
    b.queue=[{side:'enemy',i},{side:'ally',i:5}];b.turn=null;
    nextTurn(d,g,b,{onEnemyAction});
    const charged=e.redesignCharge?.skill?.id===sk.id;
    if(charged&&!b.result){
     b.round=e.redesignCharge.round;b.turn=null;b.pending=null;b.queue=[];
     nextTurn(d,g,b,{onEnemyAction});
    }
    const actualExecution=events.some(x=>x.j===i&&x.name===choice.skill.name)&&e.lastSkillId===choice.skill.id;
    for(const m of g.party)assert(Number.isFinite(m.hp)&&m.hp>=0&&Number.isFinite(m.mp)&&m.mp>=0);
    for(const u of b.enemies)for(const k of ['hp','maxHp','str','mag','def','res','spd','mp','maxMp'])assert(Number.isFinite(u[k])&&u[k]>=0,id+' '+k);
    const record={site:c.meta.site,formation:c.meta.formation,skill:sk.id,kind:sk.kind,when:w,seed:410080+processed,actualChoice:choice.skill.id,actualName:choice.skill.name,lastSkill:e.lastSkillId,charged,events,before,after:{mp:e.mp,hp:g.party.map(x=>x.hp),enemyHp:b.enemies.map(x=>x.hp),playerStatus:b.allies.map(x=>Object.keys(x.statuses)),enemyBuffs:e.buffs,cover:e.redesignCover??null}};
    if(actualExecution){hit=record;break;}
    attempts.push({...record,why:'choice eligible; announcement/lastSkill not confirmed'});
   }catch(err){attempts.push({site:c.meta.site,why:'runtime exception',error:err.stack});errors++;}
  }
  if(hit){ok++;console.log(JSON.stringify({type:'conditional',id,name,outcome:'executed',...hit}));}
  else{notEligible++;console.log(JSON.stringify({type:'conditional',id,name,outcome:'unresolved',attempts}));}
 }
 console.log(JSON.stringify({type:'conditional-summary',requested:wanted.length,offset,processed,executed:ok,unresolved:notEligible,notFound,exceptions:errors,scope:'synthetic legal source formation conditions; test selection priority only; not normal trigger-frequency evidence'}));
 process.exit(0);
}
for(const c of picked){
 const meta=c.meta, star=Math.max(1,Math.min(12,meta.star)),g=party(star), seed=Number(78001+index*97);index++;
 const foes=prepareBenchmarkEnemies(c.foes,{...rules,dungeonId:meta.site,floor:meta.floor});
 const b=createBattle(d,g,{enemies:foes,seed,canFlee:false});const actions={},declaredHere={},declaredNamesHere={},errs=[];
 for(const e of b.enemies){tested.add(e.monsterId);declaredHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.id)??[])];declaredNamesHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.name)??[])];for(const s of e.skillProfile?.skills??[]){if(!declared.has(e.monsterId))declared.set(e.monsterId,new Set());declared.get(e.monsterId).add(s.name);}}
 let questions=0,steps=0,blocked=0;
 try{
  while(!b.result&&b.round<=6&&steps++<150){
   const turn=nextTurn(d,g,b,{onEnemyAction:(i,name)=>{const id=b.enemies[i].monsterId;actioned.add(id);(actions[id]??={})[name]=(actions[id]?.[name]??0)+1;if(!observed.has(id))observed.set(id,new Set());observed.get(id).add(name);}});
   if(!turn||b.round>6||b.result)break;
   if(!prepareQuizAction(d,g,b))continue;
   setPending(b,{type:'redesignGuard'},{wordId:'audit-catalog'});
   const res=resolvePending(d,g,b,true);questions++;if(res.blocked)blocked++;
   for(const m of g.party)assert(Number.isFinite(m.hp)&&m.hp>=0&&Number.isFinite(m.mp)&&m.mp>=0);
   for(const e of b.enemies)for(const k of ['hp','maxHp','str','mag','def','res','spd','mp','maxMp'])assert(Number.isFinite(e[k])&&e[k]>=0,e.monsterId+' '+k+' '+e[k]);
  }
 }catch(e){errs.push(e.stack);failed++;}
 console.log(JSON.stringify({type:'formation',...meta,seed,foes:b.enemies.map(e=>e.monsterId),declaredHere,declaredNamesHere,actions,questions,round:b.round,outcome:b.result,blocked,steps,errors:errs}));
}
const desired=only.size?only:ids;
console.log(JSON.stringify({type:'summary',catalogIds:ids.size,sourceCoverage:source.size,formations:picked.length,desired:desired.size,tested:[...desired].filter(id=>tested.has(id)).length,activeWithAnnouncedAction:[...desired].filter(id=>actioned.has(id)).length,withoutAction:[...desired].filter(id=>!actioned.has(id)),failed,declaredNames:[...declared.values()].reduce((s,v)=>s+v.size,0),declaredObserved:[...declared].reduce((s,[id,names])=>s+[...names].filter(n=>observed.get(id)?.has(n)).length,0),observedNames:[...observed.values()].reduce((s,v)=>s+v.size,0),scope:'guard-only 6-round cap, legal source formations, no difficulty or all conditions claim'}));
if(failed)process.exitCode=1;
