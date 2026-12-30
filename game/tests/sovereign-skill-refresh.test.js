import {catalog} from '../js/f2-data.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,attackProfile,battleStats,createBattle,makeEnemy,skillAffinityTargets,nextTurn,resolvePending,setPending,skillMp,targetKind} from '../js/battle.js';
import {equipFromStorage,makeGear,maxHp,maxMp} from '../js/character.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {capacity,changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={sage:19,saint:17,overlord:17};
const newGame=data=>createNewGame(data,defaultPartySpecs(data));
const id=(job,suffix)=>`V2-${job}-${suffix}`;
function candidate(job){
  const game=newGame(preview), actor=0, member=game.party[actor];
  game.gold=30000;member.ap=3000;member.lv=25; // Tests the purchasable path, not an income/progression estimate.
  const initialGold=game.gold,fee=goldJobUnlockFee(preview,job);
  assert(fee===12000 && !game.unlockedJobs.includes(job));
  unlockJob(preview,game,job);
  assert.equal(game.gold,initialGold-fee);
  const price=jobChangeFee(preview,member,job);
  changeJob(preview,game,actor,job,{removeUids:jobWeightPlan(preview,member,job)?.removed.map(g=>g.uid)??[]});
  assert.equal(game.gold,initialGold-fee-price);
  assert.equal(member.job,job);
  changeWeapon({game,member},job==='overlord'?'axe_t1':'tome_t1');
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

import {readFileSync} from 'node:fs';
test('the public game loads all 895 skills and applies the refreshed rules to a new party', async () => {
  const published = await loadLiveData();
  const design=readFileSync(new URL('../../docs/design/ap-progression/skill-ap-ledger.csv',import.meta.url),'utf8').trim().split(/\r?\n/)
    .slice(1).map(row=>row.split(',',1)[0]).filter(id=>id!=='V2-common-P01');
  const actual=[...published.skills.keys()].filter(id=>id.startsWith('V2-'));
  assert.equal(published.skillRefresh.version,15);
  assert.equal(published.skillRefresh.jobs.size,50);
  assert.equal(design.length,849);
  assert.equal(new Set(design).size,849);
  // 旧台帳の共通版を除いた849件に、今回の黒魔道士版を加える。
  assert.deepEqual(actual.sort(),[...design, 'V2-black_mage-P10', ...Object.keys(catalog).filter(id=>catalog[id].extra)].sort());
  assert.equal(released.skillRefresh,undefined);
  const thief = newGame(published).party.find(member => member.job === 'thief');
  assert.deepEqual(capacity(published, thief), { actions: 15, passives: 15 });
  assert(jobSkills(published, 'thief', thief).some(skill => skill.id === 'V2-thief-A01'));

  const existing = newGame(released);
  assert.throws(()=>normalizeGame(published, existing),/新しい探索方式/);
  const historical = await loadLiveData({legacySkillFixtures:true});
  normalizeGame(historical, existing);
  const existingThief = existing.party.find(member => member.job === 'thief');
  assert.deepEqual(capacity(historical, existingThief), { actions: 10, passives: 10 });
  assert(jobSkills(historical, 'thief', existingThief).some(skill => skill.id === 'thief_A02'));
  for(const [job,n] of Object.entries(jobs)){
    const f=candidate(job), skills=jobSkills(published,job,f.member);
    assert.equal(actual.filter(x=>x.startsWith('V2-'+job+'-')).length,n);
    assert(skills.some(s=>s.id===id(job,'A01')));
  }
});
test('native Sage picker refuses missing input, then records an explicitly chosen spell and different composite',()=>{
  const f=candidate('sage'),b=testBattle(f),first=equip(f,'A01'),second=equip(f,'A04');
  open(b,f);
  const mp=f.member.mp;
  const missing={type:'skill',skillId:first,target:0};
  setPending(b,missing,{answerIndex:0});
  const result=resolvePending(preview,f.game,b,true);
  assert(result.blocked);
  assert.equal(f.member.mp,mp);
  b.turn=null;
  cast(f,b,first,0,'fire');
  assert.deepEqual(b.allies[0].sovereignLastMagic,['fire']);
  const hp=b.enemies[0].hp;
  cast(f,b,second,0,'ice');
  assert.deepEqual(b.allies[0].sovereignLastMagic,['fire','ice']);
  assert(b.enemies[0].hp<hp);
});
test('Saint pays real MP to restore a defeated ally using the authored revival fraction',()=>{
  const f=candidate('saint'),b=testBattle(f),s=equip(f,'A06');
  const target=f.game.party[1];
  target.hp=0; const mp=f.member.mp; const maximum=maxHp(preview,target);
  cast(f,b,s,1);
  assert.equal(target.hp,Math.round(maximum*.50));
  assert.equal(b.allies[1].f2Cut,.30);
  assert(f.member.mp<mp);
});
test('fresh launch uses real paid changes and all 53 new skills accept AP and equipment',()=>{
  assert.equal(preview.skillRefresh.version,15);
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
  assert(!released.skills.has(id('sage','U01')));
});


test('Overlord opens a native fire and weapon blend against selected targets only',()=>{
  const f=candidate('overlord'),b=testBattle(f,5),move=equip(f,'A06');
  cast(f,b,move,0,undefined,undefined,[0,2,3,4]);
  assert.equal(b.enemies[1].hp,5000);
  assert([0,2,3,4].every(i=>b.enemies[i].hp<5000));
});
test('exclusive shared ward triggers on a real direct fatal attack without an extra question',()=>{
  const f=candidate('saint'),b=testBattle(f), ward=equip(f,'A07');
  cast(f,b,ward,0);
  cast(f,b,ward,1);
  f.member.hp=1;
  f.game.party[1].hp=1;
  b.enemies[0].skillProfile={version:2,skills:[{id:'fixture',name:'検証攻撃',kind:'attack',basic:true,
    element:'blunt',magic:false,power:10,weight:10,targets:'all',mp:0,cooldown:0}]};
  b.enemies[0].mp=20;
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(preview,f.game,b);
  assert(b.sovereignWardUsed);
  assert.equal(f.member.hp,Math.max(1,Math.floor(maxHp(preview,f.member)*.10)));
  assert.equal(f.game.party[1].hp,0);
  assert.equal(b.pending,null);
});

test('native Sage quiz preserves selected element and resolves exactly once after reload',()=>{
  const f=candidate('sage'),b=testBattle(f),first=equip(f,'A01');
  open(b,f);
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:first,target:0,element:'water'},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const current=reload.run.battle, before=reload.game.party[0].mp;
  assert.equal(current.pending.action.element,'water');
  resolvePending(preview,reload.game,current,true);
  assert.deepEqual(current.allies[0].sovereignLastMagic,['water']);
  assert.equal(current.pending,null);
  assert(reload.game.party[0].mp<before);
  assert(current.enemies[0].hp<5000);
});


test('Sage split-affinity preview withholds partial knowledge and never presents largest single weakness',()=>{
  const f=candidate('sage'), b=testBattle(f), first=equip(f,'A01'), pair=equip(f,'A04');
  cast(f,b,first,0,'fire');
  const enemy=b.enemies[0];enemy.strongWeak=['fire'];enemy.immune=['ice'];enemy.resist=[];enemy.weak=[];
  f.game.catalog.affinities={slime:{elements:['fire']}};
  const action={type:'skill',skillId:pair,target:0,element:'ice'};
  assert.equal(skillAffinityTargets(preview,f.game,b,0,action,[0]).size,0);
  f.game.catalog.affinities.slime.elements.push('ice');
  assert.equal(skillAffinityTargets(preview,f.game,b,0,action,[0]).size,0); // (2 + 0) / 2 = 1, not large weakness.
  enemy.immune=[];
  assert.equal(skillAffinityTargets(preview,f.game,b,0,action,[0]).get(0),'weak'); // (2 + 1) / 2 = 1.5.
});
