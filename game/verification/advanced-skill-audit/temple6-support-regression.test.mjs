import test from "node:test";
import assert from "node:assert/strict";
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readRankJobRulesJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['beastmaster','merchant'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=6;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={beastmaster:'whip',merchant:'dagger',white_mage:'staff'}[job];
 if(kind){
  const d=[...data.equipment.values()].find(x=>x.slot==='weapon'&&x.kind===kind&&x.star===star&&!x.unique&&!x.crafted&&canEquip(data,{...m,lv:Math.max(lv,(star-1)*10)},'weapon',{id:x.id}).ok);
  m.equip.weapon=makeGear(g,d.id);m.equip.weapon.enh=enh;
 }
 for(const a of g.party){a.lv=lv;a.hp=maxHp(data,a);a.mp=maxMp(data,a);}
 const enemies=Array.from({length:n},()=>Object.assign(makeEnemy(data,'goblin',{lv:lv}),{skillProfile:null,hp:1e6,maxHp:1e6,def:star===3?100:50,res:star===3?100:50,weak:[],resist:[],types:['beast'],strongWeak:[],immune:[],evasion:0,tactics:null,status:null,magicRate:0},enemy));
 const b=createBattle(data,g,{enemies,seed:1}); b.combatRulesGeneration=generation;b.round=1;
 return {g,m,b,a:b.allies[0],enemies,weapon:m.equip.weapon?.id};
}
function teach(c,id,l=1){
 const s=data.skills.get(id);c.m.learned.push(id);(c.m.skillLevels??={})[id]=l;equipSkill(data,c.m,id);
}
function act(c,id,t=0,seed=7,extra={},i=0,correct=true){
 c.b.turn={side:'ally',i,bleedProcessed:true};c.b.queue=extra.queue??[{side:'ally',i:1}];c.b.rng=seed>>>0;
 setPending(c.b,id?{type:'skill',skillId:id,target:t,...extra}:{type:'attack',target:t},{wordId:'probe'});
 return resolvePending(data,c.g,c.b,correct);
}
const choice=(c,id)=>actionOptions(data,c.g,c.b,0).skills.find(x=>x.skill.id===id);
const prepMerchant=(c,id,l=1)=>{teach(c,id,l);choice(c,id);};
test('only fear inflicted by the acting companion commander boosts its current generation skill',()=>{
 const hit=(fearOwner,gen)=>{
  const c=gameFor('beastmaster',25,3,1,null,{},0,gen);
  teach(c,'beastmaster_A03');teach(c,'beastmaster_P05',3);c.a.companion={hp:90,maxHp:100,remaining:5,grantedClock:0};
  if(fearOwner!==null)c.enemies[0].statuses.fear={actor:fearOwner,turns:1};
  const hp=c.enemies[0].hp;
  act(c,'beastmaster_A03',0,173);
  return hp-c.enemies[0].hp;
 };
 assert.equal(hit(1,1),hit(null,1));assert.ok(hit(0,1)>hit(1,1));
 assert.equal(hit(1,0),hit(0,0));assert.ok(hit(1,0)>hit(null,0));
});
test('full companion preserves turn, MP and repair count, injured companion recovers cheaply',()=>{
 const c=gameFor('beastmaster');teach(c,'beastmaster_A01');teach(c,'beastmaster_A06',3);
 act(c,'beastmaster_A01');const mp=c.m.mp,hp=c.a.companion.hp;
 assert.ok(choice(c,'beastmaster_A06').reason);
 assert.ok(act(c,'beastmaster_A06').blocked);assert.equal(c.m.mp,mp);assert.equal(c.a.companionRepairs??0,0);assert.equal(c.b.turn.i,0);
 c.a.companion.hp=Math.floor(hp*.30);
 assert.equal(act(c,'beastmaster_A06').blocked,undefined);assert.ok(c.a.companion.hp>hp*.70);
 assert.equal(c.a.companionRepairs,1);assert.equal(mp-c.m.mp,3);
});
test('successful supply gains only; full-stock protection still works and is bounded',()=>{
 const c=gameFor('merchant',25,3);teach(c,'merchant_P02');teach(c,'merchant_P04');
 for(const id of ['merchant_A01','merchant_A02','merchant_A09'])prepMerchant(c,id,3);
 const startGold=c.g.gold,startItems=structuredClone(c.g.items);
 for(const t of c.g.party){t.hp-=60;t.mp=Math.floor(t.mp*.50);}
 act(c,'merchant_A01',1);act(c,'merchant_A01',2);assert.equal(c.a.supply,3);assert.equal(c.a.supplyGained,2);
 assert.equal(act(c,'merchant_A01',3).blocked,undefined);assert.ok(c.b.allies[3].masterEffects.merchant_A01.shield>0);
 assert.deepEqual([c.a.supply,c.a.supplyGained],[3,2]);
 c.b=JSON.parse(JSON.stringify(c.b));c.a=c.b.allies[0];c.enemies=c.b.enemies;
 act(c,'merchant_A09',1);assert.deepEqual([c.a.supply,c.a.supplyGained,c.a.supplyRefunded],[1,2,true]);
 act(c,'merchant_A01',4);assert.deepEqual([c.a.supply,c.a.supplyGained],[2,3]);
 act(c,'merchant_A01',5);assert.deepEqual([c.a.supply,c.a.supplyGained],[2,3]);
 assert.ok(act(c,'merchant_A09',1).blocked);
 assert.deepEqual(c.g.items,startItems);assert.equal(c.g.gold,startGold);
});
test('healing and capped shields cannot consume a consumable, MP, or badge',()=>{
 const c=gameFor('merchant');c.g.items.potion=1;
 for(const id of ['merchant_A01','merchant_A02','merchant_A04','merchant_A05'])prepMerchant(c,id);
 c.a.supply=3;c.a.supplyGained=3;
 c.b.allies[1].masterEffects.other={shield:Math.floor(maxHp(data,c.g.party[1])*.5),remaining:5};
 const mp=c.m.mp;
 for(const id of ['merchant_A01','merchant_A02','merchant_A04','merchant_A05'])
  assert.ok(act(c,id,1,173,{itemId:'potion'}).blocked,id);
 assert.equal(c.m.mp,mp);assert.equal(c.a.supply,3);assert.equal(c.g.items.potion,1);
 c.g.party[1].hp-=300;
 assert.equal(act(c,'merchant_A05',1,173,{itemId:'potion'}).blocked,undefined);
 assert.equal(c.g.items.potion,undefined);
 const d=gameFor('merchant');prepMerchant(d,'merchant_A09');d.a.supply=3;
 assert.ok(choice(d,'merchant_A09').reason);assert.ok(act(d,'merchant_A09').blocked);assert.equal(d.a.supply,3);
 d.g.party[1].mp-=5;
 assert.equal(act(d,'merchant_A09').blocked,undefined);assert.equal(d.a.supply,0);
});
test('fear multiple-target selection cannot duplicate a target or spend on invalid target',()=>{
 const c=gameFor('beastmaster',25,3,5);teach(c,'beastmaster_A08',3);
 const mp=c.m.mp;
 assert.ok(act(c,'beastmaster_A08',0,173,{targets:[0,0]}).blocked);
 assert.ok(act(c,'beastmaster_A08',0,173,{targets:[0,1,2,3]}).blocked);
 assert.equal(c.m.mp,mp);
 assert.equal(act(c,'beastmaster_A08',0,173,{targets:[0,1,2]}).blocked,undefined);
 assert.ok(c.m.mp<mp);
});
