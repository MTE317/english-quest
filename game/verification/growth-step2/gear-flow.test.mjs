import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { MemoryStorage } from '../../tests/helpers.js';
import { GameSession } from '../../js/save.js';
import { returnToTown, startRun } from '../../js/dungeon.js';
import { makeGear } from '../../js/character.js';
import { createGearFlow, gearAssessment } from './gear-flow.mjs';

const data=await loadLiveData();
const make=()=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  const items=[...data.equipment.values()].filter(d=>d.star===7&&d.slot==='weapon');
  const gear=items.map(d=>makeGear(game,d.id)).find(x=>gearAssessment(data,game,x,{details:false}).some(o=>o.useful));
  assert.ok(gear,'current main has an actual usable upgrade for the fixture party');
  return {game,gear};
};
const at={star:7,battle:27,trip:5,site:'map5_sector_zero',floor:4};
test('real gear definition and legal weights: no mutation, lower-gear and affordability recorded at bank',()=>{
  const {game,gear}=make();
  const probe=structuredClone(game);
  const assessment=gearAssessment(data,game,gear);
  assert.deepEqual(game,probe);
  assert.ok(assessment.some(o=>o.legal&&o.delta>0));
  const trace=createGearFlow(data,'observe'), bag=[gear];
  trace.reward(game,[],{backpack:{gear:bag}}, {loot:{gear:bag}}, at);
  assert.equal(trace.state.items[`${gear.uid}@${at.trip}`].acceptedAtRoll,true);
  game.storage.gear.push(gear);
  trace.returned(game,bag,at,'clear');
  assert.deepEqual(trace.state.items[`${gear.uid}@${at.trip}`].banked,{...at,via:'clear'});
  assert.ok(trace.state.items[`${gear.uid}@${at.trip}`].onBank.options.some(o=>o.legal&&'bestEnhancedLowerStar' in o));
  assert.equal(trace.finish(game,null).items[`${gear.uid}@${at.trip}`].end,'storage');
});
test('pending drop is not accepted, unfinished bag is not banked, and defeats preserve wipe/rollback attribution',()=>{
  const {game,gear}=make(), trace=createGearFlow(data,'observe');
  trace.reward(game,[],{backpack:{gear:[]},pendingLoot:[{type:'gear',gear}]}, {loot:{gear:[gear]}}, at);
  const state=trace.state.items[`${gear.uid}@${at.trip}`];
  assert.equal(state.acceptedAtRoll,false);
  assert.equal(state.queuedAtRoll,true);
  const run={backpack:{gear:[gear]}};
  trace.observeBackpack(run,at);
  assert.equal(trace.finish(game,run).items[`${gear.uid}@${at.trip}`].end,'unsettled_at_horizon');
  trace.reward(game,[gear],null,{wiped:true},at);
  assert.equal(trace.finish(game,null).items[`${gear.uid}@${at.trip}`].end,'wipe');
  // Rollback permits the game to reuse the same UID on a later run.
  const next={...at,trip:at.trip+1,battle:at.battle+5};
  trace.reward(game,[],run,{loot:{gear:[gear]}},next);
  const outcomes=trace.finish(game,run).items;
  assert.equal(outcomes[`${gear.uid}@${at.trip}`].end,'wipe');
  assert.equal(outcomes[`${gear.uid}@${next.trip}`].end,'unsettled_at_horizon');
});
test('intervention uses native return availability, supports legal cleared banking, and is once only',()=>{
  const {game,gear}=make(), early=createGearFlow(data,'early-feather'), cleared=createGearFlow(data,'bank-cleared');
  delete game.items.return_feather;
  const ready={worldVersion:2,worldLayout:data.worldRoutes.layout,state:'ready',backpack:{gear:[gear]}};
  assert.equal(early.chooseFeather(game,ready,at),null);
  assert.equal(early.state.noLegalFeather.uid,gear.uid);
  game.items.return_feather=1;
  const legal=ready;
  const use=early.chooseFeather(game,legal,at);
  assert.deepEqual(use,{itemId:'return_feather',uid:gear.uid});
  early.markEarlyFeather(use,at);
  assert.equal(early.chooseFeather(game,legal,at),null);
  assert.equal(cleared.chooseClearedBank(game,ready,at),null);
  const bank=cleared.chooseClearedBank(game,{...ready,state:'cleared'},at);
  assert.deepEqual(bank,{uid:gear.uid});
  cleared.markClearedBank(bank,at);
  assert.equal(cleared.chooseClearedBank(game,{...ready,state:'cleared'},at),null);
  early.boss(game,{...at,id:'map5_null_orthez'},[]);
  assert.equal(early.state.firstFinalBoss,null);
  early.boss(game,{...at,id:'map5_null_azravel',battle:at.battle+5},[]);
  assert.equal(early.state.firstFinalBoss.battle,at.battle+5);
});

test('a released ★7 ready run can truly consume one feather and bank an actual equipment instance',()=>{
  const {game,gear}=make();
  const site=data.worldRoutes.nodes.find(n=>n.id===at.site);
  assert.equal(site.rank,7);
  game.worldJourney.visited.push(site.key); // fixture for a previously reached map; no gameplay unlock bypass in runner
  const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(site.region??1)).id;
  game.worldJourney.stones.push(worldStoneId);
  game.items.return_feather=1;
  const session=new GameSession({storage:new MemoryStorage()});
  session.startNew(game);
  startRun(data,session,{dungeonId:site.id,worldStoneId,stoneId:'00',seed:1,quizState:{asked:0}});
  session.updateRun(run=>{run.backpack.gear.push(gear);});
  const trace=createGearFlow(data,'early-feather'), bag=[...session.run.backpack.gear];
  const selected=trace.chooseFeather(session.game,session.run,at);
  assert.equal(selected?.itemId,'return_feather');
  returnToTown(data,session,selected.itemId);
  trace.returned(session.game,bag,at,selected.itemId);
  trace.markEarlyFeather(selected,at);
  assert.equal(session.run,null);
  assert.equal(session.game.items.return_feather,undefined);
  assert.equal(session.game.storage.gear.filter(x=>x.uid===gear.uid).length,1);
  assert.equal(trace.finish(session.game,null).items[`${gear.uid}@${at.trip}`].end,'storage');
});

test('stocked comparison pays the real recipe and does not issue a free feather',()=>{
  const {game}=make(), flow=createGearFlow(data,'prepared-feather');
  game.worldJourney.stones.push('map_stone_5');
  game.gold=30000;
  delete game.items.return_feather;
  game.storage.materials.mana_star_1=4;
  flow.prepareFeather(game,at,()=>assert.fail('lack of mana cannot issue a feather'));
  assert.equal(game.items.return_feather,undefined);
  game.storage.materials.mana_star_1=5;
  flow.prepareFeather(game,at,(_kind,fn)=>fn());
  assert.equal(game.items.return_feather,1);
  assert.equal(game.gold,20000);
  assert.deepEqual(flow.state.preparedFeather.materials,{mana_star_1:5});
  flow.prepareFeather(game,at,()=>assert.fail('only a single purchase'));
});
