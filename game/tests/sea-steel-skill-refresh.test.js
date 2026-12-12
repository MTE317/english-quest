import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,attackProfile,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending,skillMp,targetKind} from '../js/battle.js';
import {equipFromStorage,makeGear,maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={executioner:16,pirate:16,spellblade:18};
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
  changeWeapon({game,member},job==='executioner'?'axe_t1':'sword_t1');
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
function cast(f,b,key,target=f.actor,element){
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,element},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,true);
  assert.equal(out.blocked,undefined);
}

test('fresh launch uses real paid changes and all 50 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,8);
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
  assert(!released.skills.has(id('spellblade','U01')));
});

function learnUltimate(f){
  for(const k of ['A01','A03','P02'])learnSkill(preview,f.member,id(f.member.job,k));
  const upgrade=jobSkills(preview,f.member.job,f.member).find(s=>s.effect.levels.length===4);
  if(!f.member.learned.includes(upgrade.id))learnSkill(preview,f.member,upgrade.id);
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,upgrade.id);
  const key=equip(f,'U01'); f.member.ultimateGauge=100; return key;
}
test('executioner HP thresholds change matched hits; kill reaction is once and nonrecursive',()=>{
  function strike(hp){
    const f=candidate('executioner'), key=equip(f,'A07'), b=testBattle(f);
    b.enemies[0].hp=hp;
    cast(f,b,key,0);
    return hp-b.enemies[0].hp;
  }
  const [full,half,low]=[5000,2500,1500].map(strike);
  assert(full<half&&half<low);
  const f=candidate('executioner'), key=equip(f,'A08'), b=testBattle(f,3);
  b.enemies[0].hp=1;b.enemies[1].hp=1;
  cast(f,b,key,0);
  assert.deepEqual(b.enemies.map(x=>x.hp),[0,0,5000]);
  assert.equal(b.log.filter(x=>x.includes('断ち継ぐ追撃')).length,1);
});
test('executioner bleed followup requires prior bleed and does not multiply with targets',()=>{
  const f=candidate('executioner'), key=equip(f,'A04'), b=testBattle(f,4);equip(f,'P06');
  b.enemies[0].statuses.bleed={turns:3,actor:1};
  b.enemies[1].statuses.bleed={turns:3,actor:1};
  open(b,f);
  setPending(b,{type:'skill',skillId:key,target:0,targets:[0,1]},{answerIndex:0});
  resolvePending(preview,f.game,b,true);
  assert.equal(b.log.filter(x=>x.includes('血の追撃')).length,1);
  assert(b.enemies[2].hp===5000&&b.enemies[3].hp===5000);
});
test('pirate first-round command installs only weapon damage and may not pay MP in round two',()=>{
  const f=candidate('pirate'), key=equip(f,'A02'), b=testBattle(f);
  cast(f,b,key);
  assert.equal(b.allies[1].masterEffects[key].weaponDamage,.2);
  assert.equal(b.allies[1].masterEffects[key].remaining,1);
  b.round=2;open(b,f);
  const mp=f.member.mp;
  assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===key).reason,/初巡/);
  setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert.equal(f.member.mp,mp);
});
test('spellblade keeps dedicated attribute replacement, fixed C50 thirds, and release consumes the rune only after hit',()=>{
  const f=candidate('spellblade'), fire=equip(f,'A01'), released=equip(f,'A07'), b=testBattle(f);
  equip(f,'P05',3);cast(f,b,fire);
  assert.equal(b.allies[0].weaponEnchant.remaining,5);
  const profile=key=>attackProfile(preview,f.member,b.allies[0],b.enemies[0],preview.skills.get(key),false,undefined,
    {mode:'split',equipmentElements:'C50'});
  assert.deepEqual(profile(released).elements,['fire']);
  const tri=profile(id('spellblade','A09'));
  assert.equal(tri.elementShares.get('slash'),.5);
  for(const el of ['fire','ice','thunder'])assert.equal(tri.elementShares.get(el),1/6);
  cast(f,b,released,0);
  assert.equal(b.allies[0].weaponEnchant,undefined);
  assert(b.enemies[0].hp<5000);
  open(b,f);assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===released).reason,/属性付与/);
});
test('spellblade ultimate consumes EX100 and benefits from an active rune without changing or consuming it',()=>{
  const f=candidate('spellblade'), ultimate=learnUltimate(f), b=testBattle(f);
  equipSkill(preview,f.member,id('spellblade','A01'));
  cast(f,b,id('spellblade','A01'));
  cast(f,b,ultimate,0);
  assert.equal(f.member.ultimateGauge,0);
  assert.equal(b.allies[0].weaponEnchant.element,'fire');
  assert(b.enemies[0].hp<5000);
});
test('each of the 27 active skills and three ultimates executes once on an eligible native turn',()=>{
  let active=0,ultimate=0;
  for(const job of Object.keys(jobs)){
    for(const row of jobSkills(preview,job,candidate(job).member).filter(s=>s.kind!=='passive')){
      const f=candidate(job), key=row.isFinal?learnUltimate(f):equip(f,row.id.slice(-3));
      const b=testBattle(f,4);
      if(row.effect.weapons?.includes('gun')&&row.effect.weapons.length===1)changeWeapon(f,'gun_t1');
      if(row.effect.rules?.enchant_guard||row.effect.rules?.sea_release_enchant){
        equip(f,'A01');cast(f,b,id(job,'A01'));
      }
      b.enemies[0].buffs.str=[.2,3];
      f.member.mp=maxMp(preview,f.member);
      const mp=f.member.mp,fee=skillMp(preview,f.member,row,{battle:b,actor:0});
      cast(f,b,key,0);
      assert.equal(f.member.mp,mp-fee,key);
      assert(b.log.some(line=>line.includes('の'+row.name+'！')),key);
      if(row.isFinal){assert.equal(f.member.ultimateGauge,0,key);ultimate++;}else active++;
    }
  }
  assert.deepEqual([active,ultimate],[27,3]);
});
