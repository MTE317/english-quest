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
const jobs=['druid','cook'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=5;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={druid:'staff',cook:'dagger',white_mage:'staff'}[job];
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
const choice=(c,id)=>actionOptions(data,c.g,c.b,0).skills.find(o=>o.skill.id===id);
test('druid seeds offer only actual growth, and stale choices cannot waste resources',()=>{
 const c=gameFor('druid'),id='druid_A04';teach(c,id,3);
 c.a.seeds=[{growth:2,remaining:3,grantedClock:0},{growth:1,remaining:1,grantedClock:0}];
 assert.ok(choice(c,id).reason);
 const mp=c.m.mp;assert.ok(act(c,id,0,7,{resourceIndex:0}).blocked);assert.equal(c.m.mp,mp);
 assert.ok(act(c,id,0,7,{resourceIndex:1}).blocked);assert.equal(c.a.seeds.length,2);
 c.a.seeds[0].growth=1;assert.deepEqual(choice(c,id).natureChoices.map(x=>x.index),[0]);
 assert.equal(act(c,id,0,7,{resourceIndex:0}).blocked,undefined);
 assert.equal(c.a.seeds.length,1);assert.equal(c.a.seeds[0].growth,3);
});
test('beast cannot cast inherited spells in the current generation but retains normal and release',()=>{
 const c=gameFor('druid'),spell='white_mage_A01';teach(c,'druid_A07');teach(c,spell);
 act(c,'druid_A07');assert.ok(c.a.beast);
 assert.ok(choice(c,spell).reason);
 const mp=c.m.mp;assert.ok(act(c,spell,1).blocked);assert.equal(c.m.mp,mp);
 assert.equal(act(c,null).blocked,undefined);assert.ok(c.a.beast);
 assert.equal(act(c,'druid_A07').blocked,undefined);assert.equal(c.a.beast,undefined);
});
test('heal-only skips curse and full health, but soup can recover MP alone',()=>{
 const d=gameFor('druid'),herb='druid_A06';teach(d,herb);
 d.a.seeds=[{growth:1,remaining:3,grantedClock:0}];d.g.party[1].hp-=20;d.b.allies[1].statuses.curse={turns:3};
 assert.ok(choice(d,herb).reason);assert.ok(act(d,herb,1).blocked);
 assert.equal(d.a.seeds[0].growth,1);
 delete d.b.allies[1].statuses.curse;assert.equal(act(d,herb,1).blocked,undefined);
 const c=gameFor('cook'),soup='cook_A05';teach(c,soup);teach(c,'cook_A02');
 c.a.dish={taste:'soup',preparing:false,portions:3,remaining:3,grantedClock:0};
 assert.ok(choice(c,'cook_A02').reason);assert.ok(act(c,'cook_A02',1).blocked);
 assert.ok(choice(c,soup).reason);assert.ok(act(c,soup,1).blocked);
 assert.equal(c.a.dish.portions,3);
 c.g.party[1].hp-=50;c.b.allies[1].statuses.curse={turns:3};c.g.party[1].mp-=4;
 const hp=c.g.party[1].hp,mp=c.g.party[1].mp;
 assert.equal(choice(c,soup).reason,'');
 assert.equal(act(c,soup,1).blocked,undefined);assert.equal(c.a.dish.portions,2);
 assert.equal(c.g.party[1].hp,hp);assert.equal(c.g.party[1].mp,mp+2);
});
test('real extra-portion passive obeys A09 cap in current but preserves four-portion legacy output',()=>{
 const run=(generation,extra)=>{
  const c=gameFor('cook',25,3,5,null,{},0,generation);
  for(const id of ['cook_A01','cook_A09',...(extra?['cook_P01']:[])])teach(c,id,3);
  assert.equal(act(c,'cook_A01',0,7,{element:'soup'}).blocked,undefined);
  assert.ok(c.a.dish.preparing);act(c,null);
  assert.equal(c.a.dish.preparing,false);assert.equal(c.a.dish.portions,extra?4:3);
  const base=c.enemies.reduce((n,e)=>n+e.hp,0);
  assert.equal(act(c,'cook_A09').blocked,undefined);assert.equal(c.a.dish,undefined);
  return base-c.enemies.reduce((n,e)=>n+e.hp,0);
 };
 assert.equal(run(1,true),run(1,false));assert.ok(run(0,true)>run(0,false));
});
test('stale dish choice is rejected before payment; old generation keeps healthy healing',()=>{
 const c=gameFor('cook');teach(c,'cook_A01');const mp=c.m.mp;
 assert.ok(act(c,'cook_A01',0,7,{element:'invalid'}).blocked);assert.equal(c.m.mp,mp);
 const d=gameFor('cook',12,2,1,null,{},0,0);teach(d,'cook_A02');
 assert.equal(choice(d,'cook_A02').reason,'');assert.equal(act(d,'cook_A02',1).blocked,undefined);
});
