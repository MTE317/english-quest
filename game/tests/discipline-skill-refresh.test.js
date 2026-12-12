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
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,arcanaSkillRefresh:{}});
const released=buildGameData(raw);
const jobs={dark_knight:17,warrior_monk:16,ninja:15,dragoon:16};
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

test('fresh launch uses real paid changes and all 64 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,5);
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
  assert(!released.skills.has(id('dragoon','U01')));
});

test('Dark Knight self percentage healing uses max HP and never heals the chosen ally',()=>{
  const f=candidate('dark_knight'), key=equip(f,'A06'), b=testBattle(f);
  f.member.hp=Math.ceil(maxHp(preview,f.member)/2);
  const before=f.member.hp, other=f.game.party[1].hp;
  cast(f,b,key,0);
  assert.equal(f.member.hp-before,Math.round(maxHp(preview,f.member)*.10));
  assert.equal(f.game.party[1].hp,other);
});

test('Warrior Monk MND healing is self-targeted and grants one-action cut only on successful recoveries',()=>{
  const f=candidate('warrior_monk'), heal=equip(f,'A01'), passive=equip(f,'P03'), b=testBattle(f);
  f.member.hp=Math.ceil(maxHp(preview,f.member)/2);const hp=f.member.hp;
  cast(f,b,heal);
  assert(f.member.hp>hp);
  assert.equal(b.allies[0].masterEffects.disciplineHealCut?.values.cut,.10);
  assert.equal(b.allies[0].masterEffects.disciplineHealCut?.remaining,1);
});

test('Ninja creates explicit-use clones and survives pending-question reload without duplicate resource creation',()=>{
  const f=candidate('ninja'), clone=equip(f,'A01',3), guard=equip(f,'A02'), b=testBattle(f);
  open(b,f);
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:clone,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const resumed=reload.run.battle;
  resolvePending(preview,reload.game,resumed,true);
  assert.equal(resumed.allies[0].clones.length,2);
  assert(resumed.allies[0].clones.every(c=>c.explicitDefense&&c.remaining===3));
  assert.equal(resumed.pending,null);
  cast({actor:0,game:reload.game},resumed,guard);
  assert.equal(resumed.allies[0].clones.length,2);
  assert.equal(resumed.allies[0].substitute.consumeOnHit,true);
});

function spear(f){
  const def=[...preview.equipment.values()].find(row=>row.kind==='spear'&&row.star===1);
  assert(def);
  f.member.equip.weapon=makeGear(f.game,def.id);
}
test('Dragoon spends MP once, lands next turn, and records landing healing',()=>{
  const f=candidate('dragoon');
  spear(f);
  const jump=equip(f,'A02');equip(f,'P01');
  const b=testBattle(f), enemyHp=b.enemies[0].hp, mp=f.member.mp;
  f.member.hp=Math.floor(maxHp(preview,f.member)/2);
  const hp=f.member.hp;
  cast(f,b,jump,0);
  assert(b.allies[0].jump);
  assert.equal(b.enemies[0].hp,enemyHp);
  assert(f.member.mp<mp);
  const paid=f.member.mp;
  open(b,f);
  const landing=actionOptions(preview,f.game,b,0).landing;
  assert.equal(landing?.type,'landing');
  setPending(b,landing,{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert.equal(f.member.mp,paid);
  assert(f.member.hp>hp);
  assert(b.enemies[0].hp<enemyHp);
});

test('Dragoon ultimate spends EX only at preparation then actually lands',()=>{
  const f=candidate('dragoon');
  spear(f);
  for(const k of ['A01','A02','P02'])learnSkill(preview,f.member,id('dragoon',k));
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,id('dragoon','A01'));
  const key=equip(f,'U01'), b=testBattle(f);
  f.member.ultimateGauge=100;
  const hp=b.enemies[0].hp;
  cast(f,b,key,0);
  assert.equal(f.member.ultimateGauge,0);
  assert.equal(b.enemies[0].hp,hp);
  open(b,f);
  const landing=actionOptions(preview,f.game,b,0).landing;
  assert.equal(landing?.type,'landing');
  setPending(b,landing,{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert.equal(f.member.ultimateGauge,0);
  assert(b.enemies[0].hp<hp);
  assert.equal(b.allies[0].masterEffects[key].values.cut,.30);
});

test('Offering Spear heals only the eligible lowest ally percentage, excluding curse',()=>{
  const f=candidate('warrior_monk');spear(f);
  const hit=equip(f,'A09'),b=testBattle(f);
  f.game.party[1].hp=1;b.allies[1].statuses.curse={turns:9,n:1};
  f.game.party[2].hp=5;
  f.game.party[3].hp=Math.floor(maxHp(preview,f.game.party[3])*.5);
  const other=f.game.party[3].hp;
  cast(f,b,hit,0);
  assert.equal(f.game.party[1].hp,1);
  assert(f.game.party[2].hp>5);
  assert.equal(f.game.party[3].hp,other);
});

test('Monk ultimate spends EX100 and protects living allies based on RES',()=>{
  const f=candidate('warrior_monk');spear(f);
  for(const k of ['A01','A02','P02'])learnSkill(preview,f.member,id('warrior_monk',k));
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,id('warrior_monk','A01'));
  const key=equip(f,'U01'),b=testBattle(f);
  f.member.ultimateGauge=100;f.game.party[1].hp=0;
  cast(f,b,key,0);
  assert.equal(f.member.ultimateGauge,0);
  assert(b.allies[0].masterEffects[key].shield>0);
  assert.equal(b.allies[1].masterEffects[key],undefined);
  assert(b.allies[2].masterEffects[key].shield>0);
});
