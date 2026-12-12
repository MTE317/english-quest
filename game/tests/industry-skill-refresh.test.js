import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {makeGear,maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {GameSession} from '../js/save.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {MemoryStorage,readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,horizonSkillRefresh:undefined});
const released=buildGameData(raw);
const jobs={alchemist:16,machinist:17,archaeologist:15};
const newGame=data=>createNewGame(data,defaultPartySpecs(data));
const id=(job,suffix)=>`V2-${job}-${suffix}`;
function candidate(job){
  const game=newGame(preview), actor=0, member=game.party[actor];
  game.gold=30000;member.ap=500; // Tests the purchasable path, not an income/progression estimate.
  const initialGold=game.gold,fee=goldJobUnlockFee(preview,job);
  assert(fee>0 && !game.unlockedJobs.includes(job));
  unlockJob(preview,game,job);
  assert.equal(game.gold,initialGold-fee);
  const price=jobChangeFee(preview,member,job);
  changeJob(preview,game,actor,job,{removeUids:jobWeightPlan(preview,member,job)?.removed.map(g=>g.uid)??[]});
  assert.equal(game.gold,initialGold-fee-price);
  assert.equal(member.job,job);
  member.mp=maxMp(preview,member);
  return {game,actor,member};
}
function testBattle(f,count=1){
  return createBattle(preview,f.game,{enemies:Array.from({length:count},()=>({
    ...makeEnemy(preview,'slime'),hp:5000,maxHp:5000,evasion:0,
  })),seed:41});
}
function open(b,f){
  b.queue=[{side:'ally',i:f.actor}];
  assert.deepEqual(nextTurn(preview,f.game,b),{side:'ally',i:f.actor});
}
function equip(f,suffix,rank=1){
  const key=id(f.member.job,suffix), before=f.member.ap, s=preview.skills.get(key);
  learnSkill(preview,f.member,key);
  for(let i=1;i<rank;i++)upgradeSkill(preview,f.member,key);
  assert.equal(before-f.member.ap,s.apToLearn+s.effect.levels.slice(0,rank-1).reduce((sum,l)=>sum+l.ap,0));
  equipSkill(preview,f.member,key);
  return key;
}
function cast(f,b,key,target=f.actor,correct=true,extra={}){
  f.member.mp=maxMp(preview,f.member);
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,...extra},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,correct);
  assert.equal(out.blocked,undefined);
}


function gear(f,kind,slot='weapon'){
  const def=[...preview.equipment.values()].find(e=>e.kind===kind&&e.star===1);
  assert(def,kind);
  f.member.equip[slot]=makeGear(f.game,def.id);
}
function prepareUlt(f,list){
  for(const row of [list.find(s=>s.kind==='passive'),...list.filter(s=>!s.isFinal&&s.kind!=='passive')]){
    if(f.member.learned.includes(row.id)) continue;
    learnSkill(preview,f.member,row.id);
    if(f.member.learned.length>=6) break;
  }
  const upgrade=list.find(s=>f.member.learned.includes(s.id) && s.effect.levels.length);
  upgradeSkill(preview,f.member,upgrade.id);
  f.member.ultimateGauge=100;
}


test('48 authored industry rows use native paid unlocking, purchases, ranks and loadout',()=>{
  assert.equal(preview.skillRefresh.version,13);
  for(const [job,count] of Object.entries(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    assert.equal(list.length,count);
    for(const row of list){
      const x=candidate(job);
      assert(!released.skills.has(row.id));
      if(row.isFinal)prepareUlt(x,list);
      equip(x,row.id.slice(-3),row.effect.levels.length+1);
    }
  }
});
test('27 active and three ultimate industry skills execute through the native quiz path',()=>{
  for(const job of Object.keys(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    for(const row of list.filter(x=>x.kind!=='passive')){
      const x=candidate(job), b=testBattle(x,3), r=row.effect.rules?.industry;
      if(row.isFinal)prepareUlt(x,list);
      const key=equip(x,row.id.slice(-3));
      if(row.effect.weapons?.length)gear(x,row.effect.weapons[0]);
      if(r?.needsMachine||r?.repair)cast(x,b,equip(x,'A01'),0);
      if(r?.repair)b.allies[0].machine.hp=1;
      if(r?.requiresAnalysis||r?.partyAccuracy)cast(x,b,equip(x,'A01'),0);
      const extra={...(row.effect.rules?.choose_element?.length?{element:row.effect.rules.choose_element[0]}:{}),
        ...(r?.mode?{element:'attack'}:{}),...(row.effect.select_targets?{targets:[0,1,2]}:{})};
      cast(x,b,key,0,true,extra);
      if(row.isFinal)assert.equal(x.member.ultimateGauge,0,key);
    }
  }
});
test('Alchemist compounds gain prepared damage and recover no more MP than paid',()=>{
  const x=candidate('alchemist'), b=testBattle(x), prep=equip(x,'A01'),mix=equip(x,'A03');
  equip(x,'P04');
  cast(x,b,prep,0);
  assert.deepEqual(b.allies[0].industryPrep,{m:1.8,clock:b.actionClock});
  const a=structuredClone(x),c=structuredClone(x);
  const plain=structuredClone(b), buffed=structuredClone(b);
  delete plain.allies[0].industryPrep;
  cast(a,plain,mix,0);cast(c,buffed,mix,0);
  assert(buffed.enemies[0].hp<plain.enemies[0].hp);
  assert.equal(buffed.allies[0].industryPrep,undefined);
  const refunded=buffed.log.some(msg=>msg.includes('反応からMPを'));
  assert(refunded);
  assert(c.member.mp<=maxMp(preview,c.member));
});
test('Alchemist Petrification rejects a boss and stale target without paying',()=>{
  const x=candidate('alchemist'),b=testBattle(x),key=equip(x,'A05');
  b.enemies[0].boss=true;open(b,x);
  const mp=x.member.mp,clock=b.actionClock;
  assert.match(actionOptions(preview,x.game,b,0).skills.find(r=>r.skill.id===key).targetReasons[0],/ボス/);
  setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});
  assert.match(resolvePending(preview,x.game,b,true).blocked,/ボス/);
  assert.equal(x.member.mp,mp);assert.equal(b.actionClock,clock);
});
test('Machine durability setup, paid overload, and repair use real HP limits',()=>{
  const x=candidate('machinist'),b=testBattle(x),deploy=equip(x,'A01'),over=equip(x,'A08'),repair=equip(x,'A07');
  open(b,x);
  assert.match(actionOptions(preview,x.game,b,0).skills.find(r=>r.skill.id===over).reason,/機械/);
  b.turn=null;
  cast(x,b,deploy,0);
  let machine=b.allies[0].machine,max=Math.floor(maxHp(preview,x.member)*.5);
  assert.deepEqual([machine.maxHp,machine.hp],[max,max]);
  cast(x,b,over,0);
  assert.equal(machine.hp,max-Math.ceil(max*.20));
  assert.equal(machine.overdrive.rate,.4);
  cast(x,b,repair,0);
  assert(machine.hp>max-Math.ceil(max*.20));
  assert(machine.hp<=machine.maxHp);
});
test('Archaeologist inspect records elemental and status knowledge separately',()=>{
  const x=candidate('archaeologist'),b=testBattle(x),elem=equip(x,'A01'),status=equip(x,'A02');
  const id=b.enemies[0].monsterId;
  cast(x,b,elem,0);
  assert.equal(x.game.catalog.affinities[id].industryElements,true);
  assert.equal(x.game.catalog.affinities[id].statuses,undefined);
  cast(x,b,status,0);
  assert.equal(x.game.catalog.affinities[id].statuses,true);
  assert(b.log.some(line=>line.includes('異常耐性')));
});

test('round-start machine uses real enemy HP and only one automatic attack per round',()=>{
  const x=candidate('machinist'),b=testBattle(x),key=equip(x,'A01');
  cast(x,b,key,0);
  b.queue=[];b.turn=null;
  const hp=b.enemies[0].hp;
  nextTurn(preview,x.game,b);
  assert(b.enemies[0].hp<hp);
  assert.equal(b.log.filter(line=>line.includes('機械の自動攻撃')).length,1);
  nextTurn(preview,x.game,b);
  assert.equal(b.log.filter(line=>line.includes('機械の自動攻撃')).length,1);
});
test('device interception and ordinary covers share one slot in an active machine-defense round',()=>{
  const x=candidate('machinist'),b=testBattle(x,2),deploy=equip(x,'A01'),guard=equip(x,'A03');
  x.game.party.slice(1).forEach(m=>{m.hp=0;});
  cast(x,b,deploy,0);cast(x,b,guard,0);
  const machine=b.allies[0].machine, before=machine.hp;
  for(const i of [0,1]){b.enemies[i].str=3;b.enemies[i].mag=3;b.enemies[i].sureHit=true;}
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'enemy',i:1},{side:'ally',i:0}];
  nextTurn(preview,x.game,b);
  assert(machine.hp<before);
  assert.equal(b.log.filter(line=>line.includes('引き受けた')).length,1);
});
test('device mode and pending selected repair survive fresh battle storage',()=>{
  const x=candidate('machinist'),b=testBattle(x),deploy=equip(x,'A01'),over=equip(x,'A08'),repair=equip(x,'A07');
  cast(x,b,deploy,0);cast(x,b,over,0);
  open(b,x);
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(x.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:repair,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const resumed=reload.run.battle,before=resumed.allies[0].machine.hp;
  assert.equal(resumed.allies[0].machine.industry,true);
  resolvePending(preview,reload.game,resumed,true);
  assert(resumed.allies[0].machine.hp>before);
  assert.equal(resumed.pending,null);
});
