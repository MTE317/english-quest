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
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={gladiator:18,assassin:15,gunner:17,strategist:17};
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
test('all 67 tactics rows use actual temple/AP/equip entry points; released catalog remains unchanged',()=>{
  assert.equal(preview.skillRefresh.version,7);
  for(const [job,count] of Object.entries(jobs)){
    const f=candidate(job), list=jobSkills(preview,job,f.member);
    assert.equal(list.length,count);
    for(const row of list){
      const x=candidate(job);
      assert(!released.skills.has(row.id));
      if(row.isFinal) prepareUlt(x,list);
      equip(x,row.id.slice(-3),row.effect.levels.length+1);
    }
  }
});
test('Gladiator marks only the chosen target and gates a real shield',()=>{
  const f=candidate('gladiator'), b=testBattle(f,2);
  const mark=equip(f,'A01'), edge=equip(f,'A07'), shield=equip(f,'A09');
  open(b,f);
  assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===shield).reason,/盾/);
  assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===edge).reason,/標的/);
  setPending(b,{type:'skill',skillId:mark,target:1},{answerIndex:0});
  assert.notEqual(resolvePending(preview,f.game,b,true).blocked,true);
  assert.equal(b.allies[0].tacticsTarget.target,1);
  cast(f,b,edge,0);
  assert.equal(b.allies[0].tacticsTarget.edge,.1);
});
test('Assassin preparation is kept by a clean hit and consumed by a hit on a poisoned target',()=>{
  const f=candidate('assassin'),b=testBattle(f,2), aim=equip(f,'A03'), jab=equip(f,'A01');
  gear(f,'dagger');
  cast(f,b,aim,0);
  assert.equal(b.allies[0].masterEffects[aim+':tacticsStatusCrit'].tacticsStatusCrit,.20);
  cast(f,b,jab,0);
  assert(b.allies[0].masterEffects[aim+':tacticsStatusCrit']);
  b.enemies[1].statuses.poison={turns:3,n:1};
  cast(f,b,jab,1);
  assert.equal(b.allies[0].masterEffects[aim+':tacticsStatusCrit'],undefined);
});
test('Gunner aim clears after real gun skill, not a support turn; authored 3 hits divide total',()=>{
  const f=candidate('gunner'),b=testBattle(f), aim=equip(f,'A06'), shot=equip(f,'A08');
  gear(f,'gun');
  assert.equal(preview.skills.get(shot).effect.hits.reduce((a,c)=>a+c),1);
  cast(f,b,aim,0);
  assert.equal(b.allies[0].masterEffects[aim+':tacticsAim'].tacticsAim,.15);
  const hp=b.enemies[0].hp;
  cast(f,b,shot,0);
  assert(b.enemies[0].hp<hp);
  assert.equal(b.allies[0].masterEffects[aim+':tacticsAim'],undefined);
});
test('Strategist speed is queued for next round; commanded ally uses no extra English question',()=>{
  const f=candidate('strategist'),b=testBattle(f),speed=equip(f,'A03'),proxy=equip(f,'A04');
  cast(f,b,speed,1);
  assert.equal(b.allies[1].tacticsNextSpeed,.5);
  const before=b.enemies[0].hp;
  const weapon=[...preview.equipment.values()].find(e=>e.kind==='sword'&&e.star===1);
  f.game.party[1].equip.weapon=makeGear(f.game,weapon.id);
  cast(f,b,proxy,0,true,{sourceTarget:1,secondaryTarget:0});
  assert(b.enemies[0].hp<before);
  assert.equal(b.pending,null);
  assert.equal(b.allies[1].tacticsNextSpeed,.5);
});

test('all 36 active and four ultimate tactics skills run in the actual pending-question battle engine',()=>{
  for(const job of Object.keys(jobs)){
    const f=candidate(job), list=jobSkills(preview,job,f.member);
    for(const row of list.filter(s=>s.kind!=='passive')){
      const x=candidate(job), suffix=row.id.slice(-3), b=testBattle(x,2);
      if(row.isFinal) prepareUlt(x,list);
      const key=equip(x,suffix);
      gear(x,row.effect.weapons?.[0]??(job==='gunner'?'gun':job==='assassin'?'dagger':'sword'));
      const shield=[...preview.equipment.values()].find(e=>e.slot==='shield'&&e.star===1);
      if (row.effect.rules?.requires_shield) x.member.equip.offhand=makeGear(x.game,shield.id);
      if (row.effect.rules?.tactics_target_edges) cast(x,b,equip(x,'A01'),0);
      const weapon=[...preview.equipment.values()].find(e=>e.kind==='sword'&&e.star===1);
      x.game.party[1].equip.weapon=makeGear(x.game,weapon.id);
      cast(x,b,key,row.kind==='ally_buff'?1:0,true,row.effect.rules?.proxy_attack?{sourceTarget:1,secondaryTarget:0}:{});
      if(row.isFinal) assert.equal(x.member.ultimateGauge,0,key);
    }
  }
});

test('a pending tactics command round-trips through the current save without duplicating effects',()=>{
  const f=candidate('gunner'), b=testBattle(f), key=equip(f,'A06'), storage=new MemoryStorage();
  open(b,f);
  const session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const resumed=reload.run.battle;
  resolvePending(preview,reload.game,resumed,true);
  assert.equal(resumed.pending,null);
  const armed=Object.values(resumed.allies[0].masterEffects).filter(effect=>effect.tacticsAim);
  assert.equal(armed.length,1);
  assert.equal(armed[0].tacticsAim,.15);
});
