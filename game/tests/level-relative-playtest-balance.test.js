import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle} from '../js/dungeon.js';
import {catalogEnemyProfiles} from '../js/monster-catalog-details.js';
import {applyLevelRelativePlaytestBalance,LEVEL_RELATIVE_PLAYTEST_REVISION} from '../js/level-relative-playtest-balance.js';

const data=await loadPublicGameData();
const bounties=[
  ['map1_valley','map1_bounty_grimgar',.978,.948],
  ['map2_forest_king_gate','thunderbird',.8513999999999999,.8664,3],
  ['map8_ghost_inn','map8_forno',1.03,1.087],
  ['map3_seabreeze_cliffs','map3_bounty_caelum',.8,.801],
  ['map3_surfsong_cave','map3_bounty_caelum',.8,.801],
  ['map5_central_elevator','map5_bounty_voldrant',.80,.75],
  ['map5_corrosion_lab','map5_bounty_asmod',.90,.95,2],
];

function fresh(site,old=false){
  const storage=new MemoryStorage(),session=new GameSession({storage,now:()=>123});
  const game=createNewGame(data,defaultPartySpecs(data));
  const node=data.worldRoutes.nodes.find(n=>n.id===site);
  assert(node);
  const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
  if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
  if(!game.worldJourney.seen.includes(node.key))game.worldJourney.seen.push(node.key);
  session.startNew(game);
  startRun(data,session,{dungeonId:site,worldStoneId:stone.id,stoneId:'00',seed:4829});
  assert.equal(session.run.levelRelativePlaytestRevision,LEVEL_RELATIVE_PLAYTEST_REVISION);
  if(old)delete session.run.levelRelativePlaytestRevision;
  return {session,storage,node};
}
function schedule({session,node},id){
  const option=node.bounties.find(b=>b.id===id);
  assert(option,id);
  // Exercise an authored maximum-size escort formation where one exists.
  const size=Math.max(...Object.entries(option.escortCounts).filter(([,weight])=>weight>0).map(([count])=>Number(count)));
  Object.assign(session.run,{floor:option.floors[0],battleIndex:0,
    bounty:{...structuredClone(option),escortCounts:{[size]:1},monsterId:id,floor:option.floors[0],battle:0,optional:true,state:'planned'}});
  session.save();
}
const stats=e=>[e.maxHp,e.str,e.mag,e.def,e.res,e.spd,e.actionCount];
function expected(enemy,hp,atk,actions){
  return [Math.round(enemy.maxHp*hp),Math.round(enemy.str*atk),Math.round(enemy.mag*atk),
    enemy.def,enemy.res,enemy.spd,actions??enemy.actionCount];
}

for(const [site,id,hp,atk,actions] of bounties)test(`${site}/${id}: fresh optional bounty only, offer/save/challenge, catalog and no double scaling`,()=>{
  const a=fresh(site),b=fresh(site,true);
  schedule(a,id);schedule(b,id);
  const old=new GameSession({storage:b.storage});
  assert.equal(old.run.levelRelativePlaytestRevision,undefined);
  assert.equal(startNextBattle(data,a.session),null);
  assert.equal(startNextBattle(data,old),null);
  const offer=a.session.run.bountyEncounter,base=old.run.bountyEncounter;
  const enemy=offer.enemies.find(e=>e.monsterId===id),before=base.enemies.find(e=>e.monsterId===id);
  assert(enemy?.bounty&&before?.bounty);
  assert.deepEqual(stats(enemy),expected(before,hp,atk,actions));
  assert.equal(enemy.hp,enemy.maxHp);
  if(enemy.baseStats)assert.deepEqual(enemy.baseStats,{...before.baseStats,hp:enemy.maxHp,str:enemy.str,mag:enemy.mag});
  assert.deepEqual(offer.enemies.filter(e=>e!==enemy),base.enemies.filter(e=>e!==before));
  for(const k of ['lv','maxMp','weak','resist','immune','statusAffinity','skillProfile','redesignPassives','rewardProfile','bountyUniqueMaterial'])
    assert.deepEqual(enemy[k],before[k],k);
  assert.equal(a.session.run.rng,old.run.rng);
  assert.deepEqual(offer.escortMonsterIds,base.escortMonsterIds);

  // Neither an already generated offer nor a saved active battle is rescaled.
  const resumed=new GameSession({storage:a.storage});
  assert.deepEqual(resumed.run.bountyEncounter,JSON.parse(JSON.stringify(offer)));
  const battle=chooseWorldBounty(data,resumed,'challenge',offer.instanceId);
  assert.deepEqual(stats(battle.enemies.find(e=>e.monsterId===id)),stats(enemy));
  const reloaded=new GameSession({storage:a.storage});
  assert.deepEqual(reloaded.run.battle,JSON.parse(JSON.stringify(battle)));
  assert.equal(reloaded.run.levelRelativePlaytestRevision,LEVEL_RELATIVE_PLAYTEST_REVISION);

  const other=structuredClone(before);
  applyLevelRelativePlaytestBalance({...resumed.run,dungeonId:'map1_grassland'},[other]);
  assert.deepEqual(other,before);
  const nonBounty={...structuredClone(before),bounty:false};
  const original=structuredClone(nonBounty);
  applyLevelRelativePlaytestBalance(resumed.run,[nonBounty]);
  assert.deepEqual(nonBounty,original);
  const profile=catalogEnemyProfiles(data,data.monsters.get(id),{id:site,star:a.node.rank,floors:[]})[0].enemy;
  assert.deepEqual(stats(profile),stats(enemy));

  // Discarding the offer on flee keeps the established no-repeat rule.
  reloaded.run.battle.result='fled';
  afterBattle(data,reloaded);
  assert.equal(reloaded.run.bountyEncounter,undefined);
  assert.equal(reloaded.run.bounty,undefined);
  assert.equal(reloaded.run.state,'ready');
});

test('skip keeps the original normal encounter and RNG; existing run without revision is unchanged',()=>{
  const [site,id]=bounties[0];
  const a=fresh(site),b=fresh(site,true);
  for(const fixture of [a,b]){
    schedule(fixture,id);
    startNextBattle(data,fixture.session);
    chooseWorldBounty(data,fixture.session,'skip',fixture.session.run.bountyEncounter.instanceId);
  }
  assert.deepEqual(a.session.run.battle,b.session.run.battle);
  assert.equal(a.session.run.rng,b.session.run.rng);
  assert(!a.session.run.battle.enemies.some(e=>e.bounty));
});

test('all 24 public ★1–3 sites: first non-bounty battle and encounter RNG remain identical',()=>{
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank<=3);
  assert.equal(sites.length,24);
  for(const {id} of sites){
    const a=fresh(id),b=fresh(id,true);
    delete a.session.run.bounty;delete b.session.run.bounty;
    assert.deepEqual(startNextBattle(data,a.session),startNextBattle(data,b.session),id);
    assert.equal(a.session.run.rng,b.session.run.rng,id);
  }
});

test('revision 1 remains pinned: existing ★1–3 offers still scale, new ★4–6 sites do not',()=>{
  for(const [i,[site,id]] of bounties.entries()){
    const fixtures=[fresh(site,true),fresh(site),fresh(site)];
    fixtures[1].session.run.levelRelativePlaytestRevision=1;
    for(const fixture of fixtures){
      schedule(fixture,id);
      startNextBattle(data,fixture.session);
    }
    const [base,prior,current]=fixtures.map(f=>f.session.run.bountyEncounter);
    assert.deepEqual(prior,i<5?current:base,site);
  }
});

test('all public ★4–6 sites: first non-bounty battle and encounter RNG remain identical',()=>{
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank>=4&&n.rank<=6);
  assert(sites.length>0);
  for(const {id} of sites){
    const a=fresh(id),b=fresh(id,true);
    delete a.session.run.bounty;delete b.session.run.bounty;
    assert.deepEqual(startNextBattle(data,a.session),startNextBattle(data,b.session),id);
    assert.equal(a.session.run.rng,b.session.run.rng,id);
  }
});
