// Fresh public generation (fixed gear + pinned enemy release) — every active catalog ID in a legally authored habitat/formation (or arena/rare path).
// Controlled gear/levels; guard-only player actions so enemies have opportunities.
// This is a runtime smoke, not natural progression, balance, or complete skill coverage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {redesignChoices,advanceRedesignPhase} from '../../js/enemy-actions-v2.js';
import {reassessEnemyProfile} from '../../js/status-balance.js';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {catalogMonsters} from '../../js/monster-catalog.js';
import {catalogAction} from '../../js/monster-catalog-details.js';
import {catalogSpecialActions,settleEnemySpecials,specialOnHpLoss} from '../../js/enemy-redesign-special.js';
import {learnMonsterAction,observedMonsterActions} from '../../js/monster-knowledge.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {rareHabitatId,makeRare} from '../../js/rare-species.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canEquip,maxHp,maxMp} from '../../js/character.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {applyEnemyBehaviors} from '../../js/enemy-redesign-runtime.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../../js/dungeon.js';

import {makeFixedEquipmentGear,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
const d=await loadPublicGameData(), active=catalogMonsters(d), ids=new Set(active.map(m=>m.id)), rules=activeWorldEnemyCombatRules(d);
const only=new Set(process.argv.slice(2)), sites=d.worldRoutes.nodes.filter(x=>!x.pending), siteMap=new Map(sites.map(x=>[x.id,x]));
const source=new Map(),candidates=[], contexts=new Map();
function runContext(site,floor=1){
 if(!contexts.has(site)){
  const node=siteMap.get(site), run={...rules,dungeonId:site,worldVersion:2};
  pinEnemyStatPreview(d,run);
  pinEnemyActionCounts(d,run);
  pinEnemyStatsForSite(d,run,node);
  assert.equal(run.enemyBehaviorRevision,1);
  contexts.set(site,{run,live:enemyActionDataForRun(encounterStatsForRun(d,run),run)});
 }
 const {run,live}=contexts.get(site);
 return {run:{...run,floor},live};
}
function prepare(c){
 const {run}=runContext(c.meta.site,c.meta.floor);
 const foes=structuredClone(c.foes);
 if(c.meta.site!=='arena'){
  applyEnemyTacticsForRun(run,foes);
  applyEnemyBehaviors(run,foes,c.meta.star);
  applyScopedBossBasicAttacks(run,foes);
 }
 return foes;
}
const floors=d.dungeonFloors.filter(x=>siteMap.has(x.dungeonId));
function add(foes,meta){if(!foes.length)return;const key=foes.map(e=>e.monsterId).sort().join('|')+'/'+meta.site+'/'+meta.floor+'/'+meta.kind;const candidate={foes,meta,key};candidates.push(candidate);for(const e of foes){if(!ids.has(e.monsterId))continue;if(!source.has(e.monsterId))source.set(e.monsterId,[]);source.get(e.monsterId).push(candidate);}}
function random(seed){return ()=>{seed=(seed+0x6d2b79f5)>>>0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
let seenPool=new Set();
for(const row of floors){
 const node=siteMap.get(row.dungeonId),context={site:node.id,star:node.rank,floor:row.floor};
 if(row.worldFixedEncounter){add(makeEncounter(runContext(node.id,row.floor).live,node.id,row.floor,random(22),{boss:true}),{...context,kind:'fixed',formation:row.worldFixedEncounter.id});continue;}
 const f=row.worldEncounter?.formation;if(!f)continue;
 for(const p of f.patterns??[]){
  const key=node.id+'/'+p.id+'/'+p.enemies.join('|');if(seenPool.has(key))continue;seenPool.add(key);
  // Select exactly one existing authored pattern using the real encounter constructor.
  // Never invent species/positions or alter combat stats; not a probability sample.
  const override={...row,worldEncounter:{...row.worldEncounter,formation:{...f,counts:{[p.count]:100},patterns:[{...p,weight:100}]}}};
  const foes=makeEncounter(runContext(node.id,row.floor).live,node.id,row.floor,random(33),{rowOverride:override});
  assert.deepEqual(foes.map(e=>e.monsterId).sort(),[...p.enemies].sort());
  add(foes,{...context,kind:'ordinary',formation:p.id});
 }
}
for(const node of sites){
 for(const option of node.bounties??[]){
  const row=floors.find(r=>r.dungeonId===node.id&&r.floor===option.floors[0]);
  for(let n=0;n<3;n++){const foes=makeWorldBountyOffer(runContext(node.id,row.floor).live,node.id,row,option,'all',random(911+n)).enemies;add(foes,{site:node.id,star:node.rank,floor:row.floor,kind:'bounty',formation:option.id});}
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
 const g=createNewGame(d,defaultPartySpecs(d)),catalog=d.fixedEquipmentCatalog,pool=catalog.atStar(star);
 for(const m of g.party){
  m.lv=Math.min(120,Math.max(5,star*10-1));
  m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
  for(const k of Object.keys(m.equip))m.equip[k]=null;
  const job=d.jobsById.get(m.job),weight=job.startArmorWeight;
  for(const slot of ['weapon','body','head','arm','offhand','cloak','accessory1','accessory2']){
   const def=pool.find(e=>slot==='weapon'?e.category==='weapon'&&e.subtype===job.startWeapon:
     slot==='offhand'?e.category==='shield'&&e.subtype==='small_shield':
     ['head','body','arm'].includes(slot)?e.slot===slot&&e.subtype===weight&&e.fixed.kind==='standard':
     slot==='cloak'?e.category==='cloak'&&e.fixed.kind==='cloak_balanced':
     e.category==='accessory'&&e.id.startsWith(slot==='accessory1'?'acc_stat_res_s':'acc_stat_hp_s'));
   if(!def)continue;
   const gear=makeFixedEquipmentGear(catalog,g,def.id,3);
   if(canEquip(d,m,slot,gear).ok)m.equip[slot]=gear;
  }
  assert(Object.values(m.equip).filter(Boolean).every(isFixedEquipmentGear));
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

// Static inventory of actual prepared techniques across all authored source formations.
if(process.env.CATALOG_ONLY){
 const rows=new Map();
 for(const c of candidates)for(const e of prepare(c)){
   for(const [phase,skills] of [e.skillProfile?.skills??[],e.redesignSpecial?.phase2Profile?.skills??[],catalogSpecialActions(e)].entries())for(const authored of skills){
     const expanded=[authored,...Object.values(authored.phaseVariants??{}).map(v=>({...authored,...v}))];
     for(const base of [...expanded]){
       if(base.alternatingBasic)expanded.push({...base,...base.alternatingBasic});
       if(base.basic&&base.magic&&base.silenceFallback)expanded.push({...base,...base.silenceFallback,
         magic:false,type:'physical',status:undefined,statusRate:undefined,ailments:undefined});
     }
     for(const skill of expanded){
       const key=JSON.stringify([e.monsterId,c.meta.star,e.redesignBossPlacement??'',phase,skill]);
       if(!rows.has(key))rows.set(key,{id:e.monsterId,star:c.meta.star,placement:e.redesignBossPlacement??null,phase,site:c.meta.site,skill});
     }
   }
 }
 const kindLabel={attack:'攻撃',charge:'溜め攻撃',heal:'回復',buff:'強化',cover:'かばう',barrier:'障壁',
  resource:'資源操作',reflect:'反射',speedDisrupt:'弱体化',passiveWait:'特殊行動',special:'特殊行動'};
 const targetLabel={all:'全体',self:'自身',otherEnemy:'敵側の味方1体',ally:'敵側の味方1体',enemySide:'敵側1体'};
 for(const row of rows.values()){
  const s=row.skill,context=[row.id,row.star,row.phase,s.name].join('/');
  const attack=['attack','charge'].includes(s.kind),raw=s.targets??s.target;
  assert.equal(typeof s.name,'string',context);
  assert.ok(Object.hasOwn(kindLabel,s.kind),context+' kind');
  assert.ok(Number.isFinite(s.mp)&&s.mp>=0,context+' MP');
  assert.ok(Number.isInteger(s.cooldown)&&s.cooldown>=0,context+' CD');
  const target=typeof raw==='number'?(raw===1?'単体':'最大'+raw+'体'):targetLabel[raw];
  assert.ok(target,context+' target');
  const action=catalogAction(d,s);
  assert.equal(action.kind,kindLabel[s.kind],context);
  assert.equal(action.target,target,context);
  assert.equal(action.basic,Boolean(s.basic),context);
  if(attack){
   const els=Array.isArray(s.element)?s.element:String(s.element??'none').split('|');
   assert.ok(els.every(el=>el==='none'||d.elements.has(el)),context);
   assert.equal(action.element,els.map(el=>el==='none'?'無属性':d.elements.get(el).name).join('・'),context);
   assert.equal(action.type,s.magic?'魔法':'物理',context);
  }
  for(const a of s.ailments??[]){
   assert.ok(d.statusEffects.has(a.id)&&Number.isFinite(a.rate)&&a.rate>=0&&a.rate<=1,context+' status');
  }
  const expected=[...new Set((s.ailments??[]).map(a=>a.id))].map(id=>d.statusEffects.get(id).name).sort();
  assert.deepEqual([...action.statuses].sort(),expected,context);
  if(s.targetDebuff?.stat)assert.ok(action.effect.includes('低下'),context+' secondary stat');
  if(s.kind==='speedDisrupt')assert.ok(action.effect.includes('次の巡'),context+' speed effect');
  // Round-trip the actual observation path, including conditional target/effect
  // metadata, as opposed to checking only the source master renderer.
  const game={catalog:{}}, enemy={monsterId:row.id};
  learnMonsterAction(game,enemy,s);
  const stored=observedMonsterActions(JSON.parse(JSON.stringify(game)),enemy)[0];
  const observed=catalogAction(d,stored);
  for(const field of ['kind','target','basic','type','element'])assert.equal(observed[field],action[field],context+' '+field);
  assert.deepEqual([...observed.statuses].sort(),expected,context);
  if(s.targetDebuff?.stat||s.kind==='speedDisrupt')assert.ok(observed.effect.includes(action.effect),context+' observed effect');
  console.log(JSON.stringify({...row,display:action,observed}));
 }

 process.exit(0);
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
   const foe=makeWorldBountyOffer(runContext(node.id,row.floor).live,node.id,row,o,'all',random(1700+Number(count))).enemies;
   add(foe,{site:node.id,star:node.rank,floor,kind:'bounty-escort-control',formation:option.id});
  }
 }
 const cache=new Map(), previewCache=new Map();
 const actual=(c)=>{if(!cache.has(c.key))cache.set(c.key,prepare(c));return cache.get(c.key);};
 const preview=(c)=>{if(!previewCache.has(c.key)){const foes=structuredClone(actual(c));for(const e of foes)if(!e.skillProfile?.redesignOrdinary&&!e.redesignBossPlacement&&!e.redesignIndividual)reassessEnemyProfile(e,d.monsters.get(e.monsterId)?.rank);previewCache.set(c.key,foes);}return previewCache.get(c.key);};
 const wanted=Object.entries(unresolved).flatMap(([id,names])=>names.map(name=>({id,name})));
 const limit=Number(process.env.CONDITIONAL_LIMIT??wanted.length),offset=Number(process.env.CONDITIONAL_OFFSET??0);
 let ok=0,notEligible=0,notFound=0,errors=0,processed=0;
 for(const {id,name} of wanted.slice(offset,offset+limit)){
  processed++;const options=source.get(id)??[], matching=[];
  for(const c of options){
   const matchingName=s=>s.name===name||s.silenceFallback?.name===name;
   const prepared=preview(c),i=prepared.findIndex(e=>e.monsterId===id&&[...(e.skillProfile?.skills??[]),...(e.redesignSpecial?.phase2Profile?.skills??[])].some(matchingName));
   if(i<0)continue;
   const sk=prepared[i].skillProfile.skills.find(matchingName),second=prepared[i].redesignSpecial?.phase2Profile?.skills?.find(matchingName);
   if(sk)matching.push({c,i,sk,number:prepared.length,phase2:false});
   if(second)matching.push({c,i,sk:second,number:prepared.length,phase2:true});
  }
  if(!matching.length){notFound++;console.log(JSON.stringify({type:'conditional',id,name,outcome:'no-profile-source'}));continue;}
  matching.sort((a,b)=>b.number-a.number);
  let attempts=[],hit=null;
  // Repeated patterns from the same site/companion arrangement do not improve the condition.
  const unique=new Map();for(const x of matching){const k=x.c.meta.site+'|'+x.phase2+'|'+actual(x.c).map(e=>e.monsterId).join('|');if(!unique.has(k))unique.set(k,x);}
  for(const {c,i,sk,phase2} of [...unique.values()].slice(0,12)){
   try{
    const g=party(Math.max(1,Math.min(12,c.meta.star))),b=createBattle(d,g,{enemies:structuredClone(actual(c)),seed:410080+processed,canFlee:false}),e=b.enemies[i];
    const fallback=sk.silenceFallback?.name===name&&sk.name!==name;
    const w=sk.when??{},minPhase=w.minPhase??0,maxPhase=w.maxPhase??Infinity;
    b.round=Math.max(1,w.fromRound??1);b.redesignPlayerActions=10;
    if(phase2){
      const spec=e.redesignSpecial;
      if(spec?.kind==='gauge'){e.hp=0;specialOnHpLoss(b,i,{actionId:1});}
      else if(spec?.kind==='shared'){
       e.hp=Math.max(1,Math.floor(e.maxHp*spec.threshold/100));
       settleEnemySpecials(b,{actionId:1});
      }
      if(spec?.phase!==2){attempts.push({site:c.meta.site,why:'phase transition not available'});continue;}
    }
    e.redesignPhase=minPhase;
    const thresholds=e.skillProfile.redesignPhaseThresholds??[];
    const phaseHp=minPhase?thresholds[minPhase-1]??100:100;
    e.hp=Math.max(1,Math.floor(e.maxHp*Math.min(phaseHp,w.selfHpAtMost??100)/100));advanceRedesignPhase(e);
    if(fallback)e.statuses.silence={turns:3};
    if(e.redesignPhase>maxPhase){attempts.push({site:c.meta.site,why:'fixture phase constraint',phase:e.redesignPhase,when:w});continue;}
    const out=w.outputAtLeast??sk.outputCost??0;
    if(out>0)e.buffs.coreOutput=[out,9999];
    if(['heal','cover','buff','barrier','resource'].includes(sk.kind)){
     for(const u of b.enemies){
      if(sk.kind==='heal'||w.targetHpAtMost!==undefined||w.targetHpBelow!==undefined)u.hp=Math.max(1,Math.floor(u.maxHp*Math.min(w.targetHpAtMost??100,(w.targetHpBelow??101)-1,40)/100));
      if(w.unbuffedStat)delete u.buffs[w.unbuffedStat];
      if(w.targetNotBuffed)delete u.buffs[w.targetNotBuffed];
     }
    }else{
     const m=g.party[0],a=b.allies[0];m.hp=Math.max(1,Math.floor(maxHp(d,m)*(w.targetHpAtMost??100)/100));
     const status=w.targetHas??w.targetHasAny?.find(s=>s!=='petrify')??w.targetHasAny?.[0]??w.afterPlayerActionSinceStatus;
     if(status){a.statuses[status]={turns:3,n:1,actor:0};a.redesignStatusClock={[status]:0};}
     if(w.targetLacks)delete a.statuses[w.targetLacks];
    }
    if(Number.isFinite(w.maxPlayerTargets))for(let j=w.maxPlayerTargets;j<g.party.length;j++)g.party[j].hp=0;
    const eligible=g.party.flatMap((m,j)=>m.hp>0&&!b.allies[j].statuses.petrify?[j]:[]);
    const choices=redesignChoices(d,g,b,i,eligible,maxHp),choice=choices.find(x=>x.skill.name===name||(x.skill.id===sk.id&&!fallback));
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
// Extended guard-only runs may supply a larger round cap and a controlled
// between-opportunity HP refill; this is a synthetic enemy-policy observation,
// never a normal survival/clear-rate measurement. The default is unchanged.
const rounds=Number(process.env.ENEMY_AUDIT_ROUNDS??6),refill=process.env.ENEMY_AUDIT_REFILL==='1';
const enemyHpPct=Number(process.env.ENEMY_AUDIT_ENEMY_HP_PCT??100);
const enemyStatus=process.env.ENEMY_AUDIT_ENEMY_STATUS??'',allyStatus=process.env.ENEMY_AUDIT_ALLY_STATUS??'';
assert(!enemyStatus||d.statusEffects.has(enemyStatus));
assert(!allyStatus||d.statusEffects.has(allyStatus));
assert(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=100);
assert(Number.isFinite(enemyHpPct)&&enemyHpPct>0&&enemyHpPct<=100);
for(const c of picked){
 const meta=c.meta, star=Math.max(1,Math.min(12,meta.star)),g=party(star), seed=Number(process.env.ENEMY_AUDIT_SEED??78001)+index*97;index++;
 const foes=prepare(c);
 const b=createBattle(d,g,{enemies:foes,seed,canFlee:false});const actions={},declaredHere={},declaredNamesHere={},errs=[];
 if(enemyHpPct!==100)for(const e of b.enemies)e.hp=Math.max(1,Math.floor(e.maxHp*enemyHpPct/100));
 if(enemyStatus)for(const e of b.enemies)e.statuses[enemyStatus]={turns:3,n:1,actor:0};
 if(allyStatus)for(const a of b.allies){a.statuses[allyStatus]={turns:3,n:1,actor:0};a.redesignStatusClock={[allyStatus]:0};}
 for(const e of b.enemies){tested.add(e.monsterId);declaredHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.id)??[])];declaredNamesHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.name)??[])];for(const s of e.skillProfile?.skills??[]){if(!declared.has(e.monsterId))declared.set(e.monsterId,new Set());declared.get(e.monsterId).add(s.name);}}
 let questions=0,steps=0,blocked=0;
 try{
  while(!b.result&&b.round<=rounds&&steps++<Math.max(150,rounds*25)){
   const turn=nextTurn(d,g,b,{onEnemyAction:(i,name)=>{const id=b.enemies[i].monsterId;actioned.add(id);(actions[id]??={})[name]=(actions[id]?.[name]??0)+1;if(!observed.has(id))observed.set(id,new Set());observed.get(id).add(name);}});
   if(!turn||b.round>rounds||b.result)break;
   if(!prepareQuizAction(d,g,b))continue;
   setPending(b,{type:'redesignGuard'},{wordId:'audit-catalog'});
   const res=resolvePending(d,g,b,true);questions++;if(res.blocked)blocked++;
   if(refill)for(const m of g.party)if(m.hp>0)m.hp=maxHp(d,m);
   for(const m of g.party)assert(Number.isFinite(m.hp)&&m.hp>=0&&Number.isFinite(m.mp)&&m.mp>=0);
   for(const e of b.enemies)for(const k of ['hp','maxHp','str','mag','def','res','spd','mp','maxMp'])assert(Number.isFinite(e[k])&&e[k]>=0,e.monsterId+' '+k+' '+e[k]);
  }
 }catch(e){errs.push(e.stack);failed++;}
 console.log(JSON.stringify({type:'formation',...meta,seed,foes:b.enemies.map(e=>e.monsterId),declaredHere,declaredNamesHere,actions,questions,round:b.round,outcome:b.result,blocked,steps,errors:errs}));
}
const desired=only.size?only:ids;
console.log(JSON.stringify({type:'summary',catalogIds:ids.size,sourceCoverage:source.size,formations:picked.length,desired:desired.size,tested:[...desired].filter(id=>tested.has(id)).length,activeWithAnnouncedAction:[...desired].filter(id=>actioned.has(id)).length,withoutAction:[...desired].filter(id=>!actioned.has(id)),failed,declaredNames:[...declared.values()].reduce((s,v)=>s+v.size,0),declaredObserved:[...declared].reduce((s,[id,names])=>s+[...names].filter(n=>observed.get(id)?.has(n)).length,0),observedNames:[...observed.values()].reduce((s,v)=>s+v.size,0),scope:'guard-only '+rounds+'-round cap, legal source formations, '+(refill?'HP refill synthetic, ':'')+(enemyHpPct!==100?'enemy initial HP '+enemyHpPct+'% synthetic, ':'')+(enemyStatus?'enemy initial '+enemyStatus+' synthetic, ':'')+(allyStatus?'ally initial '+allyStatus+' synthetic, ':'')+'no difficulty or all conditions claim'}));
if(failed)process.exitCode=1;
