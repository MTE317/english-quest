import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {affixV4Candidates,affixV4Range,sampleAffixV4} from '../../js/affix-design-v4.js';
import {gearDef,computeStats,affixSum,maxHp,maxMp,equipRecommended,SLOTS,canEquip} from '../../js/character.js';
import {equipSkill} from '../../js/growth.js';
import {createBattle,makeEnemy,resolvePending,setPending,nextTurn} from '../../js/battle.js';
const data=await loadLiveData();
let seed=87654321;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function fresh(job,slot){
 const specs=defaultPartySpecs(data);specs[0].job=job;
 const g=createNewGame(data,specs),m=g.party[0];m.lv=10;
 m.equipmentLocks=Object.fromEntries(SLOTS.map(s=>[s,s!==slot]));
 g.storage.gear=[];m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
 return {g,m};
}
function mint(g,cat,kind,rarity,requested){
 const ord=rarity==='rare'?[0,0,100,0,0,0,0]:[0,0,0,0,0,0,100];
 const item=rollOrdinaryBattleGear(data,g,1,rand,r=>r.category===cat&&r.kind===kind?1:0,{affixDesignVersion:4,ordinaryWeights:ord},1)[0];
 const def=gearDef(data,item), count=Object.keys(item.affixes).length;
 const pool=affixV4Candidates(def);
 const family=x=>x.split(':')[0];
 const effects={...requested};
 for(const [id,val] of Object.entries(requested)){
  assert.ok(pool.find(row=>row.id===id),'legal candidate '+def.id+' '+id); const a=sampleAffixV4(def,id,rarity,()=>0),b=sampleAffixV4(def,id,rarity,()=>1-Number.EPSILON);
  assert.ok(val>=a&&val<=b,'range '+id+': '+val+' in '+a+'..'+b);
 }
 for(const row of pool){
  if(Object.keys(effects).length>=count)break;
  if(Object.keys(effects).some(key=>family(key)===row.family))continue;
  effects[row.id]=sampleAffixV4(def,row.id,rarity,()=>0);
 }
 assert.equal(Object.keys(effects).length,count);
 return {...item,affixes:effects,affixOrigins:Object.fromEntries(Object.keys(effects).map(k=>[k,'common']))};
}
function alternative(g,item,key,value,replaceKey=key){
 const def=gearDef(data,item);
 const lo=sampleAffixV4(def,key,item.rarity,()=>0),hi=sampleAffixV4(def,key,item.rarity,()=>1-Number.EPSILON);
 assert.ok(affixV4Candidates(def).some(row=>row.id===key));assert.ok(value>=lo&&value<=hi);
 const affixes={...item.affixes};delete affixes[replaceKey];affixes[key]=value;
 return {...structuredClone(item),uid:g.nextUid++,affixes,affixOrigins:Object.fromEntries(Object.keys(affixes).map(k=>[k,'common']))};
}
function setupStatus(){
 const {g,m}=fresh('thief','weapon'),id='V2-thief-A04';m.learned.push(id);m.skillLevels[id]=1;equipSkill(data,m,id);
 const mismatch=mint(g,'weapon','dagger','rare',{'VS_STATUS:lock':6});
 const match=alternative(g,mismatch,'VS_STATUS:dot',4,'VS_STATUS:lock');
 m.equip.weapon=mismatch;g.storage.gear.push(match);assert(canEquip(data,m,'weapon',match).ok);
 return {g,m,slot:'weapon',match,mismatch,id};
}
function setupType(){
 const {g,m}=fresh('knight','body');
 // Two legal rolls already contribute >20%; the two candidate body rolls differ by 3 points.
 for(const slot of ['head','arm'])m.equip[slot]=mint(g,'armor','heavy:'+slot,'origin',{'TYPE_RES:beast':11});
 const mismatch=mint(g,'armor','heavy:body','origin',{'TYPE_RES:beast':10});
 const match=alternative(g,mismatch,'TYPE_RES:beast',13);
 m.equip.body=mismatch;g.storage.gear.push(match);assert(canEquip(data,m,'body',match).ok);
 return {g,m,slot:'body',match,mismatch};
}
function shot(c,item,kind,seed,matching=true){
 const g=structuredClone(c.g),m=g.party[0];m.equip[c.slot]=item;
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const e=Object.assign(makeEnemy(data,'slime',{lv:10,dungeonId:'map1_grassland'}),{hp:999999,maxHp:999999,def:35,res:35,evasion:0,weak:[],resist:[],immune:[],strongWeak:[],types:[matching?'beast':'dragon'],statuses:kind==='status'&&matching?{poison:{turns:2,n:1}}:{}});
 const b=createBattle(data,g,{enemies:[e],seed});b.round=1;
 if(kind==='status'){
  b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
  const hp=e.hp;setPending(b,{type:'skill',skillId:c.id,target:0},{wordId:'fixture'});
  assert.equal(resolvePending(data,g,b,true).blocked,undefined);return hp-e.hp;
 }
 for(const ally of g.party.slice(1))ally.hp=0;
 Object.assign(e,{str:150,mag:150,actionCount:1,sureHit:true,skillProfile:{version:2,skills:[{id:'auditDirect',name:'fixture',kind:'attack',basic:true,targets:1,weight:1,mp:0,power:1,element:'slash'}]}});
 b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];b.turn=null;const hp=m.hp;nextTurn(data,g,b);return hp-m.hp;
}
for(const [kind,setup] of [['status',setupStatus],['type',setupType]]){
 const c=setup(),oldUid=c.m.equip[c.slot].uid;
 const before=computeStats(data,c.m);const beforeStored=structuredClone(c.m.loadout);
 const results=[1,3,17,42,99,101].map(seed=>({seed,
   mismatch:shot(c,c.mismatch,kind,seed),match:shot(c,c.match,kind,seed),
   controlMismatch:shot(c,c.mismatch,kind,seed,false),controlMatch:shot(c,c.match,kind,seed,false)}));
 const priorType=affixSum(c.m,'TYPE_RES:beast',data);
 const changes=equipRecommended(data,c.g,c.m,{targetStar:1});
 const finalType=affixSum(c.m,'TYPE_RES:beast',data);
 assert.deepEqual(c.m.loadout,beforeStored);
 const finalUid=c.m.equip[c.slot]?.uid;
 console.log(JSON.stringify({kind,slot:c.slot,oldUid,newUid:finalUid,chosen:finalUid===c.match.uid?'match':finalUid===c.mismatch.uid?'mismatch':'other',
   match:c.match,mismatch:c.mismatch,priorType,finalType,changes,statsUnchanged:JSON.stringify(before)===JSON.stringify(computeStats(data,c.m)),results}));
}
