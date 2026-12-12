import assert from 'node:assert/strict';
import test from 'node:test';
import {actionOptions,allyElementMultiplier,allyStatusChance,battleStats,createBattle,elementMul,makeEnemy,nextTurn,resolvePending,setPending,skillMp} from '../js/battle.js';
import {maxHp,maxMp} from '../js/character.js';
import {buildGameData,GAME_FILES} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJob,equipSkill,jobChangeFee,jobSkills,jobWeightPlan,learnSkill,upgradeSkill} from '../js/growth.js';
import {GameSession} from '../js/save.js';
import {goldJobUnlockFee,unlockJob} from '../js/temple.js';
import {MemoryStorage,readCsv,readJson} from './helpers.js';

const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>[key,file.endsWith('.json')?readJson(file):readCsv(file).rows]));
const enabled={...raw.warriorSkillRefresh,enabled:true};
const preview=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,disciplineSkillRefresh:undefined,arcanaSkillRefresh:undefined,horizonSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled});
const pinned=buildGameData({...raw,sovereignSkillRefresh:undefined,industrySkillRefresh:undefined,stagecraftSkillRefresh:undefined,soulSkillRefresh:undefined,gardenSkillRefresh:undefined,seaSteelSkillRefresh:undefined,tacticsAdditionalSkillRefresh:undefined,disciplineSkillRefresh:undefined,arcanaSkillRefresh:undefined,legendFirstSkillRefresh:undefined,warriorSkillRefresh:enabled,supportAdditionalSkillRefresh:undefined,horizonSkillRefresh:undefined});
const released=buildGameData(raw);
const jobs={elementalist:21,shrine_maiden:19,dancer:16};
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
  member.lv=25;member.hp=maxHp(preview,member);member.mp=maxMp(preview,member);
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
  const opts=actionOptions(preview,f.game,b,f.actor);
  const opt=opts.skills.find(x=>x.skill.id===key)??opts.ultimate;
  assert.equal(opt?.reason,'',key);
  setPending(b,{type:'skill',skillId:key,target,element},{answerIndex:0});
  const out=resolvePending(preview,f.game,b,true);
  assert.equal(out.blocked,undefined,key);
  assert(b.log.some(x=>x.includes(opt.skill.name+"！")),key);
}

const rest=(f,b)=>{f.member.mp=maxMp(preview,f.member);b.turn=null;};
function enemyTurn(f,b,skill) {
  b.enemies[0].skillProfile={version:2,skills:[skill]};b.enemies[0].mp=20;
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(preview,f.game,b);
}
const basic={id:'test',name:'検証攻撃',kind:'attack',basic:true,element:'blunt',magic:false,power:.02,weight:10,targets:'all',mp:0,cooldown:0};
function unlockUltimate(f){
  for(const row of jobSkills(preview,f.member.job,f.member).filter(s=>!s.isFinal))learnSkill(preview,f.member,row.id);
}
test('fresh gen4 through ordinary temple, all 56 rows/every AP rank/loadout, and default off',()=>{
  assert.equal(preview.skillRefresh.version,4);assert.equal(pinned.skillRefresh.version,3);assert.equal(released.skillRefresh,undefined);
  for(const [job,n] of Object.entries(jobs)){
    const f=candidate(job),rows=jobSkills(preview,job,f.member);
    assert.equal(rows.length,n);assert(rows.every(r=>r.skillRefreshVersion===4&&!released.skills.has(r.id)));
    for(const row of rows){
      const one=candidate(job);
      if(row.isFinal)unlockUltimate(one);
      equip(one,row.id.slice(-3),row.effect.levels.length+1);
      assert((row.isFinal?[one.member.loadout.ultimate]:row.kind==='passive'?one.member.loadout.passives:one.member.loadout.actions).includes(row.id));
    }
  }
});
test('field buffs resistance and extends, erosion is elemental, release hits all and consumes field',()=>{
  const f=candidate('elementalist'),k=Object.fromEntries(['A01','A07','A08','A09','A10','P03'].map(x=>[x,equip(f,x)])),b=testBattle(f,2);
  const resist=allyElementMultiplier(preview,f.game,b,1,'wind',true);
  cast(f,b,k.A01);assert.equal(b.field.remaining,4);
  rest(f,b);cast(f,b,k.A07,null);
  assert(Math.abs(allyElementMultiplier(preview,f.game,b,1,'wind',true)-resist+.45)<1e-9);
  const affinity=elementMul(preview,b.enemies[0],'wind'), off=elementMul(preview,b.enemies[0],'water');
  for(let i=0;i<5&&!b.enemies[0].debuffs['support:eres:wind'];i++){rest(f,b);cast(f,b,k.A10,0,'wind');}
  assert.equal(elementMul(preview,b.enemies[0],'wind'),affinity+.2);assert.equal(elementMul(preview,b.enemies[0],'water'),off);
  rest(f,b);cast(f,b,k.A01);rest(f,b);cast(f,b,k.A08,null);
  assert.equal(b.field,undefined);assert(b.enemies.every(e=>e.hp<5000));
  rest(f,b);cast(f,b,k.A09,null);assert.deepEqual(preview.skills.get(k.A09).elements,['wind','earth','water']);
});
test('shrine cures, revives, and uses a magic-only barrier and one prevention charge',()=>{
  const f=candidate('shrine_maiden'),k=Object.fromEntries(['A02','A07','A09','A10','A12','P04'].map(x=>[x,equip(f,x)])),b=testBattle(f);
  const t=1,m=f.game.party[t];for(const p of f.game.party){p.lv=20;p.hp=maxHp(preview,p);}
  assert(allyStatusChance(preview,f.game,b,0,'poison',1)<allyStatusChance(preview,f.game,b,t,'poison',1));
  b.allies[t].statuses.poison={turns:3};b.allies[t].statuses.doom={turns:5};
  cast(f,b,k.A02,t);assert(!b.allies[t].statuses.poison);assert(b.allies[t].statuses.doom);
  rest(f,b);cast(f,b,k.A12,t);assert(!b.allies[t].statuses.doom);
  m.hp=0;rest(f,b);cast(f,b,k.A09,t);assert.equal(m.hp,Math.round(maxHp(preview,m)*.35));
  rest(f,b);cast(f,b,k.A07,null);const shield=b.allies[t].masterEffects[k.A07].shield;
  enemyTurn(f,b,basic);assert.equal(b.allies[t].masterEffects[k.A07].shield,shield);
  enemyTurn(f,b,{...basic,element:'water',magic:true});assert((b.allies[t].masterEffects[k.A07]?.shield??0)<shield);
  rest(f,b);cast(f,b,k.A10,t);enemyTurn(f,b,{...basic,ailments:[{id:'poison',rate:1}]});
  assert(!b.allies[t].statuses.poison);assert(!b.allies[t].masterEffects[k.A10]);
});
test('dance finishing and damage ticket use native successive-action state',()=>{
  const f=candidate('dancer'),speed=equip(f,'A05'),finish=equip(f,'A09'),order=equip(f,'A06'),b=testBattle(f);
  assert.match(actionOptions(preview,f.game,b,0).skills.find(x=>x.skill.id===finish).reason,/直前/);
  cast(f,b,speed,null);rest(f,b);cast(f,b,finish,null);
  assert.equal(b.allies[1].masterEffects[finish].values.spd,.2);assert.equal(b.allies[0].supportLastDance,undefined);
  rest(f,b);cast(f,b,speed,null);rest(f,b);cast(f,b,order,1);
  assert.equal(b.allies[1].masterEffects[order].nextDamage.rate,.4);
  b.turn={side:'ally',i:1,bleedProcessed:true};
  setPending(b,{type:'attack',target:0},{answerIndex:0});resolvePending(preview,f.game,b,true);
  assert(!b.allies[1].masterEffects[order]);
});
test('every authored active and ultimate executes at an eligible native turn',()=>{
  for(const job of Object.keys(jobs))for(const row of jobSkills(preview,job,candidate(job).member).filter(s=>s.kind!=='passive')){
    const f=candidate(job),s=row.id.slice(-3);
    if(row.isFinal)unlockUltimate(f);
    const key=equip(f,s),b=testBattle(f,2);
    const t=1,m=f.game.party[t];m.lv=20;m.hp=maxHp(preview,m);
    const r=row.effect.rules.support_refresh;
    if(r.previousDance){b.allies[0].supportLastDance='V2-dancer-A05';b.allies[0].supportDanceGroup='speed';}
    if(r.fieldResist||r.releaseField)b.field={element:'wind',source:0,rate:.2,remaining:3,partOnly:true};
    if(r.cure){b.allies[t].statuses.poison={turns:3};b.allies[t].statuses.doom={turns:4};}
    if(row.kind==='revive')m.hp=0;
    if(row.kind==='heal')m.hp-=35;
    if(row.isFinal)f.member.ultimateGauge=100;
    const target=row.effect.tgt==='self'?0:row.effect.tgt==='all'?null:['attack','status','debuff'].includes(row.kind)?0:t;
    const opt=row.effect.rules.choose_element?.[0];
    cast(f,b,key,target,opt);
    if(row.isFinal)assert.equal(f.member.ultimateGauge,0);
  }
});
test('a fresh generation-four save resumes a pending tech and keeps ordinary MP settlement',()=>{
  const f=candidate('elementalist'),key=equip(f,'A01'),b=testBattle(f);
  open(b,f);
  setPending(b,{type:'skill',skillId:key,target:0},{answerIndex:0});
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(f.game);session.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});session.setBattle(b);
  const loaded=new GameSession({storage});normalizeGame(preview,loaded.game,loaded.run);
  const fee=skillMp(preview,f.member,preview.skills.get(key),{battle:b,actor:0}),resume=loaded.run.battle;
  assert.equal(loaded.game.skillRefreshVersion,4);
  assert.equal(resolvePending(preview,loaded.game,resume,true).blocked,undefined);
  assert.equal(resume.field.element,'wind');assert.equal(resume.pending,null);
  assert.equal(loaded.game.party[0].mp,f.member.mp-fee);
});
