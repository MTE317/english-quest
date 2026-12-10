// Design fixture only. Nothing here is loaded by the game.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {loadGameData} from '../../js/gamedata.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {affixSum,aptitudeGrade,baseStat,canEquip,gearDef,makeGear,maxHp,maxMp,computeStats,equipmentPerformance} from '../../js/character.js';
import {equipBlock,equipSkill,jobSkills,learnBlock,learnSkill} from '../../js/growth.js';
import {weaponAllowed} from '../../js/job-combat.js';
import {weaponHands} from '../../js/dual-wield.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {craftAccess} from '../../js/craft-access.js';
import {makeEncounter} from '../../js/encounter.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
const folder=new URL('./',import.meta.url);
const dataRoot=new URL('../../../data/',import.meta.url);
const transport=globalThis.fetch;
globalThis.fetch=async (input)=>{
 const url=new URL(input); assert(url.href.startsWith(dataRoot.href),url.href);
 try {const body=await readFile(url);return new Response(body)}
 catch(error){if(error.code==='ENOENT')return new Response(null,{status:404});throw error}
};
let base;
try {base=await loadGameData()} finally {globalThis.fetch=transport;}
assert(base.balance.loot_refresh.active);
const url=new URL('../../js/battle.js?equipment-affix-design-test',import.meta.url);
function patched(source,needle,replacement){
 assert.equal(source.split(needle).length,2,'Battle source changed: '+needle);
 return source.replace(needle,replacement);
}
const hook=registerHooks({load(u,context,next){
 if(u!==url.href)return next(u,context);
 let code=readFileSync(url,'utf8');
 code=patched(code,'import { computeStats, mndHealingBase','import { baseStat, gearAffixValue, computeStats, mndHealingBase');
 code=patched(code,"          if(id.startsWith('STATUS_ON_HIT:'))offer(id.slice(14),value/100);",
 `          if(id.startsWith('STATUS_ON_HIT:')){
            const raw=gear.affixes?.[id];
            const amount=data.designAccessoryOnHit&&Number.isFinite(raw)
              ? value-gearAffixValue(data,gear,definitionForInstance(data,gear),m,id,raw)+raw : value;
            offer(id.slice(14),amount/100);
          }`);
 code=patched(code,'      // A single roll: higher on-hit rate wins; stable main then sub in ties.',
 `      if(data.designAccessoryOnHit&&(r.landed||secondLanded)){
        for(const gear of [m.equip.accessory1,m.equip.accessory2]) if(gear)
          for(const [id,value] of Object.entries(gear.affixes??{}))
            if(id.startsWith('STATUS_ON_HIT:'))offer(id.slice(14),value/100);
      }
      // A single roll: higher on-hit rate wins; stable main then sub in ties.`);
 code=patched(code,'  const st = computeStats(data, m, battleCombatGeneration(data, b));',
 `  const st = computeStats(data, m, battleCombatGeneration(data, b));
  if(data.designMndProbe && st.mnd!=null){
    const cap=Math.floor(baseStat(data,m,'mnd')*.20);
    const random=Object.values(m.equip).reduce((sum,g)=>sum+(g?.affixes?.MND??0),0);
    st.mnd+=Math.min(random,cap);
  }`);
 code=patched(code,"      if(chosen)inflictByActor(data,game,b,i,e,chosen,cm);",`      if(chosen){
        b.designProcCalls=(b.designProcCalls??0)+1;
        b.designProcRate=chosen[1];
        inflictByActor(data,game,b,i,e,chosen,cm);
      }`);
 // Observability only; action flow, RNG, and battle state transitions are otherwise unchanged.
 code=patched(code,'  if (enemy.hp <= 0 || skip) {',
  `  b.designEnemyTurns=(b.designEnemyTurns??0)+1;
  if(skip) b.designStops=(b.designStops??0)+1;
  if (enemy.hp <= 0 || skip) {`);
 return {format:'module',source:code,shortCircuit:true};
}});
let B;
try {B=await import(url.href)} finally {hook.deregister();}
const {
 actionOptions,collectBattleHits,createBattle,battleStats,makeEnemy,nextTurn,prepareQuizAction,resolvePending,setPending
}=B;
const trialData={...base,designAccessoryOnHit:true,designMndProbe:true};
const seed=i=>(0x152c9ba1+Math.imul(i,0x9e3779b9))>>>0;
const jobs=base.jobs.filter(j=>j.skillsReady);
assert.equal(jobs.length,50);
const stars=[
 ['map1_well',6],['map2_stoneguard_pass',10],['map2_forest_king_gate',14],['map3_ocean_palace',19],
 ['map4_thundercrest',27],['map5_ancient_city_heart',37],['map5_sector_zero',46],
];
const commonParty=['warrior','knight','thief','hunter','black_mage','white_mage'];
const grades=['S','A','B','C','D'];
const support=new Set(['white_mage','apothecary','shrine_maiden','saint','druid','bard','cook','dancer','warrior_monk','astrologer']);
const tanks=new Set(['knight','paladin','gladiator','dragoon','puppeteer','machinist']);
const statusJobs=new Set(['thief','assassin','ninja','witch','beastmaster','druid','necromancer','hexer','jester','gambler','bounty_hunter']);
const casters=new Set(['black_mage','elementalist','witch','sage','summoner','onmyoji','spellblade','hexer','necromancer','astrologer','alchemist']);
const resSlots=['head','body','arm'];
const inventoryByStar=new Map(stars.map((x,i)=>[i+1,dropRefreshPool(base,i+1).flatMap(g=>g.defs)]));
const csv=rows=>{const keys=Object.keys(rows[0]);return keys.join(',')+'\n'+rows.map(row=>keys.map(key=>'"'+String(row[key]??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n'};
function gear(d,g,def,{affixes={},rank=2,enh=3}={}){
 const r=d.balance.loot_refresh.rarityFirst;
 const current=makeGear(g,def.id,{affixes,rarity:['common','uncommon','rare','epic','legendary','artifact','origin'][rank],enh,
  affixGeneration:2,effectSchema:2,armorRulesGeneration:def.armorStatus?1:undefined,
  affixContext:{source:'drop',workshopMultiplier:d.balance.loot_refresh.affixMultiplier,rawIncludes:['star','rarity','workshop']}});
 Object.assign(current,{dropRefresh:true,dropRarityGeneration:1,dropRarityFill:r.gapFill[rank],dropRarityEnhance:r.enhanceGapPerLevel,dropRarityStarOneBase:r.starOneWeaponBase});
 const recipe=craftAccess(d,def)?.recipe;
 const fixed={...d.dropRefreshFixedIdentity?.get(def.id),...recipe?.fixedEffects};
 if(Object.keys(fixed).length)current.craftFixedEffects=fixed;
 if(recipe?.weaponBase!=null)current.craftWeaponBase=recipe.weaponBase;
 if(def.dropBaseMultiplier!=null)current.dropBaseMultiplier=def.dropBaseMultiplier;
 return current;
}
function equip(g,m,slot,star,predicate=()=>true,opts,sort=(a,b)=>a.id.localeCompare(b.id)){
 for(const def of inventoryByStar.get(star).filter(predicate).sort(sort)){
  const x=gear(base,g,def,opts);
  if(canEquip(base,m,slot,x).ok){m.equip[slot]=x;return x;}
 }
 return null;
}
function build(job,star,lv){
 const focus=support.has(job)?5:tanks.has(job)?1:casters.has(job)?4:statusJobs.has(job)?2:0;
 const party=[...commonParty];party[focus]=job;
 const g=createNewGame(base,defaultPartySpecs(base).map((s,i)=>({...s,job:party[i]})));
 for(const [i,m] of g.party.entries()){
  m.lv=lv; m.ap=50+star*40;
  m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
  const def=base.jobsById.get(m.job),opts={rank:2,enh:3};
  const pref=w=>w.kind===def.startWeapon?-2:0;
  const order=(a,b)=>pref(a)-pref(b)||grades.indexOf(aptitudeGrade(base,m.job,a))-grades.indexOf(aptitudeGrade(base,m.job,b))||a.id.localeCompare(b.id);
  assert(equip(g,m,'weapon',star,d=>d.slot==='weapon',opts,order));
  for(const slot of resSlots){
   assert(equip(g,m,slot,star,d=>d.slot===slot&&d.armorWeight===def.startArmorWeight,{rank:1,enh:0})
       ||equip(g,m,slot,star,d=>d.slot===slot,{rank:1,enh:0}));
  }
  if(tanks.has(m.job))equip(g,m,'offhand',star,d=>d.slot==='shield',{rank:1,enh:0});
  equip(g,m,'accessory1',star,d=>d.slot==='accessory'&&d.kind==='ring',{rank:2,enh:0});
  equip(g,m,'accessory2',star,d=>d.slot==='accessory'&&d.kind==='ring',{rank:2,enh:0});
  equip(g,m,'cloak',star,d=>d.slot==='cloak',{rank:1,enh:0});
  const skills=jobSkills(base,m.job).filter(s=>!s.isFinal&&weaponAllowed(base,m,s));
  const priority=s=>s.id.endsWith('A01')?0:m.job==='white_mage'&&s.kind==='heal'?1:
    s.kind==='attack'?2:s.kind==='heal_all'||s.kind==='heal'?3:s.kind==='party_buff'?4:s.kind==='passive'?6:5;
  skills.sort((a,b)=>priority(a)-priority(b)||a.id.localeCompare(b.id));
  for(const pass of [1,2,3])for(const s of skills)if(!learnBlock(base,m,s))learnSkill(base,m,s.id);
  for(const s of skills)if(!equipBlock(base,m,s))equipSkill(base,m,s.id);
  m.hp=maxHp(base,m);m.mp=maxMp(base,m);
 }
 return {g,focus};
}
function equipProfile(setup,profile,star){
 const out=structuredClone(setup),g=out.g,m=g.party[out.focus],w=m.equip.weapon,a=m.equip.accessory1;
 // Hold tier and number of occupied random slots constant. Unmentioned slots blank in
 // both arms to isolate designed affixes; these are not claims about acquisition rates.
 const weak=(slot)=>{slot.affixes={HP:5,MP:2}};
 weak(w);weak(a);
 if(profile==='status'){
  w.affixes={'STATUS_ON_HIT:poison':8,EXTRA_HIT:10};
  a.affixes={'STATUS_ON_HIT:stun':2,'STATUS_RATE:poison':10};
 } else if(profile==='heal'){
  w.affixes={MND:4+star,HEAL_POWER:8};
  a.affixes={MND:4+star,MP_SAVE:6};
 } else if(profile==='tank'){
  w.affixes={COUNTER:10,CRT:7};a.affixes={PHYS_CUT:8,MAGIC_CUT:8};
 } else if(profile==='magic'){
  w.affixes={MAGIC_DMG:12,RES_PIERCE:10};a.affixes={MP_SAVE:6,CRIT_MP:3};
 } else if(profile==='crit'){
  w.affixes={CRT:7,CRIT_DMG:16};a.affixes={EXTRA_HIT:10,COUNTER:10};
 }
 m.hp=maxHp(base,m);m.mp=maxMp(base,m);
 return out;
}
function fixedAttack(d,g,b,action,i=0,correct=true){
 b.turn={side:'ally',i,bleedProcessed:true};b.queue=[];
 setPending(b,action,{wordId:'affix-design'});
 return resolvePending(d,g,b,correct);
}
function fight(d,setup,enemies,seed0,profile){
 const {g,focus}=structuredClone(setup);
 const b=createBattle(d,g,{enemies:structuredClone(enemies),seed:seed0,firstBattle:true,canFlee:false});
 const answer=rngFor(seed0^0xfea7864f);
 let asked=0,out=0,incoming=0,heal=0,mp=0,focusOut=0,focusActs=0,focusNormals=0;
 const observe=f=>{
  for(const hit of collectBattleHits(b,f,{recoveries:true})){
   if(hit.target.side==='enemy'){out+=hit.damage??0;if(hit.source?.side==='ally'&&hit.source.i===focus)focusOut+=hit.damage??0;}
   else {incoming+=hit.damage??0;if(hit.resource==='HP')heal+=hit.recovery??0;}
  }
 };
 let ticks=0;
 while(!b.result&&asked<200&&ticks++<900){
  let turn,ready;
  observe(()=>turn=nextTurn(d,g,b));
  if(!turn)break;
  observe(()=>ready=prepareQuizAction(d,g,b));
  if(!ready)continue;
  const i=b.turn.i,m=g.party[i],options=actionOptions(d,g,b,i);
  let a=options.landing??chooseAction(d,g,b,options);
  const target=b.enemies.findIndex(e=>e.hp>0&&!e.statuses?.petrify);
  if(target<0)break;
  // Hold the normal-attack decision policy constant in both status arms.
  if(i===focus&&profile==='status'&&asked%3===0&&!options.landing)a={type:'attack',target};
  const before=m.mp,correct=answer()<.8;
  const exec=action=>{
   let res;
   setPending(b,action,{wordId:'affix-design'});
   observe(()=>res=resolvePending(d,g,b,correct));
   return res;
  };
  let res=exec(a);
  if(res.blocked&&b.turn){a={type:'attack',target};res=exec(a);}
  if(i===focus){focusActs++;if(a.type==='attack')focusNormals++;}
  mp+=a.type==='skill'?Math.max(0,before-m.mp):0;asked++;
 }
 return {win:+(b.result==='win'),noResult:+(!b.result),rounds:b.round,questions:asked,out,incoming,heal,mp,focusOut,focusActs,focusNormals,
  enemyTurns:b.designEnemyTurns??0,enemyStops:b.designStops??0,ko:g.party.filter(m=>m.hp<=0).length,
  poison:b.enemies.reduce((s,e)=>s+(e.statusHits?.poison??0),0),stun:b.enemies.reduce((s,e)=>s+(e.statusHits?.stun??0),0)};
}
const average=(r,k)=>Math.round(r.reduce((s,x)=>s+x[k],0)/r.length*1000)/1000;
function plan(profile){return profile==='heal'?'MND+HEAL_POWER+MP_SAVE':profile==='tank'?'COUNTER+CRT+PHYS_CUT+MAGIC_CUT':profile==='magic'?'MAGIC_DMG+RES_PIERCE+MP_SAVE+CRIT_MP':profile==='status'?'poison+stun+EXTRA_HIT+STATUS_RATE':'CRT+CRIT_DMG+EXTRA_HIT+COUNTER';}
async function matrix(n,filter,starFilter){
 const rows=[];
 for(const [r,[site,lv]] of stars.entries()){
  const star=r+1;if(!starFilter.includes(star))continue;
  const node=base.worldRoutes.nodes.find(x=>x.id===site);
  const floors=base.dungeonFloors.filter(x=>x.dungeonId===site);
  const heroFloor=floors.find(x=>x.worldFixedEncounter?.boss===node.bossId);
  const normalFloor=floors.find(x=>x.worldEncounter?.formation);
  assert(heroFloor&&normalFloor,site);
  const samples=Object.fromEntries([['normal',normalFloor],['boss',heroFloor]].map(([kind,floor])=>[kind,
   Array.from({length:n},(_,i)=>makeEncounter(base,site,floor.floor,rngFor(seed(i)^0xcbe91111),{boss:kind==='boss',season:'spring',elites:false}))]));
  for(const {id:job} of jobs.filter(j=>!filter||j.id===filter)){
   const profile=support.has(job)?'heal':tanks.has(job)?'tank':statusJobs.has(job)?'status':casters.has(job)?'magic':'crit';
   const fixture=build(job,star,lv),first=equipProfile(fixture,'current',star),next=equipProfile(fixture,profile,star);
   for(const [kind,enemies] of Object.entries(samples))for(const [mode,d,t] of [['control',base,first],['candidate',trialData,next]]){
    const results=enemies.map((s,i)=>fight(d,t,s,seed(i),profile));
    rows.push({star,site,lv,job,party:t.g.party.map(m=>m.job).join('|'),weapon:t.g.party[t.focus].equip.weapon.id,profile,fourCandidateEffects:plan(profile),encounter:kind,mode,n,
     enemyCount:enemies.map(e=>e.length).join('|'),...Object.fromEntries(Object.keys(results[0]).map(k=>[k,average(results,k)]))});
   }
  }
  console.error('matrix ★'+star,rows.length);
 }
 assert(rows.length);
 await writeFile(new URL(arg('matrix-out','combat-matrix.csv'),folder),csv(rows));
}
const cli=process.argv.slice(2);
const arg=(id,def)=>cli.find(x=>x.startsWith('--'+id+'='))?.split('=')[1]??def;
const n=Number(arg('n',2));
const starFilter=arg('stars','1,2,3,4,5,6,7').split(',').map(Number);
assert(Number.isInteger(n)&&n>0);
if(!cli.includes('--micro-only')&&!cli.includes('--lineup-only'))await matrix(n,arg('job',''),starFilter);
function microTemplate(kind,star=1,job='warrior',opts={}){
 const g=createNewGame(base,defaultPartySpecs(base).map((s,i)=>i?s:{...s,job}));
 const m=g.party[0];
 const noFixedProc=x=>!Object.keys({...base.dropRefreshFixedIdentity?.get(x.id),...craftAccess(base,x)?.recipe?.fixedEffects,...x.intrinsicEffects,...x.fixedEffects})
  .some(id=>id.startsWith('STATUS_ON_HIT:'));
 const allow=x=>!opts.clean||noFixedProc(x);
 m.lv=star*10;
 m.learned=[];m.loadout={actions:[],passives:[],ultimate:null};
 m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 assert(equip(g,m,'weapon',star,x=>x.slot==='weapon'&&x.kind===kind&&allow(x)&&
  (opts.hands==null||weaponHands(base,x,m.equipmentRulesGeneration)===opts.hands),{affixes:opts.weapon??{},rank:2,enh:opts.enh??0}),kind);
 for(const [i,key] of ['accessory1','accessory2'].entries())assert(equip(g,m,key,star,
   x=>x.slot==='accessory'&&x.kind==='ring',{affixes:(i?opts.accessory2:opts.accessory)??{},rank:2,enh:0}));
 if(opts.dual) {
  const passive=[...base.skills.values()].find(s=>s.kind==='passive'&&s.effect?.dual_wield_types?.includes(kind));
  assert(passive);
  m.learned.push(passive.id);m.loadout.passives.push(passive.id);
  assert(equip(g,m,'offhand',star,x=>x.slot==='weapon'&&x.kind===kind&&allow(x)&&weaponHands(base,x,m.equipmentRulesGeneration)===1,
   {affixes:opts.offhand??{},rank:2,enh:0}),'dual '+kind);
 }
 if(opts.skill){m.learned.push(opts.skill);m.loadout.actions.push(opts.skill);}
 m.hp=maxHp(base,m);m.mp=maxMp(base,m);
 return g;
}
function probeEnemy(d,boss,stat,marked,guard){
 const enemy=makeEnemy(d,boss?'map1_well_keeper':'slime',{
  dungeonId:boss?'map1_well':'map1_grassland',boss});
 Object.assign(enemy,{hp:99888,maxHp:99888,skillProfile:null,weak:[],strongWeak:[],resist:[],immune:[],
  ...(marked?{statusAffinity:{[stat]:marked}}:{}),spd:2,controlGuardUntil:guard?3:0});
 return enemy;
}
async function micros(n){
 const rows=[];
 const poison='STATUS_ON_HIT:poison',stun='STATUS_ON_HIT:stun';
 const cases=[
  {id:'no_roll',kind:'sword'},
  {id:'weapon_soft_max',kind:'sword',weapon:{[poison]:8}},
  {id:'accessory_soft_max',kind:'sword',accessory:{[poison]:5}},
  {id:'three_same_soft',kind:'sword',weapon:{[poison]:8},accessory:{[poison]:5},accessory2:{[poison]:5}},
  {id:'dual_one_roll',kind:'dagger',dual:true,clean:true,weapon:{[poison]:8},offhand:{[poison]:8},accessory:{[poison]:5}},
  {id:'synthetic_illegal_combo_keep_fixed_visible',kind:'dagger',dual:true,weapon:{[poison]:8},offhand:{[poison]:8},accessory:{[poison]:5}},
  {id:'two_hand_no_multiplier',kind:'greatsword',hands:2,weapon:{[poison]:8}},
  {id:'fist_two_hits',kind:'fist',weapon:{[poison]:8}},
  {id:'whip_primary_only',kind:'whip',weapon:{[poison]:8},accessory:{[poison]:5},count:8},
  {id:'spear_splash',kind:'spear',weapon:{[poison]:8},count:8},
  {id:'chase_extra_hit',kind:'sword',weapon:{[poison]:8,EXTRA_HIT:50},count:4},
  {id:'weapon_skill_only',kind:'sword',weapon:{[poison]:8},accessory:{[poison]:5},skill:'warrior_A01'},
  {id:'retaliation_only',kind:'sword',weapon:{[poison]:8,COUNTER:100},accessory:{[poison]:5},react:true},
  {id:'three_same_hard',kind:'sword',key:'stun',weapon:{[stun]:4},accessory:{[stun]:2},accessory2:{[stun]:2}},
  {id:'hard_boss_actual',kind:'sword',key:'stun',weapon:{[stun]:4},accessory:{[stun]:2},boss:true},
  {id:'hard_boss_guard',kind:'sword',key:'stun',weapon:{[stun]:4},accessory:{[stun]:2},boss:true,guard:true},
  {id:'hard_boss_immune',kind:'sword',key:'stun',weapon:{[stun]:4},accessory:{[stun]:2},boss:true,marked:'×'},
  {id:'soft_boss_actual',kind:'sword',weapon:{[poison]:8},accessory:{[poison]:5},boss:true},
  {id:'soft_with_rate',kind:'sword',weapon:{[poison]:8,'STATUS_RATE:poison':25},accessory:{[poison]:5}},
  {id:'wrong_still_scaled',kind:'sword',weapon:{[poison]:8},accessory:{[poison]:5},wrong:true},
 ];
 for(const c of cases){
  const start=microTemplate(c.kind,1,'warrior',c);
  const key=c.key??'poison',target0=probeEnemy(base,c.boss,key,c.marked,c.guard);
  for(const [mode,d] of [['current_engine_held_affixes',base],['candidate',trialData]]){
   let hits=0,side=0,calls=0,maxCalls=0,rawMax=0,reactionDamage=0,blocked=0;
   for(let s=0;s<n;s++){
    const g=structuredClone(start),enemy=structuredClone(target0);
    const enemies=Array.from({length:c.count??1},()=>structuredClone(enemy));
    const b=createBattle(d,g,{enemies,seed:seed(s),firstBattle:true,canFlee:false});
    b.round=1;
    if(c.react){
     for(const ally of g.party.slice(1))ally.hp=0;
     b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
     nextTurn(d,g,b);
     reactionDamage+=enemy.hp-b.enemies[0].hp;
    }else blocked+=+(!!fixedAttack(d,g,b,c.skill?{type:'skill',skillId:c.skill,target:0}:{type:'attack',target:0},0,!c.wrong).blocked);
    hits+=b.enemies[0].statusHits?.[key]??0;
    side+=b.enemies.slice(1).reduce((a,e)=>a+Object.values(e.statusHits??{}).reduce((x,y)=>x+y,0),0);
    calls+=b.designProcCalls??0;maxCalls=Math.max(maxCalls,b.designProcCalls??0);
    rawMax=Math.max(rawMax,b.designProcRate??0);
   }
   assert(blocked===0,c.id+' blocked');
   if(mode==='candidate')assert(side===0&&maxCalls<=1,c.id+' allowed repeat proc');
   if(mode==='candidate'&&['three_same_soft','dual_one_roll','two_hand_no_multiplier','fist_two_hits','whip_primary_only'].includes(c.id))
      assert.equal(Math.round(rawMax*100),8,c.id+' rate inflation');
   if(c.react||c.skill)assert.equal(calls,0,c.id);
   if(c.react)assert(reactionDamage>0,'reaction did not execute');
   rows.push({case:c.id,mode,weapon:c.kind,weaponId:start.party[0].equip.weapon.id,job:'warrior',targets:c.count??1,status:key,
     boss:+(!!c.boss),affinity:target0.statusAffinity?.[key]??'default',n,procCalls:calls,maxCallsPerCommand:maxCalls,
     selectedBasePct:Math.round(rawMax*10000)/100,mainApplications:hits,sideApplications:side,mainPct:Math.round(hits/n*10000)/100,reactionDamage});
  }
 }
 await writeFile(new URL('combat-status.csv',folder),csv(rows));
 const heals=[];
 for(const star of starFilter)for(const job of ['white_mage','black_mage','apothecary','druid']){
  const natural=job==='white_mage'?'staff':job==='black_mage'?'tome':base.jobsById.get(job).startWeapon;
  const id='white_mage_A01',lv=star*10;
  for(const [mode,add,power] of [['none',0,0],['mnd_mid',star+3,0],['mnd_high',2*star+6,0],
    ['heal_power',0,10],['both',star+3,10],['extreme_mnd',1000,0]]){
   const g=microTemplate(natural,star,job,{skill:id,enh:3,weapon:{MND:add,HEAL_POWER:power}});
   const m=g.party[0],target=g.party[1];m.lv=lv;m.mp=maxMp(trialData,m);target.lv=99;target.hp=1;
   if(job!=='white_mage'){m.visitedJobs??=[];m.visitedJobs.push('white_mage');}
   const b=createBattle(trialData,g,{enemies:[probeEnemy(trialData,false,'poison')],seed:73,firstBattle:true,canFlee:false});
   b.round=2;
   const before=m.mp,stats=battleStats(trialData,g,b,0);
   const res=fixedAttack(trialData,g,b,{type:'skill',skillId:id,target:1});
   assert.equal(res.blocked,undefined,job);
   heals.push({star,job,lv,mode,weapon:m.equip.weapon.id,appliedMnd:stats.mnd,baseJobMnd:baseStat(base,m,'mnd'),
     mndTestInput:add,healPowerPct:power,recovered:target.hp-1,mpSpent:before-m.mp});
  }
 }
 await writeFile(new URL('combat-healing.csv',folder),csv(heals));
 console.error('micro tests',rows.length,heals.length);
}
if(!cli.includes('--matrix-only')&&!cli.includes('--lineup-only'))await micros(Number(arg('micro',384)));
async function integrated(n){
 const payloads=[
  {star:6,id:'craft_staff_s6',key:'MP_SAVE',value:7,scale:.96,job:'white_mage',slot:'weapon'},
  {star:7,id:'craft_light_body_s7',key:'HEAL_POWER',value:8,scale:.96,job:'white_mage',slot:'body'},
  {star:7,id:'whip_t13',key:'NORMAL_DMG',value:8,scale:.95,job:'beastmaster',slot:'weapon'},
 ];
 const rows=[];
 for(const p of payloads){
  const [site,lv]=stars[p.star-1], node=base.worldRoutes.nodes.find(n=>n.id===site);
  const facts=base.dungeonFloors.filter(x=>x.dungeonId===site);
  const first=facts.find(x=>x.worldEncounter?.formation),last=facts.find(x=>x.worldFixedEncounter?.boss===node.bossId);
  const setup=build(p.job,p.star,lv),m=setup.g.party[setup.focus];
  const def=inventoryByStar.get(p.star).find(x=>x.id===p.id)??base.equipment.get(p.id);
  assert(def, p.id);
  const item=gear(base,setup.g,def,{rank:2,enh:3,affixes:p.job==='white_mage'?{HEAL_POWER:7,MP:4}:{CRT:7,EXTRA_HIT:10}});
  assert(canEquip(base,m,p.slot,item).ok,p.id);
  m.equip[p.slot]=item;
  if(p.job==='beastmaster')m.loadout.actions=[]; // command holds normal always on the isolated whip character
  for(const kind of ['normal','boss']){
   const floor=kind==='boss'?last:first;
   const enc=Array.from({length:n},(_,i)=>makeEncounter(base,site,floor.floor,rngFor(seed(i)^0x78acbbf9),{boss:kind==='boss',season:'spring',elites:false}));
   for(const mode of ['live_item','candidate_fixed','integrated']){
    const design=mode==='integrated'?trialData:base;
    const slate=structuredClone(setup),g=slate.g,actor=g.party[slate.focus],variant=actor.equip[p.slot];
    if(mode!=='live_item'){
     variant.craftFixedEffects={...variant.craftFixedEffects,[p.key]:p.value};
     variant.dropBaseMultiplier=p.scale;
    }
    if(mode==='integrated'){
      actor.equip.weapon.affixes=p.job==='white_mage'?{MND:10,HEAL_POWER:7}:{'STATUS_ON_HIT:poison':8,EXTRA_HIT:10};
      actor.equip.accessory1.affixes=p.job==='white_mage'?{MND:10,HEAL_POWER:9}:{'STATUS_ON_HIT:stun':2,EXTRA_HIT:10};
    }
    actor.hp=maxHp(design,actor);actor.mp=maxMp(design,actor);
    const stats=computeStats(design,actor);
    const prof=kind==='normal'&&p.job==='beastmaster'?'status':'neutral';
    const samples=enc.map((e,i)=>fight(design,slate,e,seed(i),prof));
    const perf=equipmentPerformance(design,actor,variant);
    const total=affixSum(actor,p.key,design);
    if(mode!=='live_item'){
      assert.equal(gearDef(design,variant).intrinsicEffects?.[p.key],p.value,p.id);
      assert(total>=p.value,p.id+' missing runtime effect');
    }
    rows.push({star:p.star,site,job:p.job,id:p.id,name:def.name,mode,encounter:kind,n,weaponStat:stats.attack,
      mndBeforeRandom:stats.mnd,runtimeEffect:p.key,runtimeTotal:total,derivedFixed:JSON.stringify(gearDef(design,variant).intrinsicEffects??{}),
      base:JSON.stringify(perf.base),mpMax:stats.mp,...Object.fromEntries(Object.keys(samples[0]).map(k=>[k,average(samples,k)]))});
   }
  }
 }
 await writeFile(new URL('combat-lineup.csv',folder),csv(rows));
 const rarityRows=[];
 for(let star=1;star<7;star++)for(const [job,weapon] of [['warrior','sword'],['white_mage','staff'],['black_mage','tome']]){
  for(const [mode,s0,r,enh] of [['lowerEpic',star,3,3],['lowerLegendary',star,4,3],['upperCommon',star+1,0,0]]){
   const g=microTemplate(weapon,s0,job),m=g.party[0];m.lv=(star+1)*10;
   const existing=gearDef(base,m.equip.weapon);
   const basis=r===0?{}:job==='white_mage'?{HEAL_POWER:10,MP_SAVE:6,MP:4}:job==='black_mage'?{MAGIC_DMG:10,MP_SAVE:6,MAG:4}:{CRT:7,CRIT_DMG:16,STR:4};
   const affixes=r===4?{...basis,HP:20}:basis;
   m.equip.weapon=gear(base,g,existing,{rank:r,enh,affixes});
   const id=job==='white_mage'?'white_mage_A01':job==='black_mage'?'black_mage_A01':'warrior_A01';
   m.learned=[id];m.loadout.actions=[id];
   m.hp=maxHp(base,m);m.mp=maxMp(base,m);
   const target=job==='white_mage'?g.party[1]:null;
   if(target){target.lv=99;target.hp=1;}
   const samples=[];
   for(let i=0;i<32;i++){
    const cloned=structuredClone(g),before=cloned.party[0].mp;
    const b=createBattle(base,cloned,{enemies:[probeEnemy(base,false,'poison')],seed:seed(i),firstBattle:true,canFlee:false});
    const hp=b.enemies[0].hp;b.round=2;
    assert.equal(fixedAttack(base,cloned,b,{type:'skill',skillId:id,target:target?1:0}).blocked,undefined);
    samples.push({damage:target?0:hp-b.enemies[0].hp,heal:target?cloned.party[1].hp-1:0,mp:before-cloned.party[0].mp});
   }
   rarityRows.push({lowerStar:star,star:s0,mode,job,id:existing.id,lv:m.lv,slots:Object.keys(affixes).length,n:32,
      damage:average(samples,'damage'),heal:average(samples,'heal'),mp:average(samples,'mp')});
  }
 }
 await writeFile(new URL('combat-rarity.csv',folder),csv(rarityRows));
 console.error('lineup',rows.length,rarityRows.length);
}
if(cli.includes('--lineup-only'))await integrated(Number(arg('n',12)));
