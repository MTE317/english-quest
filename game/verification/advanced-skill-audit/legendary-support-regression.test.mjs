import test from "node:test";
import assert from "node:assert/strict";
import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['hero','saint'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=12;g.unlockedJobs=[job];g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={hero:'spear',saint:'staff',white_mage:'staff'}[job];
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
test('Hero light/thunder weak-point action grants Courage, including inherited A06; neutral or legacy does not',()=>{
 for(const [generation,weak,inherit,courage] of [[1,['thunder'],false,1],[1,['light'],true,1],[1,[],false,0],[0,['thunder'],false,0]]){
  const c=gameFor('hero',25,3,1,null,{weak},0,generation);teach(c,'hero_A06');teach(c,'hero_A04');
  if(inherit)changeJob(data,c.g,0,'knight');
  const hp=c.enemies[0].hp;
  act(c,'hero_A06');assert.ok(c.enemies[0].hp<hp);assert.equal(c.a.heroCourage??0,courage);
  if(courage){act(c,'hero_A04');assert.equal(c.a.heroCourage,0);}
 }
});
test('Hero ultimate keeps one physical W attack and chooses available light/weapon element',()=>{
 const c=gameFor('hero',39,6,3);teach(c,'hero_U01');teach(c,'hero_P04',3);
 c.m.ultimateGauge=100;
 c.g.party[1].hp=Math.floor(c.g.party[1].hp*.2);
 Object.assign(c.enemies[0],{immune:['light','slash'],weak:['pierce']});
 Object.assign(c.enemies[1],{immune:['pierce','slash'],weak:['light']});
 Object.assign(c.enemies[2],{immune:['light','slash','pierce']});
 const hp=c.enemies.map(e=>e.hp);
 assert.equal(act(c,'hero_U01',null).blocked,undefined);
 assert.ok(c.enemies[0].hp<hp[0]);
 assert.ok(c.enemies[1].hp<hp[1]);
 assert.equal(c.enemies[2].hp,hp[2]);
 assert.equal(c.b.allies[1].masterEffects.hero_U01_P04,undefined);
});
function step6(c,target,str,seed=19){
 const e=makeEnemy(data,'slime',{});assert.equal(e.skillProfile.version,2);
 e.str=str;e.sureHit=true;e.statuses.taunt={actor:target,turns:10};
 c.b.enemies[0]=e;c.enemies=c.b.enemies;
 c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:2}];c.b.rng=seed;
 const hp=c.g.party[target].hp;nextTurn(data,c.g,c.b);return hp-c.g.party[target].hp;
}
test('Hero A09 direct mitigation lasts until target acts, not only the first direct hit',()=>{
 const run=(guard)=>{
  const c=gameFor('hero',39,6);teach(c,'hero_A09',3);
  if(guard){
   c.a.heroCourage=2;act(c,'hero_A09',null);
   delete c.b.allies[1].masterEffects.hero_A09;
  }
  const result=[step6(c,1,380),step6(c,1,380)];
  act(c,null,0,7,{},1);
  result.push(step6(c,1,380));
  return result;
 };
 const raw=run(false),protectedHits=run(true);
 assert.ok(protectedHits[0]<raw[0] && protectedHits[1]<raw[1]);
 assert.equal(protectedHits[2],raw[2]);
});
test('Saint heal-only no-op, status-only treatment, duplicate KO targets and save state',()=>{
 const c=gameFor('saint',39,6);
 for(const id of ['A01','A04','A08'])teach(c,'saint_'+id);
 c.a.saintMiracles=3;
 const mp=c.m.mp;
 assert.ok(choice(c,'saint_A01').reason);assert.ok(act(c,'saint_A01',1).blocked);assert.equal(c.m.mp,mp);
 c.b.allies[1].statuses.poison={turns:2};
 assert.equal(choice(c,'saint_A04').reason,'');assert.equal(act(c,'saint_A04',1).blocked,undefined);
 assert.equal(c.b.allies[1].statuses.poison,undefined);assert.equal(c.a.saintMiracles,3);
 c.b.allies[2].statuses.curse={turns:3};c.g.party[2].hp-=90;
 const hp=c.g.party[2].hp;
 c.b=JSON.parse(JSON.stringify(c.b));c.a=c.b.allies[0];
 assert.equal(act(c,'saint_A08',null).blocked,undefined);assert.equal(c.b.allies[2].statuses.curse,undefined);
 assert.ok(c.g.party[2].hp>hp);assert.equal(c.a.saintMiracles,2);
 const d=gameFor('saint',39,6);teach(d,'saint_A09');d.a.saintMiracles=3;
 d.g.party[1].hp=d.g.party[2].hp=0;assert.ok(act(d,'saint_A09',null,7,{targets:[1,1]}).blocked);
 assert.equal(d.a.saintMiracles,3);
 assert.equal(act(d,'saint_A09',null,7,{targets:[1,2]}).blocked,undefined);assert.equal(d.a.saintMiracles,0);
 assert.ok(d.g.party[1].hp>0&&d.g.party[2].hp>0);
});
test('life ward saves once from direct STEP6 hit and P04 reacts only when an actual KO occurs',()=>{
 const c=gameFor('saint',39,6);teach(c,'saint_A07',3);teach(c,'saint_P05',3);teach(c,'saint_P04',3);
 c.a.saintMiracles=2;c.g.party[1].hp=300;
 assert.equal(act(c,'saint_A07',1).blocked,undefined);
 step6(c,1,5000);
 assert.equal(c.g.party[1].hp,1);assert.equal(c.a.saintMiracles,0);assert.equal(c.b.allies[1].saintWardUsed,true);
 assert.ok(c.b.allies[1].masterEffects.saint_A07.shield>0);
 const pay=c.m.mp;
 step6(c,1,5000);
 assert.equal(c.g.party[1].hp,0);assert.equal(c.a.saintMiracles,1);assert.equal(c.m.mp,pay+3);
});
test('old generation still consumes mana on a healthy Saint target',()=>{
 const c=gameFor('saint',25,3,1,null,{},0,0);teach(c,'saint_A01');const mp=c.m.mp;
 assert.equal(choice(c,'saint_A01').reason,'');
 assert.equal(act(c,'saint_A01',1).blocked,undefined);assert.ok(c.m.mp<mp);
});
test('Hero ultimate on a tome uses DEF, not RES, and a hammer contributes blunt',()=>{
 const run=(kind,enemy)=>{
  const c=gameFor('hero',39,6,1,kind,enemy);
  teach(c,'hero_U01');c.m.ultimateGauge=100;const hp=c.enemies[0].hp;
  act(c,'hero_U01',null,37);
  return hp-c.enemies[0].hp;
 };
 assert.ok(run('tome',{def:30,res:700})>run('tome',{def:700,res:30}));
 assert.ok(run('hammer',{immune:['light','slash'],weak:['blunt']})>0);
});
test('Hero shielded interception still consumes the one-attack oath and earns Courage',()=>{
 const c=gameFor('hero',39,6);
 teach(c,'hero_A02',3);
 c.a.masterEffects.auditedShield={shield:1000,remaining:2};
 const heroHp=c.m.hp;
 act(c,'hero_A02',1);
 const prevented=step6(c,1,380);
 assert.equal(prevented,0);assert.equal(c.m.hp,heroHp);
 assert.ok(c.a.masterEffects.auditedShield.shield<1000);
 assert.equal(c.a.heroCover,undefined);assert.equal(c.a.heroCourage,1);
 assert.ok(step6(c,1,380)>0);
});
