import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending,skillMp,targetKind} from '../js/battle.js';
import {maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={witch:18,apothecary:18,onmyoji:19,summoner:17};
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
function cast(f,b,key,target=f.actor,element){
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,element},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,true);
  assert.equal(out.blocked,undefined);
}

test('fresh launch uses real paid changes and all 72 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,6);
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
  assert(!released.skills.has(id('summoner','U01')));
});

function learnUltimate(f){
  for(const k of ['A01','A03','P02'])learnSkill(preview,f.member,id(f.member.job,k));
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,id(f.member.job,'A01'));
  const key=equip(f,'U01'); f.member.ultimateGauge=100; return key;
}
test('witch contract reacts to magic once and command spends one use',()=>{
  const f=candidate('witch'), summon=equip(f,'A02'), ice=equip(f,'A01'), command=equip(f,'A05');
  const b=testBattle(f,2), a=b.allies[f.actor];
  open(b,f);assert.match(actionOptions(preview,f.game,b,f.actor).skills.find(e=>e.skill.id===command).reason,/使い魔/);b.turn=null;
  cast(f,b,summon);assert.deepEqual([a.familiar.uses,a.familiar.remaining],[3,3]);
  cast(f,b,ice,0); assert.equal(b.enemies[1].hp,5000);assert.deepEqual([a.familiar.uses,a.familiar.remaining],[2,2]);
  cast(f,b,command,0);assert.deepEqual([a.familiar.uses,a.familiar.remaining],[1,1]);
  open(b,f);setPending(b,{type:'attack',target:0},{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert.equal(a.familiar,undefined);assert.equal(b.log.filter(x=>x.includes('使い魔の追撃')).length,1);
});
test('witch ultimate creates enhanced familiar without attacking and costs EX100',()=>{
  const f=candidate('witch'), key=learnUltimate(f), b=testBattle(f,2);
  cast(f,b,key);
  assert.deepEqual(b.allies[0].familiar.elements,['ice','dark']);
  assert.equal(b.allies[0].familiar.damage,.4);assert.equal(f.member.ultimateGauge,0);assert.equal(b.enemies[0].hp,5000);
});
test('apothecary cures eligible statuses and cannot amplify the same poison twice or pay MP for wrong target',()=>{
  const f=candidate('apothecary'), cure=equip(f,'A02'), amp=equip(f,'A10'), b=testBattle(f,2);
  b.allies[1].statuses={poison:{turns:3},toxic:{turns:3},blind:{turns:3}};
  cast(f,b,cure,1);assert.deepEqual(Object.keys(b.allies[1].statuses),['blind']);
  b.enemies[0].statuses.poison={turns:3,potency:1};
  open(b,f);const mp=f.member.mp;
  setPending(b,{type:'skill',skillId:amp,target:1},{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert.equal(f.member.mp,mp);
  cast(f,b,amp,0);assert.equal(b.enemies[0].statuses.poison.potency,1.3);
  open(b,f);assert.match(actionOptions(preview,f.game,b,0).skills.find(e=>e.skill.id===amp).reason,/増幅/);
});
test('onmyoji opposite polarity improves the chosen next attack; resistance affects authored elements only',()=>{
  function run(prior){
    const f=candidate('onmyoji'), early=equip(f,prior), cycle=equip(f,'A07');equip(f,'P05');
    const b=testBattle(f,2);for(const e of b.enemies){e.weak=[];e.resist=[];e.immune=[];}
    cast(f,b,early,0);
    assert.equal(allyElementMultiplier(preview,f.game,b,0,'light'),.8);
    assert.equal(allyElementMultiplier(preview,f.game,b,0,'ice'),1);
    cast(f,b,cycle,1,'dark');return 5000-b.enemies[1].hp;
  }
  assert(run('A01')>run('A02'));
});
test('summoner preparation and overcast improve damage and charge the correct MP',()=>{
  function run(prep,overcast){
    const f=candidate('summoner'), ready=equip(f,'A06'), fire=equip(f,'A02');
    equip(f,'P03');if(overcast)equip(f,'P06');
    const b=testBattle(f);if(prep)cast(f,b,ready);
    const mp=f.member.mp, fee=skillMp(preview,f.member,preview.skills.get(fire),{battle:b,actor:0});
    cast(f,b,fire,0);assert.equal(f.member.mp,mp-fee);assert.equal(b.allies[0].arcanaPrep,undefined);
    return {damage:5000-b.enemies[0].hp,fee};
  }
  const plain=run(false,false), overcast=run(false,true), prepared=run(true,false);
  assert.equal(overcast.fee,plain.fee+Math.ceil(plain.fee*.4));assert(overcast.damage>plain.damage);assert(prepared.damage>plain.damage);
});
test('summoner ultimate chooses attack, barrier, or heal and charges only EX',()=>{
  for(const element of ['fire','earth','water']){
    const f=candidate('summoner'), key=learnUltimate(f), b=testBattle(f,2), mp=f.member.mp;f.game.party[1].hp=10;
    assert.equal(targetKind(preview,{type:'skill',skillId:key,element},f.member,b),element==='fire'?'enemies':'allies');
    cast(f,b,key,0,element);assert.equal(f.member.ultimateGauge,0);assert.equal(f.member.mp,mp);
    assert.equal(b.enemies.some(e=>e.hp<5000),element==='fire');
    assert.equal((b.allies[1].masterEffects?.[key]?.shield??0)>0,element==='earth');
    assert.equal(f.game.party[1].hp>10,element==='water');
  }
});
