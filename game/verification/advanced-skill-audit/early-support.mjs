import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, availableJobs, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, battleStats, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp, battleRewards } from '../../js/battle.js';
import { ownedBlessing } from '../../js/job-combat.js';
import { makeEncounter } from '../../js/encounter.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) => [key, file.endsWith('.json') ? readJson(file) : readCsv(file).rows]));
const data = buildGameData({ ...raw, worldEnemyRedesign: readJson('world_enemy_redesign.json') });
const jobs = ['paladin', 'shrine_maiden'];
const rounds = 96;
const round = n => Math.round(n * 10) / 10;

function setup(job, level=8, star=2, count=1, enemyType='neutral', gen=1, enhance=0, kind=undefined) {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.facilities.temple = 2;
  changeJob(data, game, 0, job);
  const member = game.party[0];
  member.combatRulesGeneration = gen;
  const weapon = kind ?? { paladin:'hammer', shrine_maiden:'fan', white_mage:'staff' }[job];
  const gear = [...data.equipment.values()].find(d => d.kind === weapon && d.slot === 'weapon' && d.star === star && !d.unique && !d.crafted
    && canEquip(data, member, 'weapon', makeGear(game,d.id)).ok);
  if (!gear) throw Error(weapon + star);
  member.equip.weapon = makeGear(game, gear.id);
  member.equip.weapon.enh=enhance;
  // Use the starting armor (no synthesis, high rarity, or affixes).
  for(const m of game.party){m.lv=level; m.hp=maxHp(data,m); m.mp=maxMp(data,m);}
  const enemies = Array.from({length:count},() => ({
    ...makeEnemy(data, 'goblin',{lv:1}), skillProfile:null,
    hp: enemyType==='cleanup'?70:10000, maxHp: enemyType==='cleanup'?70:10000, def:star===3?100:50, res:star===3?100:50, spd:0,
    weak:enemyType==='lightWeak'?['light']:[], strongWeak:[], resist:enemyType==='lightResist'?['light']:[],
    immune:[], evasion:enemyType==='evade'?.25:0, statuses:{}, tactics:null, status:null, magicRate:0,
  }));
  const b=createBattle(data,game,{enemies,seed:1});b.round=1;b.combatRulesGeneration=gen;
  return {game,member,b};
}
function teach(c,id,level=1,actor=0){
  const m=c.game.party[actor],s=data.skills.get(id);
  m.learned.push(id);(m.skillLevels??={})[id]=level;
  equipSkill(data,m,s.id);
}
function use(c,id,target=0,seed=1,extra={},actor=0,correct=true){
  c.b.turn={side:'ally',i:actor,bleedProcessed:true};c.b.queue=[{side:'ally',i:1}];c.b.rng=seed>>>0;
  setPending(c.b,id?{type:'skill',skillId:id,target,...extra}:{type:'attack',target},{});
  return resolvePending(data,c.game,c.b,correct);
}
function prerequisites(list, demands) {
  const levels=new Map();
  const request=(id,level)=>{
    if((levels.get(id)??0)>=level)return;
    const skill=data.skills.get(id);for(const pre of skill.effect.prerequisites??[])request(pre.id,pre.level);
    levels.set(id,level);
  };
  for(const [id,level] of demands)request(id,level);
  let ap=0;for(const [id,level] of levels){const s=data.skills.get(id);ap+=s.apToLearn+(s.effect.levels??[]).slice(0,level-1).reduce((n,x)=>n+x.ap,0);}
  return {ap,levels};
}
function nextEnemy(c,seed,magic,target=1,sweep=false){
  Object.assign(c.b.enemies[0],{str:160,mag:160,magicRate:Number(magic),mp:500,maxMp:500,skillProfile:null,boss:sweep,pattern:sweep?'sweep':undefined});
  if(sweep)c.b.round=data.balance.boss_patterns?.sweep_every??3;
  c.b.enemies[0].statuses.taunt={actor:target,turns:5};
  c.b.rng=seed>>>0;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:5}];c.b.turn=null;c.b.pending=null;
  const initial=c.game.party.reduce((n,m)=>n+m.hp,0);nextTurn(data,c.game,c.b);
  return initial-c.game.party.reduce((n,m)=>n+m.hp,0);
}
function dmg(c,id,seed,{blessed=false,spend=false}={}){
  if(blessed){teach(c,'paladin_A02');use(c,'paladin_A02',0);c.member.mp=maxMp(data,c.member);}
  if (id)teach(c,id.id,id.level);
  const h=c.b.enemies.reduce((n,e)=>n+e.hp,0);
  c.member.mp=Math.max(20,Math.floor(maxMp(data,c.member)*.65));
  const mp=c.member.mp;
  use(c,id?.id,0,seed,{consumeBlessing:spend});
  return [h-c.b.enemies.reduce((n,e)=>n+e.hp,0),mp-c.member.mp,c.b.enemies.filter(e=>e.hp<=0).length];
}
function avg(fn,n=rounds){
  const rows=Array.from({length:n},(_,i)=>fn(Math.imul(i+1,0x9E3779B1)));
  return rows[0].map((_,k)=>round(rows.reduce((sum,x)=>sum+x[k],0)/n));
}
function minimumUltimate(list) {
  const eligible=list.filter(x=>!x.isFinal&&!x.effect.optional_mastery);
  let best;
  for(let bits=0;bits<1<<eligible.length;bits++){
    let n=0,r=bits;while(r){r&=r-1;n++;}
    if(n!==10)continue;
    const p=prerequisites(list,eligible.filter((_,i)=>(bits>>i)&1).map(x=>[x.id,1]));
    if(!best||p.ap<best.ap)best=p;
  }
  return best;
}
const results={seededTrials:rounds, jobs:{}, context:{generation:data.combatRulebook.activeGeneration,enemyRevision:data.worldRoutes.encounterRevision}};
for (const job of process.argv.includes('--pressure-only') ? [] : jobs) {
  const list=jobSkills(data,job);
  const ultimate=list.find(x=>x.isFinal);
  const min=minimumUltimate(list);
  const p=setup(job);p.member.ap=min.ap+ultimate.apToLearn;
  for(const [id,l] of min.levels){learnSkill(data,p.member,id);for(let k=1;k<l;k++)upgradeSkill(data,p.member,id);}
  learnSkill(data,p.member,ultimate.id);equipSkill(data,p.member,ultimate.id);
  if(p.member.ap!==0) throw Error('AP proof failed ' + job);
  const stages=list.map(s=>({id:s.id,name:s.name,kind:s.kind,cost:s.cost,levels:Array.from({length:skillMaxLevel(s)},(_,i)=>{
    const l=i+1,c=setup(job),e=effectiveSkill(data,c.member,s,{level:l});
    const direct=s.isFinal?min.ap+s.apToLearn:prerequisites(list,[[s.id,l]]).ap;
    const mp=skillMp(data,c.member,e,{battle:c.b,actor:0});
    const late=setup(job,25,3);
    return {l,ap:direct,mp,mp25:skillMp(data,late.member,e,{battle:late.b,actor:0}),m:e.effect.m??null};
  })}));
  const attacks={};
  for(const [label,args] of Object.entries({early:[8,2,1,'neutral',1],late:[25,3,1,'neutral',1],lightWeak:[25,3,1,'lightWeak',1],lightResist:[25,3,1,'lightResist',1],evade25:[25,3,1,'evade',1],five:[25,3,5,'neutral',1],eightCleanup:[25,3,8,'cleanup',1],maxGear:[25,3,1,'neutral',1,8],legacy:[25,3,1,'neutral',0]})){
    attacks[label]={normal:avg(seed=>dmg(setup(job,...args),null,seed))};
    for(const s of list.filter(x=>x.kind==='attack')){
      attacks[label][s.id]=[];
      for(let level=1;level<=skillMaxLevel(s);level++)attacks[label][s.id].push(
        avg(seed=>dmg(setup(job,...args),{id:s.id,level},seed)),
      );
    }
  }
  const gauge=[];
  for(const carry of [0,60]){
    const t=setup(job);teach(t,ultimate.id);t.member.ultimateGauge=carry;
    const checks=[actionOptions(data,t.game,t.b,0).ultimate.reason];
    for(let i=0;i<6&&checks.at(-1);i++){use(t,null,0,i+1);checks.push(actionOptions(data,t.game,t.b,0).ultimate.reason);}
    gauge.push({carry,actions:checks.length-1,canCast:!checks.at(-1)});
  }
  results.jobs[job]={count:list.length,totalStages:stages.reduce((n,s)=>n+s.levels.length,0),ultimateAp:min.ap+ultimate.apToLearn,ultimatePrerequisiteAp:min.ap,stages,attacks,gauge};
}
const protection={};
for(const [name,job,id,setupId] of [
  ['blessing','paladin','paladin_A02'],['reflection','paladin','paladin_A03'],['wall','paladin','paladin_A07','paladin_A02'],
  ['grove','shrine_maiden','shrine_maiden_A07'],['guardianKagura','shrine_maiden','shrine_maiden_A05'],
]){
  protection[name]=[];
  for(const l of [1,skillMaxLevel(data.skills.get(id))]){
    const modes=[[false,false],[true,false],[false,true],[true,true]];
    protection[name].push({level:l,modes:modes.map(([magic,all])=>avg(seed=>{
      const a=setup(job,25,3),b=setup(job,25,3);teach(b,id,l);
      if(setupId){teach(b,setupId);use(b,setupId,0);}
      use(b,id,1);
      const shield=Object.values(b.b.allies[1].masterEffects).reduce((n,e)=>n+(e.shield??0),0);
      return [nextEnemy(a,seed,magic,1,all),nextEnemy(b,seed,magic,1,all),shield];
    },32))});
  }
}
results.protection=protection;
results.heals={};
for(const [id,job] of [['paladin_A08','paladin'],['shrine_maiden_A06','shrine_maiden'],['shrine_maiden_U01','shrine_maiden'],['white_mage_A01','white_mage']]){
  results.heals[id]=[];
  for(const l of [1,skillMaxLevel(data.skills.get(id))]){
    const c=setup(job,25,3);teach(c,id,l);c.member.ultimateGauge=100;
    for(const m of c.game.party)m.hp=1;
    const mp=c.member.mp;use(c,id,1);
    results.heals[id].push({level:l,total:c.game.party.reduce((n,m)=>n+m.hp-1,0),mp:mp-c.member.mp});
  }
}
results.mpOffering={};
for(const lv of [8,25]){
  results.mpOffering[lv]=[];
  for(const l of [1,2,3]){
    const modes=[];
    for(const damaged of [0,1,5]){
      const c=setup('shrine_maiden',lv,lv===8?2:3);teach(c,'shrine_maiden_A09',l);
      for(let i=1;i<=damaged;i++)c.game.party[i].mp=0;
      const before=c.game.party.map(m=>m.mp), menu=actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id==='shrine_maiden_A09').reason;
      const r=use(c,'shrine_maiden_A09',null);
      modes.push({damaged,spent:before[0]-c.member.mp,restored:c.game.party.slice(1).reduce((n,m,i)=>n+m.mp-before[i+1],0),menu,blocked:r.blocked??null});
    }
    results.mpOffering[lv].push({level:l,modes});
  }
}
const cured=setup('shrine_maiden');teach(cured,'shrine_maiden_A02');
const mp=cured.member.mp;
const menu=actionOptions(data,cured.game,cured.b,0).skills.find(x=>x.skill.id==='shrine_maiden_A02');
const r=use(cured,'shrine_maiden_A02',1);
results.cleanCure={spent:mp-cured.member.mp,menu:menu.reason,target:menu.allyTargetReasons?.[1]??null,blocked:r.blocked??null};
results.supportContext={};
for(const lv of [8,25]){
 const star=lv===8?2:3, contexts={};
 for(const [job, ids] of [['paladin',['paladin_A01','paladin_A02']],['shrine_maiden',['shrine_maiden_A01','shrine_maiden_A02']]]){
   const c=setup(job,lv,star);
   for(const id of ids){learnSkill(data,c.member,id);equipSkill(data,c.member,id);}
   contexts[job]={apAfterTwo:c.member.ap,capacity:usedCapacity(data,c.member)};
 }
 const m=setup('paladin',lv,star);
 const beforeChance=allyStatusChance(data,m.game,m.b,1,'poison',.32);
 teach(m,'paladin_A06',3);use(m,'paladin_A06',1);
 const afterChance=allyStatusChance(data,m.game,m.b,1,'poison',.32);
 const f=setup('shrine_maiden',lv,star);
 const baseChance=f.game.party.map((_,i)=>allyStatusChance(data,f.game,f.b,i,'poison',.32));
 teach(f,'shrine_maiden_A01',3);use(f,'shrine_maiden_A01',null);
 const buffChance=f.game.party.map((_,i)=>allyStatusChance(data,f.game,f.b,i,'poison',.32));
 const ap=setup('paladin',lv,star);
 for(const id of ['paladin_A02','paladin_A08'])teach(ap,id,3);
 ap.game.party[1].hp=1;use(ap,'paladin_A02',1);const blessing=ownedBlessing(ap.b,0,1)?.shield;
 use(ap,'paladin_A08',1);
 const healWithBlessing=ap.game.party[1].hp-1;
 const cuts=[];
 for(const l of [0,1,2,3]){
  const n=setup('paladin',lv,star);
  if(l)teach(n,'paladin_P05',l);
  cuts.push(skillMp(data,n.member,effectiveSkill(data,n.member,data.skills.get('paladin_A02')),{battle:n.b,actor:0}));
 }
 const aug=setup('shrine_maiden',lv,star);
 const noPassive=setup('shrine_maiden',lv,star);
 for(const t of [aug,noPassive]){teach(t,'shrine_maiden_A04',3);for(const m of t.game.party)m.hp=1;}
 teach(aug,'shrine_maiden_P03',3);
 const regen=[];
 for(const t of [noPassive,aug]){
  use(t,'shrine_maiden_A04',null);
  const before=t.game.party[1].hp;
  for(let i=0;i<2;i++)use(t,null,0,i+1,{},1);
  regen.push(t.game.party[1].hp-before);
 }
 results.supportContext[lv]={contexts,beforeChance,afterChance,baseChance,buffChance,blessing,healWithBlessing,cuts,regen};
}
results.openingAp={};
for(const key of ['01','02','03','04','10','05']){
 const n=data.worldRoutes.nodes.find(n=>n.key===key);
 const row=data.dungeonFloors.find(x=>x.dungeonId===n.id&&x.floor===1);
 const game=setup('paladin').game;
 const ap=Array.from({length:64},(_,i)=>{
   let seed=Math.imul(i+1,0x9e3779b1)>>>0;
   const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;};
   const enemies=makeEncounter(data,n.id,1,random,{season:i%2?'spring':'autumn',elites:false,rowOverride:row});
   const b=createBattle(data,game,{enemies,seed});
   return battleRewards(data,game,b,{dungeonId:n.id}).ap[0];
 });
 results.openingAp[key]={min:Math.min(...ap),max:Math.max(...ap),average:round(ap.reduce((n,x)=>n+x,0)/ap.length)};
}
const statusDemand={};
for(const e of data.monsters.values()){
  if(e.skillProfile?.version!==2)continue;
  for(const id of new Set(e.skillProfile.skills.flatMap(s=>s.ailments?.map(a=>a.id)??[])))statusDemand[id]=(statusDemand[id]??0)+1;
}
results.statusDemand=statusDemand;
results.liveEnemyPressure={};
for(const id of ['eq3_lamp_bug','m01_001']){
  results.liveEnemyPressure[id]=avg(seed=>{
    function fixtureLive(withDebuff){
      const c=setup('shrine_maiden');
      c.b.enemies[0]=makeEnemy(data,id,{lv:4,dungeonId:'map1_well'});
      // Preserve the real enemy's moves and stats; keep it alive so this
      // isolates the pressure reduction from the strike's ability to kill.
      c.b.enemies[0].hp=c.b.enemies[0].maxHp=10000;
      if(withDebuff){teach(c,'shrine_maiden_A08');use(c,'shrine_maiden_A08',0,seed);}
      const applied=Object.keys(c.b.enemies[0].masterDebuffs??{}).length>0;
      const h=c.game.party.reduce((n,m)=>n+m.hp,0);
      c.b.rng=seed>>>0;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:5}];
      nextTurn(data,c.game,c.b);
      return [h-c.game.party.reduce((n,m)=>n+m.hp,0),Number(applied)];
    }
    const before=fixtureLive(false),after=fixtureLive(true);
    return [before[0],after[0],after[1]*100];
  });
}
console.log(JSON.stringify(results,null,2));
