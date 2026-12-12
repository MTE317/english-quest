import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {GameSession} from '../js/save.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {MemoryStorage,readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,supportAdditionalSkillRefresh:undefined,disciplineSkillRefresh:undefined,arcanaSkillRefresh:undefined,horizonSkillRefresh:undefined});
const pinned=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,earlyAdditionalSkillRefresh:undefined,supportAdditionalSkillRefresh:undefined,disciplineSkillRefresh:undefined,arcanaSkillRefresh:undefined,horizonSkillRefresh:undefined});
const released=buildGameData(raw);
const jobs={paladin:16,berserker:15,samurai:16};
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
  assert.equal(opt?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,correct);
  assert.equal(out.blocked,undefined);
}

test('only fresh generation-three saves expose 47 new authored entries',()=>{
  assert.equal(preview.skillRefresh.version,3);
  assert.equal(pinned.skillRefresh.version,2);
  const old=newGame(pinned);
  for(const [job,n] of Object.entries(jobs)){
    assert.equal(released.skills.has(id(job,'A01')),false);
    assert.deepEqual(jobSkills(preview,job,old.party[0]).map(s=>s.id),jobSkills(pinned,job,old.party[0]).map(s=>s.id));
    const f=candidate(job);
    assert.equal(jobSkills(preview,job,f.member).length,n);
    assert(jobSkills(preview,job,f.member).every(s=>s.id.startsWith('V2-')&&s.skillRefreshVersion===3));
  }
  const before=structuredClone(old);
  normalizeGame(preview,old);
  assert.deepEqual(old,before);
  assert.throws(()=>normalizeGame(released,newGame(preview)),/試遊設定/);
});

test('Paladin purchases protection and renews a single shield without creating or transferring a second one',()=>{
  const f=candidate('paladin'), target=1;
  const base=equip(f,'A02'), renew=equip(f,'A05'), b=testBattle(f);
  cast(f,b,base,target);
  const original=b.allies[target].masterEffects.blessing;
  assert(original.shield>0);
  f.member.mp=maxMp(preview,f.member);
  open(b,f);
  const mp=f.member.mp;
  setPending(b,{type:'skill',skillId:renew,target:2},{answerIndex:0});
  resolvePending(preview,f.game,b,true);
  assert.equal(f.member.mp,mp);
  if(b.turn)b.turn=null;
  cast(f,b,renew,target);
  assert.equal(original,b.allies[target].masterEffects.blessing);
  assert(original.shield>0);
  assert.equal(original.remaining,3);
  assert(!b.allies[2].masterEffects.blessing);
});

test('Berserker loadout persists through a quiz reload and pays the debuffed STR boost once',()=>{
  const f=candidate('berserker'), key=equip(f,'A03',2),b=testBattle(f);
  open(b,f);
  const stats=battleStats(preview,f.game,b,f.actor);
  const oldMp=f.member.mp;
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  resolvePending(preview,reload.game,reload.run.battle,true);
  const newStats=battleStats(preview,reload.game,reload.run.battle,f.actor);
  assert(newStats.str>stats.str&&newStats.def<stats.def);
  assert(reload.game.party[f.actor].mp<oldMp);
  assert.equal(reload.run.battle.allies[f.actor].masterEffects[key].remaining,3);
  assert.equal(reload.run.battle.pending,null);
});

test('Samurai switches a timed stance, gaining and then expiring a shared-counter guard',()=>{
  const f=candidate('samurai'), atk=equip(f,'A01'), guard=equip(f,'A02'),b=testBattle(f);
  cast(f,b,atk);
  assert.equal(b.allies[f.actor].stance.weaponDamage,.2);
  f.member.mp=maxMp(preview,f.member);
  cast(f,b,guard);
  assert.equal(b.allies[f.actor].stance.mode,'guard');
  assert.equal(b.allies[f.actor].stance.counter.m,.4);
  assert.equal(b.allies[f.actor].stance.remaining,3);
  for(const ttl of [2,1,undefined]){
    open(b,f);
    setPending(b,{type:'redesignGuard'},null);resolvePending(preview,f.game,b,true);
    assert.equal(b.allies[f.actor].stance?.remaining,ttl);
  }
});

test('all 47 skills can be bought and equipped through ordinary AP gates at every authored rank',()=>{
  for(const row of raw.earlyAdditionalSkillRefresh.skills){
    const [,job,suffix]=row.id.split('-');
    const f=candidate(job);
    if(suffix.startsWith('U')){
      for(const k of ['A01','A02','P01'])learnSkill(preview,f.member,id(job,k));
      for(let i=0;i<4;i++)upgradeSkill(preview,f.member,id(job,'A01'));
    }
    equip(f,suffix,row.levels.length+1);
    assert((suffix.startsWith('U')?[f.member.loadout.ultimate]:
      suffix.startsWith('P')?f.member.loadout.passives:f.member.loadout.actions).includes(row.id));
  }
});

test('all three authored ultimates use EX100, with only their new class-specific targets/effects',()=>{
  for(const job of Object.keys(jobs)){
    const f=candidate(job);
    for(const k of ['A01','A02','P01'])learnSkill(preview,f.member,id(job,k));
    for(let i=0;i<4;i++)upgradeSkill(preview,f.member,id(job,'A01'));
    const key=equip(f,'U01');
    f.member.ultimateGauge=100;
    const b=testBattle(f,2);
    if(job==='samurai'){
      equipSkill(preview,f.member,id(job,'A02'));
      cast(f,b,id(job,'A02'));
      f.member.ultimateGauge=100;
    }
    open(b,f);
    assert.equal(actionOptions(preview,f.game,b,f.actor).ultimate?.reason,'');
    const pre=f.member.mp;
    setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});
    assert.equal(resolvePending(preview,f.game,b,true).blocked,undefined);
    assert.equal(f.member.ultimateGauge,0);
    assert.equal(f.member.mp,pre);
    if(job==='paladin')assert(b.allies.every(a=>a.masterEffects.blessing?.breakHeal===.15));
    if(job==='berserker'){
      const self=b.allies[f.actor].masterEffects[key];
      assert.deepEqual(self.values,{str:.25,cut:-.2});
      assert.equal(self.weaponDamage,.8);
      assert(b.enemies.every(e=>e.hp===5000));
    }
    if(job==='samurai'){
      assert(b.enemies[0].hp<5000 && b.enemies[1].hp===5000);
      assert(b.allies.every(a=>a.masterEffects[key]?.values.cut===.4));
    }
  }
});
