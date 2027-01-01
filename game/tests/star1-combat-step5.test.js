import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty,seededRng,runFloorRow} from '../js/dungeon.js';
import {worldDataForRun} from '../js/world-journey.js';
import {makeEncounter} from '../js/encounter.js';
import {catalogEnemyProfiles,enemyAffinityGroups} from '../js/monster-catalog-details.js';
import {elementMul} from '../js/battle.js';
import {learnMonsterElements} from '../js/monster-knowledge.js';
import {applyLevelRelativeStar1PlaytestBalance,LEVEL_RELATIVE_PLAYTEST_REVISION} from '../js/level-relative-playtest-balance.js';

const data=await loadPublicGameData();
// Independent exact STEP5 selected observations (revision-4 generated stats).
// Values before createBattle; field solo/mix layouts use the same reviewed stats.
const rows=[
 ['map1_grassland',2,'map1_strong_001','field',[925,105,55,1],[1989,389,204,2],['pierce'],['thunder','earth'],{map1_strong_001_skill0:1.02,map1_strong_001_skill1:2}],
 ['map1_well',2,'map1_strong_002','field',[1050,105,55,1],[2205,378,198,2],[],['slash','fire'],{map1_strong_002_skill0:.92,map1_strong_002_skill1:1.85}],
 ['map1_woods',2,'map1_strong_003','field',[1150,125,115,1],[2243,356,328,2],['thunder'],['pierce'],{map1_strong_003_skill0:.86,map1_strong_003_skill1:1.35}],
 ['map1_old_road',2,'map1_strong_004','field',[1425,140,75,1],[2138,434,233,2],['pierce'],['ice','wind'],{map1_strong_004_skill0:.98,map1_strong_004_skill1:1.95}],
 ['map1_hill',3,'map1_hill_crown_florula','field',[3073,143,321,2],[3319,143,321,2],['blunt','fire','water'],[],{map1_hill_crown_florula_seed:1.1,map1_hill_crown_florula_bloom:.98}],
 ['map1_old_road',3,'map1_old_road_knight','fixed',[3750,324,178,3],[3525,324,178,3],['blunt','thunder'],[],{map1_old_road_knight_slash:.84,map1_old_road_knight_sweep:.57,map1_old_road_knight_crush:1.38}],
 ['map1_grassland',null,'map1_bounty_almiraj','bounty',[3941,291,160,3],[3547,291,160,3],['slash','light'],['pierce'],{map1_bounty_almiraj_basic:.99,map1_bounty_almiraj_horn:1.26}],
 ['map1_field',null,'map1_bounty_oberon','bounty',[4650,215,391,3],[4418,215,391,3],['slash','thunder','dark'],[],{map1_bounty_oberon_basic:.76,map1_bounty_oberon_wind:.37}],
];
const stats=e=>[e.maxHp,e.str,e.mag,e.actionCount];
function fresh(site,revision=5) {
  const node=data.worldRoutes.nodes.find(n=>n.id===site);
  const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
  const storage=new MemoryStorage(),session=new GameSession({storage,now:()=>123});
  const game=createNewGame(data,defaultPartySpecs(data));
  if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
  if(!game.worldJourney.seen.includes(node.key))game.worldJourney.seen.push(node.key);
  session.startNew(game);
  startRun(data,session,{dungeonId:site,worldStoneId:stone.id,stoneId:'00',seed:4829});
  assert.equal(session.run.levelRelativePlaytestRevision,LEVEL_RELATIVE_PLAYTEST_REVISION);
  if(revision===undefined)delete session.run.levelRelativePlaytestRevision;
  else session.run.levelRelativePlaytestRevision=revision;
  return {session,storage,node};
}
function setupField(f,floor,id) {
  const {session}=f,r=session.run;
  Object.assign(r,{floor,battleIndex:0,bounty:null,bountyEncounter:null,rareSlot:null});
  const live=worldDataForRun(data,r),row=runFloorRow(live,r);
  // Search a deterministic actual authored formation, not an artificial roster.
  let seed;
  for(let i=0;i<2000;i++){
    const candidate=(i*2654435761)>>>0;
    if(makeEncounter(live,r.dungeonId,floor,seededRng({rng:candidate}),{rowOverride:row}).some(e=>e.monsterId===id)){
      seed=candidate;break;
    }
  }
  assert.notEqual(seed,undefined,id);
  r.rng=seed;
  session.save();
}
function setupBounty(f,id) {
  const {session,node}=f,option=node.bounties.find(b=>b.id===id);
  assert.ok(option,id);
  const size=Math.max(...Object.entries(option.escortCounts).filter(([,w])=>w>0).map(([n])=>Number(n)));
  Object.assign(session.run,{floor:option.floors[0],battleIndex:0,
    bounty:{...structuredClone(option),escortCounts:{[size]:1},monsterId:id,floor:option.floors[0],battle:0,optional:true,state:'planned'}});
  session.save();
  return option.floors[0];
}
function assertChanged(before,after,expected,weak,strongWeak,powers) {
  assert.deepEqual(stats(after),expected);
  assert.equal(after.hp,after.maxHp);
  assert.deepEqual(after.weak,weak);
  assert.deepEqual(after.strongWeak??[],strongWeak);
  for(const k of ['lv','maxMp','def','res','spd','evasion','resist','immune','statusAffinity','redesignPassives','rewardProfile','bountyUniqueMaterial'])
    assert.deepEqual(after[k],before[k],k);
  assert.deepEqual(after.skillProfile.skills,before.skillProfile.skills.map(s=>Object.hasOwn(powers,s.id)?{...s,power:powers[s.id]}:s));
  if(before.baseStats)assert.deepEqual(after.baseStats,{...before.baseStats,hp:after.maxHp,str:after.str,mag:after.mag});
  for(const el of strongWeak)assert.equal(elementMul(data,after,el),2,el);
  for(const el of weak)assert.equal(elementMul(data,after,el),1.5,el);
}
for(const [site,floor0,id,kind,oldStats,newStats,weak,strongWeak,powers] of rows) {
  const sites=kind==='bounty'?(id==='map1_bounty_almiraj'?[site,'map1_woods']:[site,'map1_hill']):[site];
  for(const location of sites)test('STEP5 live, catalog, saved snapshot '+location+'/'+id,()=>{
    const a=fresh(location),b=fresh(location,4);
    const master=structuredClone(data.monsters.get(id));
    const floor=kind==='bounty'?setupBounty(a,id):floor0;
    if(kind==='bounty')setupBounty(b,id);
    else {setupField(a,floor,id);setupField(b,floor,id);}
    const battleA=startNextBattle(data,a.session),battleB=startNextBattle(data,b.session);
    const rosterA=kind==='bounty'?a.session.run.bountyEncounter.enemies:battleA.enemies;
    const rosterB=kind==='bounty'?b.session.run.bountyEncounter.enemies:battleB.enemies;
    const enemy=rosterA.find(e=>e.monsterId===id),before=rosterB.find(e=>e.monsterId===id);
    assert.ok(enemy&&before);
    assert.deepEqual(stats(before),oldStats,location+' old revision');
    assertChanged(before,enemy,newStats,weak,strongWeak,powers);
    assert.deepEqual(rosterA.filter(e=>e!==enemy),rosterB.filter(e=>e!==before),'escorts');
    assert.equal(a.session.run.rng,b.session.run.rng);
    assert.deepEqual(data.monsters.get(id),master,'master must not mutate');
    const profile=catalogEnemyProfiles(data,master,{id:location,star:1,floors:[floor]})[0];
    assert.deepEqual(stats(profile.enemy),newStats,'catalog');
    assert.equal(profile.enemy.boss,enemy.boss);
    assert.deepEqual(profile.enemy.weak,weak);
    assert.deepEqual(profile.enemy.strongWeak??[],strongWeak);
    for(const sk of profile.enemy.skillProfile.skills)if(Object.hasOwn(powers,sk.id))assert.equal(sk.power,powers[sk.id]);
    const resumed=new GameSession({storage:a.storage});
    if(kind==='bounty') {
      const offer=a.session.run.bountyEncounter;
      assert.deepEqual(resumed.run.bountyEncounter,JSON.parse(JSON.stringify(offer)));
      const battle=chooseWorldBounty(data,resumed,'challenge',offer.instanceId);
      assert.deepEqual(stats(battle.enemies.find(e=>e.monsterId===id)),newStats);
      assert.deepEqual(battle.enemies.find(e=>e.monsterId===id).strongWeak??[],strongWeak);
      const reloaded=new GameSession({storage:a.storage});
      assert.deepEqual(reloaded.run.battle,JSON.parse(JSON.stringify(battle)));
    } else {
      assert.deepEqual(resumed.run.battle,JSON.parse(JSON.stringify(battleA)));
      if(kind==='fixed')assert.deepEqual(stats(resumed.run.bossEncounter.enemies.find(e=>e.monsterId===id)),newStats);
    }
  });
}
test('STEP5 exact scope rejects old revisions, training, arenas, wrong site/kind, rare and derived',()=>{
  const [site,floor,id]=rows[0],f=fresh(site,4);
  setupField(f,floor,id);
  const enemy=startNextBattle(data,f.session).enemies.find(e=>e.monsterId===id);
  const run={dungeonId:site,levelRelativePlaytestRevision:5};
  for(const [context,patch,kind] of [
    [{levelRelativePlaytestRevision:undefined},{},'field'],
    [{levelRelativePlaytestRevision:4},{},'field'],
    [{training:true},{},'field'],[{challenge:'arena'},{},'field'],
    [{dungeonId:'map1_well'},{},'field'],[{dungeonId:'map2_old_catacombs'},{},'field'],
    [{},{rare:true},'field'],[{},{redesignDerived:true},'field'],[{},{boss:true},'field'],
    [{},{bounty:true},'field'],[{},{},'fixed'],[{},{},'bounty']]){
    const before={...structuredClone(enemy),...patch},copy=structuredClone(before);
    applyLevelRelativeStar1PlaytestBalance(data,{...run,...context},[copy],kind);
    assert.deepEqual(copy,before);
  }
});
test('STEP5 observed affinity is shown as promoted without revealing unobserved elements',()=>{
  const f=fresh('map1_grassland'),id='map1_strong_001';
  setupField(f,2,id);
  const e=startNextBattle(data,f.session).enemies.find(e=>e.monsterId===id);
  const game=f.session.game;
  learnMonsterElements(game,e,['thunder']);
  const {groups}=enemyAffinityGroups(data,game,e,{elements:false,statuses:false});
  assert.deepEqual(groups.strongWeak,[data.elements.get('thunder').name]);
  assert.deepEqual(groups.weak,[]);
  assert.deepEqual(groups.resist,[]);
});
