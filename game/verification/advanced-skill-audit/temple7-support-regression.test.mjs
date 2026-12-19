import test from "node:test";
import assert from "node:assert/strict";
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readRankJobRulesJson(f):readCsv(f).rows]));
if(process.argv.includes('--mode=before')) for(const id of ['beastmaster_A06','merchant_A05']) delete raw.skillRetuning.additional_changes[id];
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['jester','gambler'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=7;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={jester:'instrument',gambler:'gun',white_mage:'staff'}[job];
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
function step6Foe(c,id,target){
 const enemy=makeEnemy(data,id,{});
 assert.equal(enemy.skillProfile?.version,2);
 enemy.statuses.taunt={actor:target,turns:10};enemy.sureHit=true;
 c.b.enemies[0]=enemy;c.enemies=c.b.enemies;
 c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:target}];c.b.rng=173;
 nextTurn(data,c.g,c.b);
}
test('real STEP6 all-target attacks bypass a decoy for six or just one living ally',()=>{
 for(const lone of [false,true]){
  const c=gameFor('jester');const target=lone?0:1;teach(c,'jester_A01');
  if(lone)for(let i=1;i<c.g.party.length;i++)c.g.party[i].hp=0;
  act(c,'jester_A01',target);const hp=c.g.party[target].hp,d=c.a.decoy.hp;
  step6Foe(c,'map1_aper',target);
  assert.ok(c.g.party[target].hp<hp);
  assert.equal(c.a.decoy.hp,d);assert.equal(c.a.decoy.uses,2);
 }
});
test('owner decoy MP cap counts only actual recovery; preserves cap across serialization',()=>{
 const c=gameFor('jester');teach(c,'jester_A01');teach(c,'jester_P05',3);
 const cap=maxMp(data,c.m);
 act(c,'jester_A01',1);c.m.mp=cap;
 step6Foe(c,'slime',1);
 assert.equal(c.a.decoyMpTriggers??0,0);assert.equal(c.a.decoy?.uses,1);
 c.b=JSON.parse(JSON.stringify(c.b));c.a=c.b.allies[0];
 for(let i=0;i<4;i++){
   act(c,'jester_A01',1);
   c.m.mp=cap-10;
   step6Foe(c,'slime',1);
   assert.equal(c.m.mp-(cap-10),i===3?0:3);
 }
 assert.equal(c.a.decoyMpTriggers,3);
});
test('decoy repair uses lower MP only on real wounds and cannot consume its turn at full',()=>{
 const c=gameFor('jester');teach(c,'jester_A01');teach(c,'jester_A07',3);act(c,'jester_A01',1);
 const mp=c.m.mp;
 assert.ok(choice(c,'jester_A07').reason);assert.ok(act(c,'jester_A07').blocked);assert.equal(c.m.mp,mp);
 c.a.decoy.hp=Math.floor(c.a.decoy.maxHp*.3);
 assert.equal(act(c,'jester_A07').blocked,undefined);assert.equal(mp-c.m.mp,3);
 assert.equal(c.a.decoyRepaired,true);assert.equal(c.a.decoy.uses,2);
});
test('insurance requires an applicable attack but does not require current MP or gauge for it',()=>{
 const c=gameFor('gambler');teach(c,'gambler_A03');
 assert.ok(choice(c,'gambler_A03').reason);assert.ok(act(c,'gambler_A03').blocked);
 teach(c,'gambler_U01');c.m.ultimateGauge=0;
 assert.equal(choice(c,'gambler_A03').reason,'');
 assert.equal(act(c,'gambler_A03').blocked,undefined);assert.ok(c.a.insurance);
});
test('no healing does not spend a comeback ticket; valid selected risk stays distinct',()=>{
 const c=gameFor('gambler');teach(c,'gambler_A07');teach(c,'gambler_A02');c.a.comebackTickets=1;
 const mp=c.m.mp;
 assert.ok(choice(c,'gambler_A07').reason);assert.ok(act(c,'gambler_A07').blocked);assert.equal(c.a.comebackTickets,1);
 c.m.hp-=80;c.a.statuses.curse={turns:2};
 assert.ok(act(c,'gambler_A07').blocked);assert.equal(c.m.mp,mp);
 assert.ok(act(c,'gambler_A02',0,1,{element:'invalid'}).blocked);assert.equal(c.a.comebackTickets,1);
 delete c.a.statuses.curse;assert.equal(act(c,'gambler_A07').blocked,undefined);
 assert.equal(c.a.comebackTickets,0);
});
test('lure skips permanently immune enemies without disturbing a valid selection',()=>{
 const c=gameFor('jester',25,3,2);teach(c,'jester_A01');teach(c,'jester_A09');
 c.enemies[0].statusAffinity={taunt:'×'};act(c,'jester_A01',1);
 const mp=c.m.mp;
 assert.ok(choice(c,'jester_A09').targetReasons[0]);assert.equal(choice(c,'jester_A09').targetReasons[1],'');
 assert.ok(act(c,'jester_A09',0).blocked);assert.equal(c.m.mp,mp);
 assert.equal(act(c,'jester_A09',1).blocked,undefined);assert.equal(c.enemies[1].decoyLure.owner,0);
});
test('generation 0 retains old full-HP ticket/repair behavior',()=>{
 const c=gameFor('gambler',12,2,1,null,{},0,0);teach(c,'gambler_A07');c.a.comebackTickets=1;
 assert.equal(act(c,'gambler_A07').blocked,undefined);assert.equal(c.a.comebackTickets,0);
 const d=gameFor('jester',12,2,1,null,{},0,0);teach(d,'jester_A01');teach(d,'jester_A07');act(d,'jester_A01',1);
 const mp=d.m.mp;assert.equal(act(d,'jester_A07').blocked,undefined);assert.equal(mp-d.m.mp,7);
});
