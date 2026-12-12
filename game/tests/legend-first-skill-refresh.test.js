import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,attackProfile,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending,skillMp,targetKind} from '../js/battle.js';
import {equipFromStorage,makeGear,maxHp,maxMp} from '../js/character.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={hero:16,demon_lord:16,sword_saint:17};
const newGame=data=>createNewGame(data,defaultPartySpecs(data));
const id=(job,suffix)=>`V2-${job}-${suffix}`;
function candidate(job){
  const game=newGame(preview), actor=0, member=game.party[actor];
  game.gold=30000;member.ap=500;member.lv=25; // Tests the purchasable path, not an income/progression estimate.
  const initialGold=game.gold,fee=goldJobUnlockFee(preview,job);
  assert(fee===12000 && !game.unlockedJobs.includes(job));
  unlockJob(preview,game,job);
  assert.equal(game.gold,initialGold-fee);
  const price=jobChangeFee(preview,member,job);
  changeJob(preview,game,actor,job,{removeUids:jobWeightPlan(preview,member,job)?.removed.map(g=>g.uid)??[]});
  assert.equal(game.gold,initialGold-fee-price);
  assert.equal(member.job,job);
  changeWeapon({game,member},job==='demon_lord'?'tome_t1':'sword_t1');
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
function cast(f,b,key,target=f.actor,element,resourceIndex,targets){
  open(b,f);
  const opt=actionOptions(preview,f.game,b,f.actor).skills.find(x=>x.skill.id===key);
  assert.equal((opt??actionOptions(preview,f.game,b,f.actor).ultimate)?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,element,resourceIndex,targets},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,true);
  assert.equal(out.blocked,undefined);
}

test('fresh launch uses real paid changes and all 49 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,14);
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
  assert(!released.skills.has(id('hero','U01')));
});

function learnUltimate(f){
  for(const k of ['A01','A03','P02'])if(!f.member.learned.includes(id(f.member.job,k)))learnSkill(preview,f.member,id(f.member.job,k));
  const upgrade=jobSkills(preview,f.member.job,f.member).find(s=>s.effect.levels.length===4);
  if(!f.member.learned.includes(upgrade.id))learnSkill(preview,f.member,upgrade.id);
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,upgrade.id);
  const key=equip(f,'U01'); f.member.ultimateGauge=100; return key;
}
test('all 27 actives and three EX moves resolve through fresh pending questions',()=>{
  for(const job of Object.keys(jobs)) for(let i=1;i<=10;i++){
    const f=candidate(job),suffix=i===10?'U01':'A0'+i;
    const key=i===10?learnUltimate(f):equip(f,suffix),b=testBattle(f,4);
    let target=0;
    if(job==='hero'){
      if([2,3,7,9].includes(i))target=1;
      if([3,9,10].includes(i))f.game.party[1].hp=10;
      if(i===7)f.game.party[1].hp=0;
    }
    f.member.mp=Math.max(maxMp(preview,f.member),100);
    const before=f.member.mp;
    const mp=skillMp(preview,f.member,preview.skills.get(key),{battle:b,actor:0});
    cast(f,b,key,target,undefined,undefined,job==='hero'&&i===6?[0,2,3]:undefined);
    assert.equal(f.member.mp,before-mp,key);assert(b.log.some(l=>l.includes(preview.skills.get(key).name)),key);
    if(i===10)assert.equal(f.member.ultimateGauge,0,key);
    if(job==='hero'&&i===7)assert.equal(f.game.party[1].hp,Math.round(maxHp(preview,f.game.party[1])*.6));
  }
});
test('Hero counts only selected targets and EX heal starts after the single weapon hit',()=>{
  const f=candidate('hero'),b=testBattle(f,4),attack=equip(f,'A06'),ultimate=learnUltimate(f);
  cast(f,b,attack,0,undefined,undefined,[0,2,3]);
  assert.equal(b.enemies[1].hp,5000);
  assert([0,2,3].every(i=>b.enemies[i].hp<5000));
  const before=b.enemies.map(e=>e.hp);
  f.game.party[1].hp=1;
  cast(f,b,ultimate,1);
  assert(f.game.party[1].hp>1);
  assert(b.enemies[1].hp<before[1]);assert.equal(b.enemies[0].hp,before[0]);
});
test('demon form modifies MAG, post-discount surcharge, and expires after exactly three opportunities',()=>{
  const f=candidate('demon_lord'),b=testBattle(f),fire=equip(f,'A01'),ultimate=learnUltimate(f);
  equip(f,'P06');
  const base=skillMp(preview,f.member,preview.skills.get(fire),{battle:b,actor:0}),raw=battleStats(preview,f.game,b,0).mag;
  cast(f,b,ultimate);
  assert(battleStats(preview,f.game,b,0).mag>raw);
  assert(skillMp(preview,f.member,preview.skills.get(fire),{battle:b,actor:0})>base);
  for(let j=0;j<3;j++){assert(b.allies[0].legendForm);f.member.mp=100;cast(f,b,fire,0);}
  assert.equal(b.allies[0].legendForm,undefined);
  assert.equal(skillMp(preview,f.member,preview.skills.get(fire),{battle:b,actor:0}),base);
});
test('life drain clamps to native actual HP loss, and fear casts without doom against bosses',()=>{
  const f=candidate('demon_lord'),drain=equip(f,'A05'),fear=equip(f,'A06'),b=testBattle(f,2);
  f.member.hp=20;b.enemies[0].hp=15;b.enemies[1].boss=true;
  cast(f,b,drain,0);assert.equal(f.member.hp,23);
  cast(f,b,fear,1);assert(!b.enemies[1].statuses.doom);
});
test('weapon chain boosts repeated real skill, discount uses previous same ID, and break clears',()=>{
  const f=candidate('sword_saint'),a=equip(f,'A09'),prep=equip(f,'A04'),b=testBattle(f);
  equip(f,'P03');
  const plain=skillMp(preview,f.member,preview.skills.get(a),{battle:b,actor:0});
  cast(f,b,a,0);assert.equal(b.allies[0].legendChain.count,1);
  assert(skillMp(preview,f.member,preview.skills.get(a),{battle:b,actor:0})<plain);
  cast(f,b,a,0);assert.equal(b.allies[0].legendChain.count,2);
  cast(f,b,prep);assert(!b.allies[0].legendChain);assert(b.allies[0].legendPreparation);
  cast(f,b,a,0);assert(!b.allies[0].legendPreparation);
});
function enemyTurn(f,b,profile){
  b.enemies[0].skillProfile={version:2,skills:[profile]};b.enemies[0].mp=20;
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(preview,f.game,b);
}
const tap={id:'fixture',name:'検証攻撃',kind:'attack',basic:true,element:'blunt',magic:false,power:.2,weight:10,targets:'all',mp:0,cooldown:0};
test('magic wall is not consumed by an actual physical attack, and is consumed by actual magic',()=>{
  const f=candidate('demon_lord'),wall=equip(f,'A03'),b=testBattle(f);
  cast(f,b,wall,0);
  const shield=b.allies[0].masterEffects[wall].shield;
  enemyTurn(f,b,tap);assert.equal(b.allies[0].masterEffects[wall].shield,shield);
  enemyTurn(f,b,{...tap,element:'fire',magic:true});assert((b.allies[0].masterEffects[wall]?.shield??0)<shield);
});
test('prepared counter reacts once to native direct attacks without a follow-up question',()=>{
  const f=candidate('sword_saint'),counter=equip(f,'A02'),b=testBattle(f);
  cast(f,b,counter,0);
  enemyTurn(f,b,tap);assert(b.enemies[0].hp<5000);const hp=b.enemies[0].hp;
  assert.equal(b.pending,null);
  enemyTurn(f,b,tap);assert.equal(b.enemies[0].hp,hp);
});
test('guts shares the native once-per-battle survival slot',()=>{
  const f=candidate('hero'),b=testBattle(f);
  equip(f,'P04');f.member.hp=1;
  enemyTurn(f,b,tap);assert.equal(f.member.hp,Math.floor(maxHp(preview,f.member)*.1));
  const heavy={...tap,power:50,element:'fire',magic:true};
  // Only the Hero remains a legitimate target; the next lethal attack spends no second charge.
  for(const m of f.game.party.slice(1))m.hp=0;
  b.enemies[0].sureHit=true;
  enemyTurn(f,b,heavy);assert.equal(f.member.hp,0,JSON.stringify({log:b.log,enemy:b.enemies[0].skillProfile,ended:b.result}));assert.equal(b.result,'lose');
});
test('hero covers the selected ally only once per round, gains a weapon ticket, and stops after the third target action',()=>{
  const f=candidate('hero'),cover=equip(f,'A02'),weapon=equip(f,'A01'),b=testBattle(f);
  equip(f,'P03');
  cast(f,b,cover,1);
  const ally=f.game.party[1], before=ally.hp;
  const single={...tap,targets:1,magic:true,element:'fire'};
  b.enemies[0].statuses.taunt={actor:1,turns:3};b.enemies[0].sureHit=true;
  enemyTurn(f,b,single);
  assert.equal(ally.hp,before);
  assert.equal(b.allies[0].legendCoverTicket,.3,JSON.stringify({log:b.log,cover:b.allies[0].masterCover}));
  enemyTurn(f,b,single);assert(ally.hp<before);
  cast(f,b,weapon,0);assert.equal(b.allies[0].legendCoverTicket,undefined);
  for(let n=0;n<3;n++){
    b.turn={side:'ally',i:1,bleedProcessed:true};
    setPending(b,{type:'attack',target:0},{answerIndex:0});resolvePending(preview,f.game,b,true);
  }
  assert(!b.allies[0].masterCover);
});
test('weapon C50 shares and dark-only passive respect native element parts',()=>{
  const h=candidate('hero'),heroSkill=preview.skills.get(equip(h,'A01')),battle=testBattle(h);
  assert.deepEqual(Object.fromEntries(attackProfile(preview,h.member,battle.allies[0],battle.enemies[0],heroSkill).elementShares),
    {slash:.5,light:.5});
  const damage=(withPassive,immune)=>{
    const f=candidate('demon_lord'),b=testBattle(f),key=equip(f,'A01');
    b.enemies[0].weak=[];b.enemies[0].resist=[];b.enemies[0].immune=[immune];
    if(withPassive)equip(f,'P01');
    cast(f,b,key,0);
    return 5000-b.enemies[0].hp;
  };
  assert.equal(damage(true,'dark'),damage(false,'dark'));
  assert(damage(true,'fire')>damage(false,'fire'));
});
