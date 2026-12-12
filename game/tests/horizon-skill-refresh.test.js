import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,attackProfile,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending,skillMp,targetKind} from '../js/battle.js';
import {equipFromStorage,makeGear,maxHp,maxMp} from '../js/character.js';
import {horizonAllowance} from '../js/horizon-skill-refresh.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={astrologer:16,beastmaster:17,merchant:14};
const newGame=data=>createNewGame(data,defaultPartySpecs(data));
const id=(job,suffix)=>`V2-${job}-${suffix}`;
function candidate(job){
  const game=newGame(preview), actor=0, member=game.party[actor];
  game.gold=30000;member.ap=500;member.lv=25; // Tests the purchasable path, not an income/progression estimate.
  const initialGold=game.gold,fee=goldJobUnlockFee(preview,job);
  assert(fee>0 && !game.unlockedJobs.includes(job));
  unlockJob(preview,game,job);
  assert.equal(game.gold,initialGold-fee);
  const price=jobChangeFee(preview,member,job);
  changeJob(preview,game,actor,job,{removeUids:jobWeightPlan(preview,member,job)?.removed.map(g=>g.uid)??[]});
  assert.equal(game.gold,initialGold-fee-price);
  assert.equal(member.job,job);
  changeWeapon({game,member},job==='beastmaster'?'whip_t1':job==='executioner'?'axe_t1':'sword_t1');
  member.mp=maxMp(preview,member);
  return {game,actor,member};
}
function changeWeapon(f,id){
  const gear=makeGear(f.game,id); f.game.storage.gear.push(gear);
  equipFromStorage(preview,f.game,f.member,'weapon',gear.uid);
}
function testBattle(f,count=1){
  return createBattle(preview,f.game,{enemies:Array.from({length:count},()=>({
    ...makeEnemy(preview,'slime'),hp:5000,maxHp:5000,evasion:0,
  })),seed:41,horizonMpBudget:horizonAllowance(preview,f.game)});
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
function cast(f,b,key,target=f.actor,element,resourceIndex){
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,element,resourceIndex},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,true);
  assert.equal(out.blocked,undefined);
}

test('fresh launch uses real paid changes and all 47 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,11);
  for(const [job,count] of Object.entries(jobs)){
    const f=candidate(job);
    const list=jobSkills(preview,job,f.member);
    assert.equal(list.length,count);
    for(const row of list){
      const another=candidate(job);
      const suffix=row.id.split('-').at(-1);
      if(row.isFinal){
        for(const k of ['A01','A03','P02'])learnSkill(preview,another.member,id(job,k));
        const charge=list.find(s=>s.effect.levels.length===4);
        if(!another.member.learned.includes(charge.id)) learnSkill(preview,another.member,charge.id);
        for(let i=0;i<4;i++)upgradeSkill(preview,another.member,charge.id);
      }
      equip(another,suffix,row.effect.levels.length+1);
    }
  }
  assert(!released.skills.has(id('merchant','U01')));
});

function learnUltimate(f){
  for(const k of ['A01','A03','P02'])learnSkill(preview,f.member,id(f.member.job,k));
  const upgrade=jobSkills(preview,f.member.job,f.member).find(s=>s.effect.levels.length===4);
  if(!f.member.learned.includes(upgrade.id))learnSkill(preview,f.member,upgrade.id);
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,upgrade.id);
  const key=equip(f,'U01'); f.member.ultimateGauge=100; return key;
}
test('single meteor is reserved once; acceleration consumes it without damaging the other enemy',()=>{
  const f=candidate('astrologer'), meteor=equip(f,'A01'), accelerate=equip(f,'A06'), b=testBattle(f,2);
  cast(f,b,meteor,1);
  assert.equal(b.horizonForecasts.length,1);
  assert.equal(b.enemies[1].hp,5000);
  open(b,f);assert.match(actionOptions(preview,f.game,b,0).skills.find(s=>s.skill.id===meteor).reason,/予約済み/);b.turn=null;
  cast(f,b,accelerate,0,undefined,0);
  assert.equal(b.horizonForecasts.length,0);
  assert.equal(b.enemies[0].hp,5000);assert(b.enemies[1].hp<5000);
});
test('heal reservation fires before only the chosen ally action; redirect changes a target not the snapshot',()=>{
  const f=candidate('astrologer'), heal=equip(f,'A04'), redirect=equip(f,'A07'), b=testBattle(f);
  f.game.party[1].hp=f.game.party[2].hp=10;
  cast(f,b,heal,1);const amount=b.horizonForecasts[0].snapshot;
  cast(f,b,redirect,2,undefined,0);
  assert.equal(b.horizonForecasts[0].target,2);assert.equal(b.horizonForecasts[0].snapshot,amount);
  b.queue=[{side:'ally',i:2}];nextTurn(preview,f.game,b);
  assert.equal(f.game.party[1].hp,10);assert(f.game.party[2].hp>10);assert.equal(b.horizonForecasts.length,0);
});
test('pet command requires companion; actual battle uses caster-scaled companion HP and awarded single pursuit',()=>{
  const f=candidate('beastmaster'), adopt=equip(f,'A01'), command=equip(f,'A04'), combo=equip(f,'A07'), b=testBattle(f);
  open(b,f);assert.match(actionOptions(preview,f.game,b,0).skills.find(s=>s.skill.id===command).reason,/相棒/);b.turn=null;
  equip(f,'P03');
  cast(f,b,adopt);assert.equal(b.allies[0].companion.hp,Math.floor(maxHp(preview,f.member)*.625));
  cast(f,b,command,0);assert(b.enemies[0].hp<5000);
  cast(f,b,combo,0);assert.equal(b.log.filter(s=>s.includes('相棒の追撃')).length,1);
});
test('merchant generation settles against one shared expedition budget and transfers debit only the actual recipient gain',()=>{
  const f=candidate('merchant'), gift=equip(f,'A01'), transfer=equip(f,'A02'), initial=horizonAllowance(preview,f.game);
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(f.game);
  startRun(preview,session,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:51});
  assert.equal(session.run.horizonMpBudget.initial,initial.initial);
  session.game.party[1].mp=0;
  startNextBattle(preview,session);
  const first=session.run.battle;
  cast({...f,game:session.game,member:session.game.party[0]},first,gift,1);
  const delivered=first.horizonMpBudget.spent;
  assert(delivered>0&&delivered<initial.initial);
  assert.equal(session.game.party[1].mp,delivered);
  session.endBattle();assert.equal(session.run.horizonMpBudget.spent,delivered);
  session.load();startNextBattle(preview,session);
  assert.equal(session.run.battle.horizonMpBudget.spent,delivered);
  const actor=session.game.party[0], before=actor.mp;
  session.game.party[1].mp=0;
  const fee=skillMp(preview,actor,preview.skills.get(transfer),{battle:session.run.battle,actor:0});
  cast({...f,game:session.game,member:actor},session.run.battle,transfer,1);
  assert.equal(session.run.battle.horizonMpBudget.spent,delivered);
  assert.equal(before-actor.mp, fee+session.game.party[1].mp);
});
test('real pending quiz consumes executioner preparation and applies the next weapon attack bonus',()=>{
  function run(prepared){
    const f=candidate('executioner'), attack=equip(f,'A01'), setup=equip(f,'A03'), b=testBattle(f);
    if(prepared){cast(f,b,setup);assert(b.allies[0].seaPrep);}
    b.rng=41;
    cast(f,b,attack,0);
    assert.equal(b.allies[0].seaPrep,undefined);assert.equal(b.voluntaryActor,undefined);
    return 5000-b.enemies[0].hp;
  }
  assert(run(true)>run(false));
});
test('budgeted generation drains only the last available MP and blocks another use even after reload',()=>{
  const f=candidate('merchant'), gift=equip(f,'A01'), b=testBattle(f);
  b.horizonMpBudget.spent=b.horizonMpBudget.initial-2;
  f.game.party[1].mp=0;
  cast(f,b,gift,1);
  assert.equal(f.game.party[1].mp,2);
  assert.equal(b.horizonMpBudget.spent,b.horizonMpBudget.initial);
  const reloaded=JSON.parse(JSON.stringify(b));
  open(reloaded,f);
  assert.match(actionOptions(preview,f.game,reloaded,0).skills.find(s=>s.skill.id===gift).reason,/生成枠/);
});
test('merchant ticket previews half cost and survives a zero-MP normal attack, then consumes once',()=>{
  const f=candidate('merchant'), ticket=equip(f,'A05'), attack=equip(f,'A06'), b=testBattle(f);
  const fee=()=>skillMp(preview,f.member,preview.skills.get(attack),{battle:b,actor:0});
  const original=fee();cast(f,b,ticket,0);
  assert.equal(fee(),Math.ceil(original*.5));
  open(b,f);setPending(b,{type:'attack',target:0},{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert(b.allies[0].horizonTicket);
  const before=f.member.mp, reduced=fee();cast(f,b,attack,0);
  assert.equal(f.member.mp,before-reduced);
  assert.equal(fee(),original);
});
test('all 25 active skills and 3 ultimate skills reach native turn resolution',()=>{
  let active=0,ultimate=0;
  for(const job of Object.keys(jobs)){
    for(const row of jobSkills(preview,job,candidate(job).member).filter(s=>s.kind!=='passive')){
      const f=candidate(job), key=row.isFinal?learnUltimate(f):equip(f,row.id.slice(-3));
      const b=testBattle(f,3),r=row.effect.rules?.horizon??{};
      if(r.accelerate||r.redirect){equip(f,'A01');cast(f,b,id(job,'A01'),0);}
      if(r.petHeal||r.petGuard||row.effect.rules?.requires_companion){
        equip(f,'A01');cast(f,b,id(job,'A01'),0);
        if(r.petHeal)b.allies[0].companion.hp-=1;
      }
      const target=r.redirect?1:r.target==='ally'?1:0;
      f.game.party[1].mp=0;f.game.party[1].hp=10;
      f.member.mp=maxMp(preview,f.member);
      const before=f.member.mp, fee=skillMp(preview,f.member,row,{battle:b,actor:0});
      cast(f,b,key,target,undefined,0);
      if(r.mp==='transfer')assert.equal(f.member.mp,before-fee-f.game.party[1].mp,key);
      else if(r.mp==='generate'&&r.target==='allies')assert.equal(f.member.mp,Math.min(maxMp(preview,f.member),before-fee+Math.floor(maxMp(preview,f.member)*r.rate)),key);
      else assert.equal(f.member.mp,before-fee,key);
      assert(b.log.some(line=>line.includes('の'+row.name+'！')),key);
      if(row.isFinal){assert.equal(f.member.ultimateGauge,0,key);ultimate++;}else active++;
    }
  }
  assert.deepEqual([active,ultimate],[25,3]);
});
test('next-round meteor resolves once before anybody receives a new action',()=>{
  const f=candidate('astrologer'), meteor=equip(f,'A01'), b=testBattle(f,2);
  b.round=1;cast(f,b,meteor,1);
  assert.equal(b.horizonForecasts[0].due,2);assert.equal(b.enemies[1].hp,5000);
  nextTurn(preview,f.game,b);
  assert.equal(b.round,2);assert.equal(b.horizonForecasts.length,0);
  assert.equal(b.enemies[0].hp,5000);assert(b.enemies[1].hp<5000);
});
test('companion guard takes only one real hit per round and can guard again in the next',()=>{
  const f=candidate('beastmaster'), pet=equip(f,'A01'), guard=equip(f,'A05'), b=testBattle(f,2);
  b.round=1;cast(f,b,pet);cast(f,b,guard,1);
  for(const foe of b.enemies){
    foe.skillProfile=null;foe.sureHit=true;foe.str=55;foe.mag=55;foe.magicRate=0;
    foe.statuses.taunt={actor:1,turns:3};foe.attackElement='blunt';
  }
  const charge=()=>{b.turn=null;b.queue=[{side:'enemy',i:0},{side:'enemy',i:1},{side:'ally',i:0}];nextTurn(preview,f.game,b);};
  const hp=f.game.party[1].hp;
  charge();assert.equal(b.log.filter(s=>s.includes('引き受けた')).length,1);
  assert(f.game.party[1].hp<hp);
  b.round=2;
  charge();assert.equal(b.log.filter(s=>s.includes('引き受けた')).length,2);
});
