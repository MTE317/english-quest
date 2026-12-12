import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,battleMaxHp,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {makeGear,maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {GameSession} from '../js/save.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {MemoryStorage,readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={hexer:16,druid:19,cook:16};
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
function cast(f,b,key,target=f.actor,correct=true){
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,correct);
  assert.equal(out.blocked,undefined);
}


test('fresh generation-nine enables all 51 skills with ordinary unlock, job change and AP/equip',()=>{
  assert.equal(preview.skillRefresh.version,9);
  assert(!released.skills.has(id('druid','A01')));
  for(const [job,count] of Object.entries(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    assert.equal(list.length,count);
    for(const row of list){
      const f=candidate(job);
      if(row.isFinal){
        const base=[...list.filter(x=>!x.isFinal&&x.kind!=='passive').slice(0,2),list.find(x=>x.kind==='passive')];
        for(const x of base)learnSkill(preview,f.member,x.id);
        const grow=base.find(x=>x.effect.levels.length===4);
        for(let i=0;i<4;i++)upgradeSkill(preview,f.member,grow.id);
      }
      equip(f,row.id.split('-').at(-1),row.effect.levels.length+1);
    }
  }
});

test('curse mark applies no instant damage; elapsed enemy action clock deals dark MAG damage',()=>{
  const f=candidate('hexer'),b=testBattle(f),mark=equip(f,'A01'),hp=b.enemies[0].hp;
  cast(f,b,mark,0);
  assert.equal(b.enemies[0].hp,hp);
  assert.equal(b.enemies[0].gardenMarks[0].remaining,3);
  for(let i=2;i>=0;i--){
    b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    nextTurn(preview,f.game,b);
    assert.equal(b.enemies[0].gardenMarks[0]?.remaining,i||undefined);
    b.turn=null;
  }
  assert(b.enemies[0].hp<hp);
});

test('druid seeded target grows only after actual healing, then retains progress on reload',()=>{
  const f=candidate('druid'), b=testBattle(f),key=equip(f,'A01');
  const target=f.game.party[1];
  target.hp=1;
  cast(f,b,key,1);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const after=reload.run.battle;
  after.queue=[{side:'ally',i:1}];nextTurn(preview,reload.game,after);
  setPending(after,{type:'redesignGuard'},null);resolvePending(preview,reload.game,after,true);
  assert(reload.game.party[1].hp>1);assert.equal(after.allies[1].masterEffects[key].regen.seed.count,1);
  reload.game.party[1].hp=maxHp(preview,reload.game.party[1]);
  after.queue=[{side:'ally',i:1}];nextTurn(preview,reload.game,after);
  setPending(after,{type:'redesignGuard'},null);resolvePending(preview,reload.game,after,true);
  assert.equal(after.allies[1].masterEffects[key].regen.seed.count,1);
});

test('prep only boosts next dish, while max HP buff does not mint current HP',()=>{
  const f=candidate('cook'),b=testBattle(f),prep=equip(f,'A01'),hpBuff=equip(f,'A08'),meal=equip(f,'A03');
  const hp=f.game.party[1].hp;
  cast(f,b,prep);f.member.mp=maxMp(preview,f.member);
  cast(f,b,hpBuff);
  assert.equal(f.game.party[1].hp,hp);
  assert.equal(battleMaxHp(preview,f.game,b,1),Math.floor(hp*1.28));
  assert(!b.allies[0].masterEffects.gardenMealPrep);
  f.member.mp=maxMp(preview,f.member);cast(f,b,meal);
  assert.equal(b.allies[1].masterEffects[meal].values.str,.2);
});

test('cook reservation survives pending anti-duplication and resolves once on the next round',()=>{
  const f=candidate('cook'),b=testBattle(f),key=equip(f,'A09');
  b.round=1;
  f.game.party[1].hp=1;
  cast(f,b,key);
  assert.equal(f.game.party[1].hp,1);
  assert.equal(b.gardenMealQueue.length,1);
  f.member.mp=maxMp(preview,f.member);
  open(b,f);
  assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===key).reason,/予約済み/);
  b.turn=null;b.queue=[];nextTurn(preview,f.game,b);
  assert.equal(b.gardenMealQueue.length,0);
  assert(f.game.party[1].hp>1);
});

test('Cultivate recognizes and strengthens another job’s existing regeneration',()=>{
  const f=candidate('druid'), b=testBattle(f), key=equip(f,'A04');
  f.game.party[1].hp=1;
  b.allies[1].masterEffects.fromCleric={source:2,skillId:'white-mage-fixture',remaining:3,grantedClock:0,regen:{trigger:'end',amount:10}};
  cast(f,b,key,1);
  b.queue=[{side:'ally',i:1}];nextTurn(preview,f.game,b);
  setPending(b,{type:'redesignGuard'},null);resolvePending(preview,f.game,b,true);
  assert.equal(f.game.party[1].hp,14);
});
