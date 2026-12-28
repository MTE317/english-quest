// Representative matched native action comparisons. Both quality and common
// affix values are held equal; only actual item identity differs. Curated
// contexts for individual effects, not campaign or natural win-rate evidence.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshPool,dropRefreshNamed,dropRefreshPreview} from '../../js/drop-refresh.js';
import {gearDef,maxHp,maxMp,computeStats,canEquip,makeGear} from '../../js/character.js';
import {affixV4Candidates,sampleAffixV4} from '../../js/affix-design-v4.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending} from '../../js/battle.js';
import {learnSkill,equipSkill} from '../../js/growth.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {supplyJobMaterials} from '../job-material-fixture.mjs';
import {changeJob} from '../../js/growth.js';
const d=await loadLiveData();
const rows=readFileSync(new URL('./catalog.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse);
const gen={introEquipmentTrial:true,cloakAccessoryTrial:true,affixDesignVersion:4,namedGeneration:3,lineupGeneration:d.dropRefreshRoleIdentityVersion};
const cases=[
 {named:'u_well_maul',ordinary:'hammer_2h_s1',job:'warrior',mode:'outgoing',match:'amorphous',other:'beast'},
 {named:'u_almiraj_pin',ordinary:'cr1_charm',job:'knight',mode:'incoming',match:'pierce',other:'slash'},
 {named:'u_bounty_naglas_new',ordinary:'tome_t8',job:'elementalist',mode:'magic',match:'water',other:'wind'},
 {named:'map8_named_cavalry_spear',ordinary:'spear_t16',job:'warrior',mode:'outgoing',match:'undead',other:'beast'},
 {named:'map6_named_guld_armor',ordinary:'heavy_body_t16',job:'knight',mode:'incoming',match:'slash',other:'fire'},
 {named:'map17_named_ilmera_great_shield',ordinary:'great_shield_t12',job:'knight',mode:'incoming',match:'earth',other:'slash'},
];
function templates(c){
 const row=rows.find(r=>r.kind==='named'&&r.id===c.named),{source,star}=row;
 const nd=dropRefreshNamed(d,source.monsterId,star).find(x=>x.def.id===c.named)?.def??d.extraNamedDrops.get(source.monsterId+':'+star)?.def;
 const od=dropRefreshPool(d,star).flatMap(r=>r.defs).find(x=>x.id===c.ordinary);assert(nd&&od);
 const a=dropRefreshPreview(d,nd,gen),b=dropRefreshPreview(d,od,gen);
 const ad=gearDef(d,a),bd=gearDef(d,b);
 const ak=affixV4Candidates(ad),bk=new Set(affixV4Candidates(bd).map(x=>x.id));
 const keys=ak.filter(x=>bk.has(x.id)&&['HP','MP','STR','DEX','MAG','DEF','RES','MND','SPD','LUK'].includes(x.family)).slice(0,2).map(x=>x.id);
 assert.equal(keys.length,2);
 const affixes=Object.fromEntries(keys.map(k=>[k,sampleAffixV4(ad,k,'rare',()=>.5)]));
 for(const k of keys)assert.equal(affixes[k],sampleAffixV4(bd,k,'rare',()=>.5));
 for(const gear of [a,b])Object.assign(gear,{rarity:'rare',dropRarityFill:d.balance.loot_refresh.rarityFirst.gapFill[2],affixContext:{source:'drop',designVersion:4},affixGeneration:2,affixes:{...affixes},affixOrigins:Object.fromEntries(keys.map(k=>[k,'common']))});
 return {a,b,star,affixes,slot:row.slot==='shield'?'offhand':row.slot==='accessory'?'accessory1':row.slot};
}
function fixture(c,t,gear,enh,seed,condition){
 const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
 for(const tier of JOB_ARENA_TIERS){if(g.unlockedJobs.includes(c.job))break;grantArenaJobs(d,g,tier.id);}
 m.equip={};g.gold=50000;supplyJobMaterials(d,g,0,c.job);if(m.job!==c.job)changeJob(d,g,0,c.job);
 m.lv=Math.min(120,Math.max(10,t.star*10));m.ap=3000;m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
 // Only the chosen slot differs. Keep empty non-test slots to isolate
 // effects, and a real one-handed same-star weapon for shield comparisons.
 if(t.slot==='offhand'){
  const def=dropRefreshPool(d,t.star).find(x=>x.category==='weapon'&&x.kind==='sword').defs[0];
  m.equip.weapon={...dropRefreshPreview(d,def,gen),uid:g.nextUid++};
 }
 const item={...structuredClone(gear),enh,uid:g.nextUid++};
 assert.ok(canEquip(d,m,t.slot,item).ok,JSON.stringify({item:gear.id,slot:t.slot,job:c.job,result:canEquip(d,m,t.slot,item)}));
 m.equip[t.slot]=item;m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 const e=Object.assign(makeEnemy(d,'slime',{lv:m.lv,dungeonId:'map1_grassland'}),{lv:m.lv,star:t.star,hp:999999,maxHp:999999,def:100,res:100,evasion:0,
  weak:[],resist:[],strongWeak:[],immune:[],types:[c.mode==='outgoing'?condition:'beast'],statuses:{},str:70*t.star,mag:70*t.star});
 // Use the requested ★ to compare both parties equally, no low-star exploit.
 const b=createBattle(d,g,{enemies:[e],seed});b.round=1;
 return {g,m,e,b};
}
function hit(c,t,gear,enh,seed,condition){
 const {g,m,e,b}=fixture(c,t,gear,enh,seed,condition);
 if(c.mode==='incoming'){
  for(const ally of g.party.slice(1))ally.hp=0;
  const magic=!['slash','pierce','blunt'].includes(condition);
  Object.assign(e,{actionCount:1,sureHit:true,skillProfile:{version:2,skills:[{id:'auditHit',name:'fixture',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:condition,magic}]}});
  const hp=m.hp;b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];nextTurn(d,g,b);return {damage:hp-m.hp,maxHp:hp,remaining:m.hp};
 }
 let action={type:'attack',target:0};
 if(c.mode==='magic'){
  const skill=[...d.skills.values()].find(s=>s.job===c.job&&s.kind==='attack'&&!s.isFinal&&(s.effect.element===condition||s.elements?.length===1&&s.elements[0]===condition)&&s.effect.base==='mag');
  assert.ok(skill,'magic skill '+condition);learnSkill(d,m,skill.id);equipSkill(d,m,skill.id);action={type:'skill',skillId:skill.id,target:0};
 }
 b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];const hp=e.hp;
 setPending(b,action,{wordId:'fixture'});assert.equal(resolvePending(d,g,b,true).blocked,undefined);
 return {damage:hp-e.hp,mp:m.mp};
}
for(const c of cases){
 try{
 const t=templates(c);
 for(const enh of [0,5]){
  const results=[];
  for(const [label,condition] of [['match',c.match],['control',c.other]])for(const seed of [3,17,42,99]){
   results.push({condition,label,seed,named:hit(c,t,t.a,enh,seed,condition),ordinary:hit(c,t,t.b,enh,seed,condition)});
  }
  console.log(JSON.stringify({kind:'native-pairs',...c,star:t.star,enh,rarity:'rare',affixes:t.affixes,results}));
 }
 }catch(e){console.log(JSON.stringify({kind:'fixture-error',...c,error:e.message}));process.exitCode=1;}
}
