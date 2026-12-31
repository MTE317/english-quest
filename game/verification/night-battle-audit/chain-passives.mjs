// Dedicated public resolver sequences for passives that require multiple
// actions / inherited skills. Synthetic state and AP are not natural progression.
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {supplyJobMaterials} from '../job-material-fixture.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,canEquip} from '../../js/character.js';
import {changeJob,learnAndEquipSkill,equipSkill,upgradeSkill,learnedSkillLevel,skillMaxLevel,upgradeSkillBlock} from '../../js/growth.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,nextTurn,prepareQuizAction,setPending,resolvePending,battleSkillMp} from '../../js/battle.js';
const d=await loadPublicGameData();
const id=(job,key)=>'V2-'+job+'-'+key;
function change(g,i,job,weapon){
 const m=g.party[i];for(const k of Object.keys(m.equip))m.equip[k]=null;
 g.unlockedJobs.push(job);m.lv=35;m.ap=100000;supplyJobMaterials(d,g,i,job);
 if(m.job!==job)changeJob(d,g,i,job);assert.equal(m.job,job);
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 const model=d.fixedEquipmentCatalog.atStar(3).find(x=>x.category==='weapon'&&x.subtype===weapon);
 const w=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,model.id,0);
 assert(canEquip(d,m,'weapon',w).ok);m.equip.weapon=w;
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);return m;
}
function teaching(m,...skills){
 for(const key of skills){learnAndEquipSkill(d,m,key);assert([...m.loadout.actions,...m.loadout.passives].includes(key),key);}
}
function fixture(job,weapon,keys,rank,seed,on,{inherited}={}){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
 let m;
 if(inherited){m=change(g,0,'warrior','sword');teaching(m,inherited);}
 m=change(g,0,job,weapon);
 const p=id(job,keys[0]);teaching(m,...keys.map(k=>id(job,k)));
 if(inherited){m.loadout.actions=[];equipSkill(d,m,inherited);assert(m.loadout.actions.includes(inherited));}
 while(learnedSkillLevel(m,d.skills.get(p))<rank){assert(!upgradeSkillBlock(d,m,d.skills.get(p)));upgradeSkill(d,m,p);}
 if(!on)m.loadout.passives=m.loadout.passives.filter(x=>x!==p);
 const attacker=change(g,1,'warrior','sword');teaching(attacker,id('warrior','A01'));
 const healer=change(g,2,'white_mage','staff');teaching(healer,id('white_mage','A01'));
 for(const unit of g.party)unit.hp=Math.ceil(maxHp(d,unit)*.6);
 const enemies=Array.from({length:2},(_,i)=>Object.assign(makeEnemy(d,'goblin'),{hp:100000,maxHp:100000,def:i?500:0,res:0,evasion:0,
    weak:[],strongWeak:[],resist:[],immune:[],skillProfile:undefined,tactics:undefined,sureHit:true,
    attackElement:'slash',str:240,mag:240,magicRate:0}));
 const b=createBattle(d,g,{enemies,seed});
 b.round=1;return {g,m,b,attacker,healer};
}
function cast(f,i,skill,target,extra={}){
 const {g,b}=f,m=g.party[i];b.turn=null;b.pending=null;b.queue=[{side:'ally',i}];
 assert.equal(nextTurn(d,g,b).i,i);assert(prepareQuizAction(d,g,b));
 const before={mp:m.mp,hp:g.party.map(x=>x.hp),enemy:b.enemies.map(x=>x.hp)};
 setPending(b,skill?{type:'skill',skillId:skill,target,...extra}:{type:'attack',target},{wordId:'night-chain'});
 const result=resolvePending(d,g,b,true);assert(!result.blocked,result.blocked);
 return {mp:before.mp-m.mp,hp:g.party.map((x,k)=>x.hp-before.hp[k]),damage:b.enemies.map((x,k)=>before.enemy[k]-x.hp)};
}
function hit(f,i=0){
 const {g,b}=f,e=b.enemies[0];e.statuses.taunt={actor:i,turns:3};
 b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
 const before=g.party[i].hp;
 nextTurn(d,g,b);
 return before-g.party[i].hp;
}
const cases=[
 {job:'spellblade',weapon:'sword',keys:['P06'],opts:{inherited:'V2-warrior-A01'},measure:f=>cast(f,0,'V2-warrior-A01',0).damage[0],cmp:'up'},
 {job:'bard',weapon:'instrument',keys:['P90','A01','A09','A02'],measure:f=>{
   cast(f,0,id('bard','A01'),0);
   cast(f,0,id('bard','A09'),0,{songId:id('bard','A01')});
   const quote=battleSkillMp(d,f.m,d.skills.get(id('bard','A02')),{battle:f.b,actor:0});
   const actual=cast(f,0,id('bard','A02'),0).mp;assert.equal(quote,actual);
   return actual;
 },cmp:'down'},
 {job:'pirate',weapon:'sword',keys:['P90'],measure:f=>{
   f.b.enemies[0].hp=1;
   cast(f,0,null,0);assert.equal(f.b.enemies[0].hp,0);
   return cast(f,1,id('warrior','A01'),1).mp;
 },cmp:'down'},
 {job:'executioner',weapon:'axe',keys:['P90','A01'],measure:f=>{
   const r=cast(f,0,id('executioner','A01'),0);
   assert(r.damage[0]>0);
   f.b.enemies[0].hp=1;cast(f,1,null,0);assert.equal(f.b.enemies[0].hp,0);
   return cast(f,0,id('executioner','A01'),1).damage[1];
 },cmp:'up'},
 {job:'warrior_monk',weapon:'spear',keys:['P90','A05','A07','A02'],measure:f=>{
   cast(f,0,id('warrior_monk','A05'),1);
   cast(f,0,id('warrior_monk','A07'),2);
   return cast(f,0,id('warrior_monk','A02'),0).hp[3];
 },cmp:'up'},
 {job:'monk',weapon:'fist',keys:['P90','P01','A01','A02'],measure:f=>{
   cast(f,0,id('monk','A01'),0);
   f.b.enemies[0].hp=1;cast(f,0,id('monk','A02'),0);
   assert.equal(f.b.enemies[0].hp,0);
   cast(f,0,null,1);
   return f.b.allies[0].comboStage;
 },cmp:'up'},
 {job:'overlord',weapon:'axe',keys:['P90','A03'],measure:f=>{
   f.g.party[1].hp=Math.floor(maxHp(d,f.g.party[1])*.4);
   for(const t of [1,2,3])cast(f,t,null,0);
   cast(f,0,id('overlord','A03'),0);
   return f.b.allies[1].masterEffects.rearCommand?.shield??0;
 },cmp:'up'},
 {job:'knight',weapon:'sword',keys:['P90','A04'],measure:f=>{
   cast(f,0,id('knight','A04'),0);
   const before=f.b.enemies[0].hp,first=hit(f),counter=before-f.b.enemies[0].hp,second=hit(f);
   return {first,counter,second};
 },cmp:'knight'},
 {job:'gambler',weapon:'gun',keys:['P90','A04','A02'],measure:f=>{
   cast(f,0,id('gambler','A04'),0);
   const lost=f.b.allies[0].lossId===id('gambler','A04');
   const r=cast(f,0,id('gambler','A02'),0);
   return {lost,mp:r.mp,damage:r.damage[0]};
 },cmp:'bet',moreSeeds:true},
 {job:'dark_knight',weapon:'greatsword',keys:['P90','A01'],measure:f=>{
   cast(f,0,id('dark_knight','A01'),0);
   const first=hit(f),second=hit(f);
   const healed=cast(f,2,id('white_mage','A01'),0).hp[0];
   return {first,second,healed};
 },cmp:'blood'}
];
for(const c of cases){
 const p=id(c.job,c.keys[0]);
 for(const lv of new Set([1,skillMaxLevel(d.skills.get(p))])){
  const rows=[];
  for(const seed of c.moreSeeds?Array.from({length:32},(_,i)=>110+i*1531):[110,111,112,113,114,115]){
   try{
    const on=c.measure(fixture(c.job,c.weapon,c.keys,lv,seed,true,c.opts));
    const off=c.measure(fixture(c.job,c.weapon,c.keys,lv,seed,false,c.opts));
    rows.push({seed,with:on,without:off});
   }catch(err){rows.push({seed,error:String(err.message)});}
  }
  const differences=rows.filter(r=>!r.error&&(c.cmp==='up'?r.with>r.without:c.cmp==='down'?r.with<r.without:
     c.cmp==='knight'?r.with.first===r.without.first&&r.with.counter<r.without.counter&&r.with.second<r.without.second:
     c.cmp==='bet'?r.with.lost&&r.without.lost&&(r.with.damage>r.without.damage||r.with.mp>r.without.mp):
     r.with.first<r.without.first&&r.with.second===r.without.second&&r.with.healed<r.without.healed));
  console.log(JSON.stringify({id:p,lv,observed:differences.length>0,differences:differences.length,errors:rows.filter(r=>r.error).length,example:differences[0],rows}));
 }
}
