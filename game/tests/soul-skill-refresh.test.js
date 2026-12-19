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
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,horizonSkillRefresh:undefined});
const released=buildGameData(raw);
const jobs={ascetic:18,bounty_hunter:14,necromancer:17};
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

test('49 authored rows work with actual unlock, mixed AP, max ranks and equipped slots',()=>{
  assert.equal(preview.skillRefresh.version,10);
  for(const [job,count] of Object.entries(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    assert.equal(list.length,count);
    for(const row of list){
      const x=candidate(job);
      assert(!released.skills.has(row.id));
      if (row.isFinal) prepareUlt(x,list);
      equip(x,row.id.slice(-3),row.effect.levels.length+1);
    }
  }
});
test('all 27 active skills and three ultimates run through the native pending-question machinery',()=>{
  for(const job of Object.keys(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    for(const row of list.filter(s=>s.kind!=='passive')){
      const x=candidate(job), b=testBattle(x,3);
      if(row.isFinal) prepareUlt(x,list);
      const skill=equip(x,row.id.slice(-3));
      if (row.effect.weapons?.length) gear(x,row.effect.weapons[0]);
      if (row.effect.rules?.soul_cost?.require) b.allies[0].soul=3;
      if (row.effect.rules?.soul_bounty_party_accuracy) cast(x,b,equip(x,'A01'),0);
      if (row.kind==='heal') x.member.hp=1;
      if (row.kind==='cure') b.allies[0].statuses.poison={turns:3,n:1};
      cast(x,b,skill,0,true,row.effect.select_targets?{targets:[0,1,2]}:{});
      if(row.isFinal) assert.equal(x.member.ultimateGauge,0,skill);
    }
  }
});
test('Ascetic percentage healing is separate from MND and own poison is treatable',()=>{
  const x=candidate('ascetic'), b=testBattle(x), heal=equip(x,'A01'), poison=equip(x,'A09'), cure=equip(x,'A05');
  x.member.hp=1;
  cast(x,b,heal,0);
  assert.equal(x.member.hp-1,Math.round(maxHp(preview,x.member)*.08));
  assert.equal(b.allies[0].soulPrevious,'heal');
  cast(x,b,poison,0);
  assert(b.allies[0].statuses.poison);
  assert(b.allies[0].masterEffects[poison+':qigong'].qigongDamage>0);
  // 強い自己毒を次の行動開始まで生存できるHPに戻して解除。
  x.member.hp=maxHp(preview,x.member);
  cast(x,b,cure,0);
  assert(!b.allies[0].statuses.poison);
});
test('Bounty effects are target-limited and aiming expires on another action',()=>{
  const x=candidate('bounty_hunter'), b=testBattle(x,2), mark=equip(x,'A01'), aim=equip(x,'A05'), party=equip(x,'A07');
  cast(x,b,mark,1);
  assert.deepEqual(b.allies[0].soulMark,{target:1,turns:3});
  cast(x,b,party,0);
  assert.equal(b.allies[1].masterEffects[party].soulAccuracy.target,1);
  cast(x,b,aim,0);
  assert.equal(b.allies[0].soulAim,1.8);
  cast(x,b,mark,0);
  assert.equal(b.allies[0].soulAim,undefined);
});
test('Necromancer earns and spends real soul, ghost follows once, and boss doom is detected before answering',()=>{
  const x=candidate('necromancer'), b=testBattle(x,2), lamp=equip(x,'A01'), summon=equip(x,'A02'), doom=equip(x,'A10');
  open(b,x);
  assert.match(actionOptions(preview,x.game,b,0).skills.find(y=>y.skill.id===summon).reason,/魂/);
  cast(x,b,lamp,0);assert.equal(b.allies[0].soul,1);
  cast(x,b,summon,0);assert.equal(b.allies[0].soul,0);
  assert(b.allies[0].soulGhost);
  cast(x,b,lamp,0);assert.equal(b.allies[0].soul,1);
  assert.equal(b.log.filter(row=>String(row).includes('亡霊の追撃')).length,1);
  b.enemies[1].boss=true;
  open(b,x);
  assert.match(actionOptions(preview,x.game,b,0).skills.find(y=>y.skill.id===doom).targetReasons[1],/ボス/);
  const mp=x.member.mp, clock=b.actionClock;
  setPending(b,{type:'skill',skillId:doom,target:1},{answerIndex:0});
  assert.match(resolvePending(preview,x.game,b,true).blocked,/ボス/);
  assert.equal(x.member.mp,mp);assert.equal(b.actionClock,clock);
});
test('Gladiator designated-target outgoing damage survives actual per-hit recomputation',()=>{
  const x=candidate('gladiator'), b=testBattle(x,2);
  const hit=equip(x,'A02');equip(x,'P01');
  const clean=structuredClone(b), trial=structuredClone(b);
  trial.allies[0].tacticsTarget={target:0,turns:3,targetOpportunities:true,clock:0,damage:0};
  const a=structuredClone(x), c=structuredClone(x);
  cast(a,clean,hit,0);
  cast(c,trial,hit,0);
  assert(trial.enemies[0].hp<clean.enemies[0].hp);
});

test('soul counts and a pending paid summon round-trip through the fresh preview save exactly once',()=>{
  const f=candidate('necromancer'),b=testBattle(f),lamp=equip(f,'A01'),summon=equip(f,'A02');
  cast(f,b,lamp,0); assert.equal(b.allies[0].soul,1);
  open(b,f); const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:summon,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const resumed=reload.run.battle;
  resolvePending(preview,reload.game,resumed,true);
  assert.equal(resumed.pending,null);
  assert.equal(resumed.allies[0].soul,0);
  assert.equal(resumed.allies[0].soulGhost.turns,3);
});

test('Gunner aim changes paid shot results after the UI turn is cleared',()=>{
  const f=candidate('gunner');gear(f,'gun');
  const shot=equip(f,'A01'), b=testBattle(f);
  b.enemies[0].evasion=.60;
  const counters=[0,0];
  for(let seed=1;seed<=32;seed++) for(let i=0;i<2;i++){
    const a=structuredClone(f), arena=structuredClone(b);
    arena.rng=(seed*315647489)>>>0;
    if(i) arena.allies[0].masterEffects={aim:{remaining:1,untilDirect:true,tacticsAim:.15}};
    cast(a,arena,shot,0);
    if(arena.enemies[0].hp<b.enemies[0].hp) counters[i]++;
    if(i) assert.equal(arena.allies[0].masterEffects?.aim,undefined);
  }
  assert(counters[1]>counters[0],counters);
});

test('Strategist actually improves next voluntary attack and separate healing, once each',()=>{
  const f=candidate('strategist'), b=testBattle(f), order=equip(f,'A01'), decisive=equip(f,'A09');
  const ally=f.game.party[1];
  changeJob(preview,f.game,1,'white_mage',{removeUids:jobWeightPlan(preview,ally,'white_mage')?.removed.map(g=>g.uid)??[]});
  ally.ap=500;
  const healer={game:f.game,actor:1,member:ally};
  const heal=jobSkills(preview,'white_mage',ally).find(s=>s.kind==='heal'&&s.effect.tgt!=='self');
  assert(heal);
  const healId=equip(healer,heal.id.slice(-3));
  cast(f,b,order,1);
  const raw=structuredClone(b), instructed=structuredClone(b);
  delete raw.allies[1].masterEffects[order+':tacticsDamage'];
  for(const [state,i] of [[raw,0],[instructed,1]]) {
    const match=structuredClone(healer);
    open(state,match);
    setPending(state,{type:'attack',target:0},{answerIndex:0});
    resolvePending(preview,match.game,state,true);
    if(i) assert.equal(state.allies[1].masterEffects[order+':tacticsDamage'],undefined);
  }
  assert(instructed.enemies[0].hp<raw.enemies[0].hp);
  cast(f,b,decisive,1);
  f.game.party[2].hp=1;
  const plain=structuredClone(b), buffed=structuredClone(b);
  delete plain.allies[1].masterEffects[decisive+':tacticsDecisive'];
  const no=structuredClone(healer), yes=structuredClone(healer);
  cast(no,plain,healId,2);cast(yes,buffed,healId,2);
  assert(yes.game.party[2].hp>no.game.party[2].hp);
  assert.equal(buffed.allies[1].masterEffects[decisive+':tacticsDecisive'],undefined);
});

test('Doom uses target opportunities and does not expire when another enemy acts',()=>{
  const f=candidate('necromancer'),b=testBattle(f,2), doom=equip(f,'A10');
  b.enemies[0].def=100;b.enemies[0].statusAffinity.doom='★';
  for(let i=0;i<12&&!b.enemies[0].statuses.doom;i++)cast(f,b,doom,0);
  assert.equal(b.enemies[0].statuses.doom.turns,3);
  const advance=enemy=>{
    b.turn=null;
    b.queue=[{side:'enemy',i:enemy},{side:'ally',i:f.actor}];
    nextTurn(preview,f.game,b);
  };
  advance(1);assert.equal(b.enemies[0].statuses.doom.turns,3);
  advance(0);assert.equal(b.enemies[0].statuses.doom.turns,2);
  advance(0);assert.equal(b.enemies[0].statuses.doom.turns,1);
  advance(0);assert.equal(b.enemies[0].hp,0);
  assert.equal(b.allies[0].soul??0,0);
});

test('a forced action does not consume a voluntary Gunner aim',()=>{
  const f=candidate('gunner'),b=testBattle(f), aim=equip(f,'A06'), shot=equip(f,'A01');
  gear(f,'gun');
  cast(f,b,aim,0);
  b.allies[0].statuses.charm={turns:1,n:1};
  b.queue=[{side:'ally',i:0},{side:'ally',i:1}];
  assert.deepEqual(nextTurn(preview,f.game,b),{side:'ally',i:1});
  assert(b.allies[0].masterEffects[aim+':tacticsAim']);
  b.turn=null;
  cast(f,b,shot,0);
  assert.equal(b.allies[0].masterEffects[aim+':tacticsAim'],undefined);
});
