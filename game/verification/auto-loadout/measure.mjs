// Isolated synthetic fixture audit; no live balance or user save changes.
// Supporting five actors and inventory/skills/seeds are matched; only the focal actor's loadout changes.
import assert from 'node:assert/strict';
import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,computeStats,gearDef,equipRecommended,canEquip,equipmentRequiredLevel,slotAcceptsGear,SLOTS} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,capacity,usedCapacity,changeJob,skillWeaponBlock} from '../../js/growth.js';
import {mintFixedEquipmentBatch,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../../js/dungeon.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar,validateMagicStoneLoadout,equippedMagicStones,assertMagicStoneState} from '../../js/magic-stone-state.js';
import {magicStoneCatalog as catalog} from '../../js/magic-stone-catalog.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {equippedUltimateIds} from '../../js/ultimate-slots.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {rngFor} from '../../../sim/balance.mjs';

const old=process.env.OLD_CHARACTER?(await import(pathToFileURL(process.env.OLD_CHARACTER))).equipRecommended:equipRecommended;
const variants=(process.env.VARIANTS??'old,new,wide').split(',');
const solver=variants.some(x=>x!=='old'&&x!=='exact')?(await import(process.env.SOLVER?pathToFileURL(process.env.SOLVER):'../../js/auto-loadout.js')).recommendAutoLoadout:null;
const exactEvaluator=variants.includes('exact')?(await import(process.env.EVALUATOR?pathToFileURL(process.env.EVALUATOR):'../../js/recommendation-evaluator.js')).makeAutoEvaluator:null;
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
assert(d.currentBattleOnly&&d.fixedEquipmentPublicRelease&&d.fixedEquipmentCatalog);
const stars=process.argv.slice(2).map(Number);
assert(stars.length&&stars.every(s=>Number.isInteger(s)&&s>=1&&s<=12));
const draws=+(process.env.DRAWS??1),salt=+(process.env.SALT??11004),out=process.env.OUT,mode=process.env.MODE??'both';
const profiles=(process.env.INVENTORIES??'standard').split(',');
const locks=(process.env.LOCKS??'0').split(',').map(Number);
const accuracies=(process.env.ACCURACIES??'1,.9,.8').split(',').map(Number);
const battles=process.env.BATTLES==='1', pressure=process.env.PRESSURE==='1', attached=process.env.ATTACHED_STONE==='1';
const jobsFilter=process.env.JOBS?new Set(process.env.JOBS.split(',')):null;
const groups=[
 ['warrior','monk','dark_knight','berserker','samurai','ascetic','executioner','pirate','hero','demon_lord','sword_saint','overlord'],
 ['knight','paladin','gladiator','dragoon','puppeteer','machinist'],
 ['thief','hunter','ninja','assassin','bounty_hunter','gunner','beastmaster','jester','gambler','archaeologist'],
 ['white_mage','warrior_monk','shrine_maiden','apothecary','saint'],
 ['bard','dancer','strategist','merchant','cook'],
 ['black_mage','spellblade','elementalist','witch','hexer','necromancer','onmyoji','summoner','druid','astrologer','alchemist','sage'],
];
const slotByJob=Object.fromEntries(groups.flatMap((js,i)=>js.map(j=>[j,i])));
assert.deepEqual([...d.jobs.map(j=>j.id)].sort(),Object.keys(slotByJob).sort());
const pref=[['attack','self_buff'],['ally_buff','party_buff','attack'],['attack','status','debuff'],['heal','heal_all','cure','revive'],['party_buff','ally_buff','cure','attack'],['attack','debuff']];
const roles=['normal','strong','midboss','boss','bounty'];
const shuffle=(rows,rng)=>{const a=[...rows];for(let i=a.length-1;i>0;i--){let j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
function train(m,slot,star){
 m.ap=star*(pressure?40:250);m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:null,ultimates:[]};m.masteredJobs=[];
 const p=pref[slot],priority=s=>s.isFinal?100:s.kind==='passive'?25:(p.includes(s.kind)?p.indexOf(s.kind)*4:30)+Math.min(3,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const up=skills.find(s=>!upgradeSkillBlock(d,m,s));if(up){upgradeSkill(d,m,up.id);continue;}break;}
 const max=capacity(d,m),used=usedCapacity(d,m);assert(used.actions<=max.actions&&used.passives<=max.passives);
}
function legalJobAt(star,id){
 const t=JOB_ARENA_TIERS.find(x=>x.jobs.includes(id));
 return !t||star>JOB_ARENA_TIERS.indexOf(t)+1;
}
function addGear(g,model,quality=0){return mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,[{id:model.id,quality}])[0];}
function starter(g,m,star){
 const j=d.jobsById.get(m.job),models=d.fixedEquipmentCatalog.atStar(star);
 m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 const slots=['weapon','body','offhand','head','arm','cloak','accessory1','accessory2'];
 for(const s of slots){
  const category=['body','head','arm'].includes(s)?'armor':s==='offhand'?'shield':s.startsWith('accessory')?'accessory':s;
  const candidates=models.filter(x=>x.category===category&&(category!=='armor'||x.slot===s))
  .map(x=>({x,e:addGear(g,x)}));
  // Catalog-derived preferred weapon and armor, choose smallest load feasible; no free item is called naturally earned.
  candidates.sort((a,b)=>{
    const score=({e})=>{const q=gearDef(d,e);return Number(category==='weapon'&&q.kind!==j.startWeapon)*100+Number(category==='armor'&&q.armorWeight!==j.startArmorWeight)*20+(q.fixedTraits?.weight??0);};
    return score(a)-score(b)||a.x.id.localeCompare(b.x.id);
  });
  const choice=candidates.find(({e})=>canEquip(d,m,s,e).ok);
  if(choice)m.equip[s]=choice.e;
 }
 assert(m.equip.weapon,'missing weapon '+m.job);
 assert(equipmentWeight(d,m).ok);
}
function base(star){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
 g.worldJourney.stones=d.worldRoutes.stones.filter(s=>s.entries?.every(k=>(d.worldRoutes.nodes.find(n=>n.key===k)?.rank??1)<=star)).map(s=>s.id);
 g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>n.rank<=star&&!n.pending).map(n=>n.key);
 assert.equal(magicStoneProgressStar(d,g),star);
 // Controlled all-job test authorization. Does not imply these jobs are unlocked in a natural campaign.
 g.unlockedJobs=d.jobs.map(j=>j.id);g.storage.gear=[];g.magicStoneV1=emptyMagicStoneState();
 for(const [slot,m] of g.party.entries()){m.lv=star*10-(pressure?9:5);m.xp=0;starter(g,m,pressure?Math.max(1,star-1):star);train(m,slot,star);m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
 return g;
}
function fixture(base,star,id,profile,locked){
 const g=structuredClone(base),slot=slotByJob[id],m=g.party[slot];
 if(m.job!==id){m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));changeJob(d,g,slot,id);}
 starter(g,m,Math.max(1,star-1));train(m,slot,star);
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 const pool=d.fixedEquipmentCatalog.atStar(star);
 const rng=rngFor(seedFor('autoLoadout',salt,star,id,profile));
 const counts={sparse:[8,0],standard:[24,12],rich:[72,48],large:[300,240]}, [gearN,stonesN]=counts[profile]??[];
 assert(Number.isInteger(gearN));
 // Inventory quotas cover all categories, including incompatible candidates and duplicates at rich size.
 const category=['weapon','armor','shield','cloak','accessory'];
 const pieces=Object.fromEntries(category.map(k=>[k,shuffle(pool.filter(p=>p.category===k),rng)]));
 g.storage.gear=[];
 for(let i=0;i<gearN;i++){const k=category[i%category.length],p=pieces[k][Math.floor(i/category.length)%pieces[k].length];g.storage.gear.push(addGear(g,p,profile==='rich'||profile==='large'?i%4:profile==='standard'?i%2:0));}
 if(attached){
  const kind=gearDef(d,m.equip.weapon).kind,group=catalog.weaponGroup(kind);
  const preferred=pool.filter(p=>p.category==='weapon').find(p=>catalog.weaponGroup(gearDef(d,{id:p.id,quality:1,equipmentSchema:'fixed-equipment-v1'}).kind)===group);
  if(preferred)g.storage.gear[0]=addGear(g,preferred,1);
 }
 const stones=g.magicStoneV1;
 function stone(itemId,ownerMemberId=null,slotIndex=null){const s={uid:'ms:'+stones.nextUid++,itemId,ownerMemberId,slotIndex};stones.instances.push(s);return s;}
 if(stonesN){
  const group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind);
  const item=catalog.item(attached?'gem_'+group+'_elem_fire_low':'gem_'+group+'_atk_normal_low');
  if(item&&item.unlockStar<=star)stone(item.itemId,m.id,0);
  // Bias half the candidates toward the initially held weapon group; keep alternate-group choices for joint search.
  const eligible=catalog.unlockedItems(star,new Set()), local=shuffle(eligible.filter(i=>i.group==='all'||i.group===group),rng), mixed=shuffle(eligible,rng);
  for(let i=0;i<stonesN;i++){const list=i%2?mixed:local;stone(list[Math.floor(i/2)%list.length].itemId);}
 }
 if(locked){m.equipmentLocks={body:true,weapon:false};m.magicStoneLocks=equippedMagicStones(g,m.id).slice(0,1).map(s=>s.uid);}
 assertMagicStoneState(g);
 return {g,slot,profile,locked,job:id,star,pressure,attached,legalJobAt:legalJobAt(star,id)};
}
function available(m){const ids=[...new Set([...(m.loadout.actions??[]),...(m.loadout.passives??[]),...equippedUltimateIds(m)].filter(Boolean))];return {enabled:ids.filter(id=>!skillWeaponBlock(d,m,d.skills.get(id))),total:ids.length};}
function capture(g,slot){
 const m=g.party[slot],group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind),stones=equippedMagicStones(g,m.id),v=validateMagicStoneLoadout(stones,{star:magicStoneProgressStar(d,g),group});
 return {equip:Object.fromEntries(Object.entries(m.equip).map(([k,e])=>[k,e?{id:e.id,quality:e.quality,uid:e.uid}:null])),stones,stats:computeStats(d,m),weight:equipmentWeight(d,m),stoneCapacity:v,skills:available(m)};
}
const inventoryIds=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid).sort((a,b)=>a-b);
function applyPlan(g,m,plan){
 const pool=[...g.storage.gear,...Object.values(m.equip).filter(Boolean)];
 const used=new Set(Object.values(plan.equip).filter(Boolean).map(x=>x.uid));
 assert(Object.values(plan.equip).filter(Boolean).every(x=>pool.some(p=>p.uid===x.uid)));
 m.equip=structuredClone(plan.equip);g.storage.gear=pool.filter(x=>!used.has(x.uid));
 const stones=plan.stones??[];
 for(const s of g.magicStoneV1.instances)if(s.ownerMemberId===m.id){s.ownerMemberId=null;s.slotIndex=null;}
 for(const [i,s] of stones.entries()){const uid=typeof s==='string'?s:s.uid,owned=g.magicStoneV1.instances.find(x=>x.uid===uid);assert(owned&&owned.ownerMemberId===null);owned.ownerMemberId=m.id;owned.slotIndex=typeof s==='string'?i:s.slotIndex??i;}
}
function exactSmall(g,m,f){
 // Deliberately bounded exact search: sparse pool/empty stone loadout, or fixed equipment
 // and the standard stone pool. Exhaustive across the actual owned candidate instances.
 const original=m.equip,oldStones=equippedMagicStones(g,m.id),stoneLocks=m.magicStoneLocks??[], protectedIds=available(m).enabled;
 const allIds=[...new Set([...(m.loadout.actions??[]),...equippedUltimateIds(m)])];
 const priorityIds=allIds.filter(id=>!protectedIds.includes(id)&&d.skills.get(id)?.job===m.job);
 const evaluator=exactEvaluator(d,g,structuredClone(m),{targetStar:f.star}),beforeScore=evaluator(m,oldStones);
 let best=null,evaluations=0,checks=0;
 function consider(equip,stones){
  const probe={...m,equip};checks++;
  if(!equipmentWeight(d,probe).ok)return;
  const used=Object.values(equip).filter(Boolean).map(e=>e.uid);if(new Set(used).size!==used.length)return;
  if(Object.entries(equip).some(([s,e])=>e&&!canEquip(d,probe,s,e).ok))return;
  if(protectedIds.some(id=>skillWeaponBlock(d,probe,d.skills.get(id))))return;
  const group=equip.weapon?catalog.weaponGroup(gearDef(d,equip.weapon).kind):null;
  try{validateMagicStoneLoadout(stones,{star:f.star,group});}catch{return;}
  if(!stoneLocks.every(uid=>stones.some(s=>s.uid===uid)))return;
  const priority=priorityIds.filter(id=>!skillWeaponBlock(d,probe,d.skills.get(id))).length,score=evaluator(probe,stones);evaluations++;
  const edits=SLOTS.filter(s=>equip[s]?.uid!==original[s]?.uid).length+stones.filter(s=>!oldStones.some(o=>o.uid===s.uid)).length+oldStones.filter(s=>!stones.some(o=>o.uid===s.uid)).length;
  if(!best||priority>best.priority||priority===best.priority&&(score>best.score+1e-8||Math.abs(score-best.score)<=1e-8&&edits<best.edits))best={equip:{...equip},stones:structuredClone(stones),score,priority,edits};
 }
 if(mode==='stones'){
   const pool=[...oldStones,...g.magicStoneV1.instances.filter(s=>s.ownerMemberId===null)];assert(pool.length<=13,'exact stone fixture capped at13');
   for(let bits=0;bits<2**pool.length;bits++){
    const picked=pool.filter((_,i)=>bits&(1<<i));if(picked.length>4)continue;
    const assigned=picked.filter(s=>s.ownerMemberId===m.id).map(s=>({...s})),used=new Set(assigned.map(s=>s.slotIndex));
    for(const s of picked.filter(s=>s.ownerMemberId!==m.id)){let i=[0,1,2,3].find(i=>!used.has(i));used.add(i);assigned.push({...s,ownerMemberId:m.id,slotIndex:i});}
    consider(original,assigned);
   }
 }else{
   assert.equal(f.profile,'sparse','exact gear fixture must use sparse 8 gear pool');
   assert.equal(oldStones.length,0);
   const pool=[...Object.values(original).filter(Boolean),...g.storage.gear];
   const candidates=Object.fromEntries(SLOTS.map(s=>[s,m.equipmentLocks?.[s]?[original[s]??null]:[null,...pool.filter(e=>slotAcceptsGear(s,gearDef(d,e)))]]));
   const combinations=SLOTS.reduce((n,s)=>n*candidates[s].length,1);assert(combinations<=1000000,'exact fixture too large '+combinations);
   const walk=(i,equip,used)=>{
    if(i===SLOTS.length){consider(equip,[]);return;}
    const s=SLOTS[i];for(const e of candidates[s]){if(e&&used.has(e.uid))continue;
      const next={...equip,[s]:e},u=new Set(used);if(e)u.add(e.uid);
      if(!equipmentWeight(d,m,next).ok)continue;
      walk(i+1,next,u);
    }
   };walk(0,Object.fromEntries(SLOTS.map(s=>[s,null])),new Set());
 }
 assert(best,'no exact legal loadout');return {...best,beforeScore,evaluations,checks};
}
function recommend(f,variant){
 const g=structuredClone(f.g),m=g.party[f.slot],before=capture(g,f.slot),t0=performance.now(),cpu0=process.cpuUsage(),frozen=JSON.stringify(g);
 let scores=null;
 if(variant==='old'){if(mode!=='stones')old(d,g,m,{targetStar:f.star});}
 else{
  const p=variant==='exact'?exactSmall(g,m,f):solver(d,g,m,{mode,targetStar:f.star,wide:variant==='wide'});
  assert.equal(JSON.stringify(g),frozen,'solver mutated source fixture');
  scores={before:p.beforeScore,after:p.score,evaluations:p.evaluations};applyPlan(g,m,p);
 }
 const elapsed=performance.now()-t0,cpu=process.cpuUsage(cpu0),elapsedCpu=(cpu.user+cpu.system)/1000;
 const after=capture(g,f.slot);
 assert.deepEqual(inventoryIds(g),inventoryIds(f.g),'inventory loss or duplication');
 assert.deepEqual(g.magicStoneV1.instances.map(x=>x.uid).sort(),f.g.magicStoneV1.instances.map(x=>x.uid).sort());
 assertMagicStoneState(g);
 assert(after.weight.ok);
 for(const [s,e] of Object.entries(m.equip))if(e){assert(isFixedEquipmentGear(e)&&canEquip(d,m,s,e).ok&&m.lv>=equipmentRequiredLevel(gearDef(d,e),d));}
 if(f.locked){assert.equal(after.equip.body?.uid,before.equip.body?.uid); for(const uid of m.magicStoneLocks??[])assert(after.stones.some(s=>s.uid===uid));}
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 return {g,row:{star:f.star,job:f.job,slot:f.slot,profile:f.profile,locked:f.locked,pressure:f.pressure,attached:f.attached,legalJobAt:f.legalJobAt,variant,mode,elapsed,elapsedCpu,scores,before,after,gearN:f.g.storage.gear.length,stoneN:f.g.magicStoneV1.instances.length}};
}
function roleOf(foes){return roles[Math.max(...foes.map(e=>roles.indexOf(currentEncounterRole(d,e))))];}
function scenarios(star){
 const rows=[];
 for(const n of d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.id.localeCompare(b.id))){
  const floors=d.dungeonFloors.filter(x=>x.dungeonId===n.id).sort((a,b)=>a.floor-b.floor);
  for(const floor of floors){
   if(!floor.worldFixedEncounter&&!floor.worldEncounter?.formation)continue;
   const seed=seedFor('recommend',salt,n.id,floor.floor);
   const enemies=makeEncounter(d,n.id,floor.floor,rngFor(seed)),role=roleOf(enemies);
   rows.push({n,floor,seed,enemies,role});
  }
  for(const option of n.bounties??[]){const floor=floorRow(d,n.id,option.floors[0]),seed=seedFor('recommend',salt,n.id,option.id);
   const enemies=makeWorldBountyOffer(d,n.id,floor,option,'all',rngFor(seed)).enemies;rows.push({n,floor,seed,enemies,role:roleOf(enemies)});
  }
 }
 return roles.flatMap(role=>{const list=rows.filter(x=>x.role===role);return list.length?[list[0]]:[];});
}
function battle(team,cell,acc,seed){
 const g=structuredClone(team),enemies=structuredClone(cell.enemies),context={...activeWorldEnemyCombatRules(d),dungeonId:cell.n.id,floor:cell.floor.floor};
 applyEnemyTacticsForRun(context,enemies);applyScopedBossBasicAttacks(context,enemies);
 const b=createBattle(d,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
 let incoming=0,outgoing=0,healingObserved=0,preHp=[],actions={},statusEnters=0;
 const result=runBattle(d,g,b,seed,acc,'standard',{maxQuestions:300,
  onHit:h=>{if(h.target?.side==='ally')incoming+=h.damage??0;else if(h.source?.side==='ally')outgoing+=h.damage??0;},
  beforeResolve:()=>{preHp=g.party.map(m=>m.hp);},
  onAction:e=>{healingObserved+=g.party.reduce((n,m,i)=>n+Math.max(0,m.hp-(preHp[i]??m.hp)),0);if(!e.blocked){const k=e.skillId??e.type;actions[k]=(actions[k]??0)+1;}},
  onStatusEnter:e=>{if(e.side==='enemy')statusEnters++;}
 });
 return {...result,incoming,outgoing,healingObserved,statusEnters,actions};
}
const completed=new Set(process.env.RESUME==='1'&&out&&existsSync(out)?readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(line=>{
 const r=JSON.parse(line);return [r.kind,r.star,r.job,r.profile,r.locked,r.variant,r.role,r.site,r.floor,r.seed,r.accuracy].join('|');
}):[]);
const recordKey=r=>[r.kind,r.star,r.job,r.profile,r.locked,r.variant,r.role,r.site,r.floor,r.seed,r.accuracy].join('|');
function write(row){if(out)appendFileSync(out,JSON.stringify(row)+'\n');else console.log(JSON.stringify(row));}
for(const star of stars){
 const g=base(star),cells=battles?scenarios(star):[];
 for(const job of Object.keys(slotByJob).filter(id=>!jobsFilter||jobsFilter.has(id))){
  if(process.env.LEGAL_ONLY==='1'&&!legalJobAt(star,job))continue;
  for(const profile of profiles)for(const locked of locks){
   const f=fixture(g,star,job,profile,locked);
   for(const variant of variants){
    const rkey=recordKey({kind:'recommendation',star,job,profile,locked,variant});
    if(!battles&&completed.has(rkey))continue;
    const r=recommend(f,variant);if(!completed.has(rkey))write({kind:'recommendation',...r.row});
    if(battles)for(const cell of cells)for(let i=0;i<draws;i++)for(const accuracy of accuracies){
     const seed=seedFor(cell.seed,i);
     if(completed.has(recordKey({kind:'battle',star,job,profile,locked,variant,role:cell.role,site:cell.n.id,floor:cell.floor.floor,seed,accuracy})))continue;
     write({kind:'battle',star,job,profile,locked,pressure,variant,mode,attached,legalJobAt:f.legalJobAt,accuracy,seed,trial:i,role:cell.role,site:cell.n.id,floor:cell.floor.floor,enemies:cell.enemies.map(x=>x.monsterId),...battle(r.g,cell,accuracy,seed)});
    }
   }
  }
 }
 console.error('completed star',star);
}
