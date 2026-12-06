import assert from 'node:assert/strict';
import {data,nodes,csv,put,rngFor,json,stats,mean} from './common.mjs';
import {P,pool,draw,value,count} from './model.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {makeGear,maxHp,maxMp,baseStat,computeStats,canEquip} from '../../../game/js/character.js';
import {learnSkill,equipSkill,learnBlock,equipBlock} from '../../../game/js/growth.js';
import {makeEnemy,enemyStatusChance,createBattle,setPending,resolvePending} from '../../../game/js/battle.js';
import {makeEncounter} from '../../../game/js/encounter.js';
import {fight} from '../../../sim/balance.mjs';
import {rollSet} from '../../../game/js/enchantment-roll.js';
const builds=[
 ['small_shield','knight','sword','small_shield',['DEF','RES']],['shield','knight','sword','shield',['DEF','RES']],['great_shield','knight','sword','great_shield',['DEF','RES']],
 ['dual','gladiator','sword','sword',['STR','CRIT_DMG']],['twohand_physical','warrior','greatsword',null,['STR','DEF_PIERCE']],['twohand_magic','black_mage','tome',null,['MAG','MP_SAVE']],
 ['support','white_mage','staff',null,['HEAL_POWER','PARTY_BUFF_POWER']],['status','thief','dagger',null,['STATUS_RATE:poison','DOT_POWER:poison']],['critical','samurai','katana',null,['CRT','CRIT_DMG']],['element','black_mage','tome',null,['ELEM_DMG:fire','MAG']],['type','hunter','bow',null,['TYPE_BONUS:beast','DEX']],['evade_counter','thief','dagger',null,['EVA','EVA_COUNTER']],['durable','knight','sword','great_shield',['PHYS_CUT','ELEM_RES:fire']]
];
const compatible=new Set(['HP','MP','STR','MAG','DEF','RES','SPD','LUK','CRT','CRIT_DMG','EVA','DEF_PIERCE','WEAK_DMG','FIRST_HIT','NORMAL_SKILL','ELEMENT','ELEM_DMG','ELEM_RES','TYPE_BONUS','VS_STATUS','STATUS_RATE','DOT_POWER','STATUS_RES','PHYS_CUT','MAGIC_CUT','EXTRA_HIT','COUNTER','EVA_COUNTER','HEAL_POWER','PARTY_BUFF_POWER','MP_SAVE','LIFESTEAL','MP_ON_HIT','CRIT_MP','ATTACK_HEAL','OVERHEAL_SHIELD','FIRST_SPD']);
function gear(g,def,variant,rng,preferred,star){const e=makeGear(g,def.id,{rarity:'rare',enh:5});if(variant==='current'){e.affixes=rollSet(data,def,'rare',rng,{preferred,mul:1.8,weightedOnly:true}).affixes;}else {const slot=['head','body','arm'].includes(def.slot)?'armor':def.slot;const rolled=draw(pool(slot,def.kind??'sword',preferred,4),3,rng);for(const r of rolled)if(compatible.has(r.f.id))e.affixes[r.id]=value(r.f,r.q,{star,rarity:'rare',workshop:11,enh:0});}return e;}
function fixture(build,star,lv,variant,seed){const [id,job,kind,shield,preferred]=build,g=createNewGame(data,defaultPartySpecs(data)),rng=rngFor(seed);g.party[0].job=job;
 for(const [i,m]of g.party.entries()){m.lv=lv;m.ap=100000;m.common=[];m.mastery={};m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:null};const wk=i===0?kind:data.jobsById.get(m.job).startWeapon;
  for(const slot of Object.keys(m.equip))m.equip[slot]=null;
  for(const slot of ['weapon','head','body','arm','cloak','accessory1','accessory2']){const baseSlot=slot.startsWith('accessory')?'accessory':slot;const def=[...data.equipment.values()].find(e=>e.slot===baseSlot&&e.star===star&&!e.unique&&!e.recipeId&&(baseSlot==='weapon'?e.kind===wk:['head','body','arm'].includes(baseSlot)?e.armorWeight===data.jobsById.get(m.job).startArmorWeight:true));assert(def,slot);m.equip[slot]=gear(g,def,variant,rng,i===0?preferred:[],star);}
  const skills=[...data.skills.values()].filter(s=>s.job===m.job&&!s.isFinal);for(const s of skills){if(!learnBlock(data,m,s))learnSkill(data,m,s.id);if(!equipBlock(data,m,s))equipSkill(data,m,s.id);}
  if(i===0&&shield){const def=data.equipment.get(shield+'_t'+star);assert(def,shield);if(shield==='sword'){const passive=[...data.skills.values()].find(s=>s.job==='gladiator'&&s.name.includes('二刀流'));assert(passive);m.learned.push(passive.id);m.skillLevels[passive.id]=1;m.loadout.passives=[passive.id];}m.equip.offhand=gear(g,def,variant,rng,preferred,star);assert(canEquip(data,m,'offhand',m.equip.offhand).ok,id);}
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }return g;}
const runtime=[];
for(const build of builds)for(const [star,lv,key]of [[1,8,'03'],[4,28,'24'],[7,55,'45']])for(const variant of ['current','proposed_compatible_only'])for(const seed of [11,29,47,71]){
 const g=fixture(build,star,lv,variant,seed),node=nodes.find(n=>n.key===key),row=data.dungeonFloors.find(r=>r.dungeonId===node.id),enemies=makeEncounter(data,node.id,row.floor,rngFor(seed),{season:'spring',elites:false,rowOverride:row});
 const hp=g.party.reduce((s,m)=>s+maxHp(data,m),0),mp=g.party.reduce((s,m)=>s+maxMp(data,m),0),result=fight(data,g,enemies,seed,.8,true);
 assert(result.questions<400);runtime.push({build:build[0],star,lv,dungeon:key,variant,seed,win:result.win,rounds:result.rounds,questions:result.questions,hpRemaining:g.party.reduce((s,m)=>s+m.hp,0)/hp,mpRemaining:g.party.reduce((s,m)=>s+m.mp,0)/mp,engine:'unmodified current engine; DEX/new effects/new stacking/twohand NOT modeled'});
}
const stressBattles=[];
for(const build of builds)for(const pressure of [.15,.3])for(const variant of ['current','proposed_compatible_only'])for(const seed of [11,29,47,71]){
 const g=fixture(build,4,28,variant,seed),st=g.party.map(m=>computeStats(data,m));
 const averageHP=mean(st.map(s=>s.hp)),averageDEF=mean(st.map(s=>s.def));
 const enemies=Array.from({length:6},(_,i)=>Object.assign(makeEnemy(data,'goblin'),{hp:Math.round(averageHP*.8),maxHp:Math.round(averageHP*.8),str:averageHP*pressure*(1+averageDEF/100),mag:averageHP*pressure*(1+averageDEF/100),def:mean(st.map(s=>s.def))*.6,res:mean(st.map(s=>s.res))*.6,spd:mean(st.map(s=>s.spd))*(.8+i*.06),boss:i===0,types:['beast'],weak:['fire'],strongWeak:[],resist:[],immune:[],attackElement:i%2?'fire':'blunt',magicRate:i%2?1:0,skillProfile:null,tactics:null,statusAffinity:{}}));
 const result=fight(data,g,enemies,seed,.8,true);
 stressBattles.push({build:build[0],variant,pressure,seed,win:result.win,questions:result.questions,rounds:result.rounds,remainingHP:mean(g.party.map(m=>m.hp/maxHp(data,m))),remainingMP:mean(g.party.map(m=>m.mp/maxMp(data,m))),engine:'current engine, synthetic equal-pressure six-enemy encounter, no DEX/new effect handlers'});
}
csv('combat-pressure.csv',stressBattles);
csv('combat-runtime.csv',runtime);const summaries=[];for(const build of builds)for(const variant of ['current','proposed_compatible_only']){const r=runtime.filter(r=>r.build===build[0]&&r.variant===variant);summaries.push({build:build[0],variant,n:r.length,wins:r.filter(r=>r.win).length,questions:mean(r.map(r=>r.questions)),hp:mean(r.map(r=>r.hpRemaining)),mp:mean(r.map(r=>r.mpRemaining))});}csv('combat-runtime-summary.csv',summaries);
// All 50 job grades from the merged DEX refinement. Formula analysis, not engine combat.
const dex=json('docs/design/dex-job-rebalance/proposal.json'),weapons=json('docs/design/equipment-balance-20261206/proposal.json'),d=structuredClone(data);for(const job of dex.jobs)d.jobsById.get(job.id).grades=job.grades;
const analytic=[];
for(const job of dex.jobs)for(const [star,lv]of [[1,5],[2,15],[3,25],[4,35],[5,45],[6,50],[7,55],[8,65],[9,75],[10,85],[11,95],[12,99]])for(const ri of [0,2,6]){
 const m={job:job.id,lv},st=Object.fromEntries(['str','dex','mag','hp','mp','def','res','spd'].map(s=>[s,baseStat(d,m,s)]));
 for(const weapon of weapons.weapons.filter(w=>['S','A'].includes(data.jobWeaponApt.get(job.id)?.[w.id])))for(const hands of weapon.hands){const rarity=data.rarityTable[ri].id,power=data.equipmentTiers.get(star).weaponBase*weapon.power*(hands===2?1.6:1)*data.rarityTable[ri].baseMul*1.5,raw=Object.entries(weapon.dependency).reduce((s,[k,v])=>s+st[k]*v,0)+power;
  for(const enchant of [false,true]){const delta=Object.entries(weapon.dependency).reduce((s,[k,v])=>s+(enchant?value(P.families.find(f=>f.id===k.toUpperCase()),.5,{star,rarity,workshop:11,enh:5,hands})*v:0),0);analytic.push({job:job.id,star,lv,rarity,weapon:weapon.id,hands,enchant,attackBase:raw+delta,relative:(raw+delta)/raw,dex:st.dex,model:'grade+weapon dependence; one corresponding stat affix per hand item; no aptitude/skill/turn model'});}
 }}csv('combat-all-jobs-analytic.csv',analytic);
// Combined upper bounds, with guaranteed caps implemented in this MODEL only.
const stress=[];for(const pieces of [7,8])for(const q of [0,.5,1])for(const star of [1,4,7,12])for(const mult of P.twoHandSensitivity){const e=id=>value(P.families.find(f=>f.id===id),q,{star,rarity:'origin',workshop:11,enh:10});const total=id=>e(id)*(pieces===7?6+mult:8);const cut=Math.min(.7,.25+total('PHYS_CUT')/100),res=Math.min(.8,.2+total('ELEM_RES')/100),eva=Math.min(.6,.1+total('EVA')/100),share=Math.max(.08,(1-cut)*(1-res)),crit=Math.min(.85,.1+total('CRT')/100),critMult=Math.min(3,1.5+total('CRIT_DMG')/100),mpbonus=Math.min(.05,(total('MP_ON_HIT')+total('CRIT_MP'))/100);
 assert(share>=.08);assert(mpbonus<=.05);stress.push({pieces,q,star,mult,cut,res,eva,expectedDirectShare:(1-eva)*share,landedDirectShare:share,crit,critMult,mpBonusShare:mpbonus,hpLifestealActionCap:.1,attackHealActionCap:.08,attackAmplification:Math.min(1.5,total('TYPE_BONUS')/100+total('ELEM_DMG')/100),cutCapReached:cut===.7});}csv('combat-extremes.csv',stress);
const status=[];for(const boss of [false,true])for(const id of ['poison','toxic','burn','bleed','sleep','freeze','stun','petrify','doom'])for(const base of [.1,.25,.5,.8])for(const bonus of [0,.25,.5,1])for(const prior of [0,1,2,3]){
 const control=['sleep','freeze','stun','petrify'].includes(id),enemy={boss,statusAffinity:{},statusHits:{[id]:prior},controlGuardUntil:0};const mult=enemyStatusChance(data,enemy,1,id,base*(1+bonus),control),add=enemyStatusChance(data,enemy,1,id,base+bonus,control),guard=enemyStatusChance(data,{...enemy,controlGuardUntil:2},2,id,base*(1+bonus),control);if(boss&&control)assert.equal(guard,0);status.push({boss,id,base,bonus,prior,multiplicative:mult,additive:add,guarded:guard,threeIndependentAttempts:1-(1-mult)**3,notes:'three probability probes, not consecutive-control simulation'});
}csv('status-comparison.csv',status);
const loops=[];for(const targetCount of [1,3,8])for(const hits of [1,2,6])for(const spent of [0,1,5,20]){const maxMP=100,bonus=Math.min(spent||maxMP*.05,maxMP*.05),spentRecovery=Math.min(spent,bonus);loops.push({targetCount,hits,spent,bonusMP:bonus,netSkillMP:spent?spentRecovery-spent:null,normalBaseMP:spent?null:5,lifestealMaxHP:.1,attackHealMaxHP:.08,procBudget:1,counterPerRound:1,model:'per-action budget invariant; no proc recursion'});assert(spentRecovery<=spent);}csv('resource-loop-bounds.csv',loops);
put('combat-counts.json',{runtimeBattles:runtime.length,pressureBattles:stressBattles.length,analyticConditions:analytic.length,extremeCases:stress.length,statusCases:status.length,resourceCases:loops.length,allJobs:dex.jobs.length,builds:builds.length,currentEngine:true,proposalEngine:false});console.log('combat complete',runtime.length);
