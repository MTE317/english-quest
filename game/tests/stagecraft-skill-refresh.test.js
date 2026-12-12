import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,skillMp,battleStats,createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {makeGear,maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {stagecraftRoll} from '../js/stagecraft-skill-refresh.js';
import {GameSession} from '../js/save.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {MemoryStorage,readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const released=buildGameData(raw);
const jobs={puppeteer:16,jester:15,gambler:16};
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



function learnUltimate(f) {
  const list=jobSkills(preview,f.member.job,f.member);
  const base=[...list.filter(x=>!x.isFinal&&x.kind!=='passive').slice(0,2),list.find(x=>x.kind==='passive')];
  for (const x of base)learnSkill(preview,f.member,x.id);
  const grown=list.find(x=>x.effect.levels.length===4&&x.kind!=='passive');
  if(!f.member.learned.includes(grown.id))learnSkill(preview,f.member,grown.id);
  for(let i=0;i<4;i++)upgradeSkill(preview,f.member,grown.id);
}
function gun(f){
  const def=[...preview.equipment.values()].find(row=>row.kind==='gun'&&row.star===1);
  assert(def);f.member.equip.weapon=makeGear(f.game,def.id);
}
test('all 47 authored entries are bought and equipped at every native rank',()=>{
  assert.equal(preview.skillRefresh.version,12);
  for(const [job,n] of Object.entries(jobs)){
    const list=jobSkills(preview,job,candidate(job).member);
    assert.equal(list.length,n);
    for(const row of list){
      const f=candidate(job);
      if(row.isFinal)learnUltimate(f);
      equip(f,row.id.slice(-3),row.effect.levels.length+1);
    }
  }
  assert(!released.skills.has(id('puppeteer','A01')));
});

test('puppet attack is blocked until summoned; repair uses a wounded puppet and guards keep selected ally',()=>{
  const f=candidate('puppeteer'),b=testBattle(f);
  const keys=Object.fromEntries(['A01','A02','A03','A04','A05','P01'].map(suffix=>[suffix,equip(f,suffix)]));
  open(b,f);assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===keys.A02).reason,/人形/);b.turn=null;
  cast(f,b,keys.A01);const puppet=b.allies[0].puppet;
  assert.equal(puppet.maxHp,Math.floor(maxHp(preview,f.member)*.50*1.25));assert.equal(puppet.remaining,3);
  f.member.mp=maxMp(preview,f.member);cast(f,b,keys.A03);assert.equal(puppet.stance,'guard');
  f.member.mp=maxMp(preview,f.member);cast(f,b,keys.A04,1);
  assert.equal(puppet.stagecraftGuard.target,1);assert.equal(puppet.stagecraftGuard.remaining,3);
  puppet.hp=1;f.member.mp=maxMp(preview,f.member);cast(f,b,keys.A05);assert(puppet.hp>1 && puppet.hp<=puppet.maxHp);
});

test('Puppet ultimate restores existing chassis at EX100, refreshes life and gives 3-action power',()=>{
  const f=candidate('puppeteer'),b=testBattle(f);learnUltimate(f);
  const openKey=id('puppeteer','A01');equipSkill(preview,f.member,openKey);
  const ult=equip(f,'U01');cast(f,b,openKey);
  const p=b.allies[0].puppet;p.hp=1;f.member.ultimateGauge=100;f.member.mp=maxMp(preview,f.member);
  cast(f,b,ult);assert.equal(f.member.ultimateGauge,0);assert.equal(p.hp,p.maxHp);
  assert.equal(p.stagecraftEmpower.attack,.6);assert.equal(p.stagecraftEmpower.remaining,3);
});

test('Jester redirects own real decoy and consumes it exactly once after pending-save reload',()=>{
  const f=candidate('jester'),b=testBattle(f,2);
  const keys=Object.fromEntries(['A01','A03','A08','P01'].map(suffix=>[suffix,equip(f,suffix)]));
  cast(f,b,keys.A01);
  const a=b.allies[0];assert.equal(a.decoy.maxHp,Math.floor(maxHp(preview,f.member)*.40*1.25));
  f.member.mp=maxMp(preview,f.member);cast(f,b,keys.A03,1);assert.equal(a.decoy.target,1);
  f.member.mp=maxMp(preview,f.member);open(b,f);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  setPending(b,{type:'skill',skillId:keys.A08,target:0},{answerIndex:0});session.setBattle(b);
  const reload=new GameSession({storage});normalizeGame(preview,reload.game,reload.run);
  const resolved=reload.run.battle,hp=resolved.enemies.map(e=>e.hp);
  resolvePending(preview,reload.game,resolved,true);
  assert.equal(resolved.pending,null);assert(!resolved.allies[0].decoy);
  assert(resolved.enemies.every((e,i)=>e.hp<hp[i]));
});

test('gambler authoring keeps 65% cap and applies payout and insurance as a floor, not money gambling',()=>{
  const rule={chance:.50,win:2,fail:.5,cap:.65};
  assert.deepEqual(stagecraftRoll(rule,{luck:.10,added:.15,roll:()=>true}),{won:true,chance:.65,multiplier:2});
  assert.deepEqual(stagecraftRoll(rule,{luck:0,failureDamage:.20,insurance:.80,roll:()=>false}),{won:false,chance:.50,multiplier:.8});
  let failure=false;
  for(let seed=1;seed<=32&&!failure;seed++){
    const f=candidate('gambler');gun(f);
    const hit=equip(f,'A02'),ins=equip(f,'A03');equip(f,'P03');
    const b=testBattle(f);
    cast(f,b,ins);assert.equal(b.allies[0].stagecraftInsurance.floor,.80);
    f.member.mp=maxMp(preview,f.member);b.rng=(seed*0x9e3779b9)>>>0;
    const before=f.member.mp,paid=skillMp(preview,f.member,preview.skills.get(hit),{battle:b,actor:0});
    cast(f,b,hit,0);
    if(!b.allies[0].stagecraftLastLoss)continue;
    assert(!b.allies[0].stagecraftInsurance);
    assert.equal(f.member.mp,Math.min(maxMp(preview,f.member),before-paid+Math.ceil(maxMp(preview,f.member)*.02)));
    failure=true;
  }
  assert(failure,'at least one seeded risk loss must actually resolve through native battle');
});

test('active puppet absorbs only the first of two native enemy actions in one round',()=>{
  const f=candidate('puppeteer'),b=testBattle(f,2);
  f.member.lv=50;f.member.hp=maxHp(preview,f.member);f.member.mp=maxMp(preview,f.member);
  const summon=equip(f,'A01'),guard=equip(f,'A04');
  cast(f,b,summon);cast(f,b,guard,1);
  const p=b.allies[0].puppet;
  for(const enemy of b.enemies){
    delete enemy.skillProfile;enemy.tactics='';enemy.str=48;enemy.statuses.taunt={actor:1,turns:3,n:1};enemy.sureHit=true;
  }
  b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(preview,f.game,b);
  assert.equal(b.allies[0].normalCoverCount,1,JSON.stringify({log:b.log,b:b.enemies.map(e=>e.statuses),p}));assert(p.hp<p.maxHp);
  const after=p.hp;b.turn=null;
  b.queue=[{side:'enemy',i:1},{side:'ally',i:0}];
  nextTurn(preview,f.game,b);
  assert.equal(b.allies[0].normalCoverCount,1);assert.equal(p.hp,after);
});
