import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, travelWorldExit, useIncense } from '../js/dungeon.js';
import { brew, canBrew, availableAlchemyRecipes } from '../verification/legacy-adventure-v3/workshop.js';
import { stealableIds, stolenItem } from '../js/battle.js';
import { installDropRefreshIncense, dropIncenseWeight, dropIncenseChoices, dropIncenseLabel } from '../js/drop-refresh-incense.js';

const item = 'drop_incense_sword_1';
const createData = (active, incense) => {
  const data = realGameData({ world:'map1' });
  const materials = new Map(data.materials);
  for (let rank=1;rank<=10;rank++) materials.set(`mana_star_${rank}`, { id:`mana_star_${rank}`, name:`魔素 ★${rank}`, rank });
  return installDropRefreshIncense({ ...data, items:new Map(data.items), materials,
    balance:{ ...data.balance, loot_refresh:{ active, incense } } });
};
const prepare = data => {
  const storage = new MemoryStorage();
  const s = new GameSession({ storage });
  s.startNew(createNewGame(data, defaultPartySpecs(data)));
  const dungeonId = data.worldRoutes.nodes[0].id;
  const start = chosen => startRun(data,s,{ dungeonId, stoneId:'00', quizState:null, seed:19, dropIncenseId:chosen });
  return {storage,s,start};
};

test('探索香の全種別と★を調合所に登録し、同★魔素で1個ずつ調合できる', () => {
  assert.equal(createData(false).items.has(item), false);
  const data = createData(true);
  const {s} = prepare(data);
  const choices = availableAlchemyRecipes(data,s.game).filter(recipe => /^rc_drop_incense/.test(recipe.id));
  assert.equal(choices.length, 280);
  const sword = choices.find(recipe => recipe.result === item);
  assert.ok(sword);
  s.game.storage.materials = {mana_star_2:100};
  assert.equal(canBrew(data,s.game,sword),false);
  s.game.storage.materials.mana_star_1 = 10;
  assert.equal(canBrew(data,s.game,sword),true);
  brew(data,s.game,sword);
  assert.equal(s.game.storage.materials.mana_star_1,undefined);
  assert.equal(s.game.storage.materials.mana_star_2,100);
  assert.deepEqual(dropIncenseChoices(data,s.game).map(row => [row.id,row.count]), [[item,1]]);
});

test('探索香は出発時にのみ1個消費し、再読込・勝敗まで効果を保持する', () => {
  const data = createData(true);
  const {storage,s,start} = prepare(data);
  assert.throws(() => start(item), /使える探索香/);
  assert.equal(s.run,null);
  s.update(game => {game.items[item] = 2;});
  start(item);
  assert.equal(s.game.items[item],1);
  assert.throws(() => useIncense(data,s,item), /香/);
  const loaded = new GameSession({ storage });
  assert.equal(loaded.game.items[item],1);
  assert.equal(dropIncenseLabel(loaded.run),'使用中：剣の探索香 ★1');
  startNextBattle(data,loaded);
  const battle = loaded.run.battle;
  assert.ok(battle.enemies.length);
  for (const enemy of battle.enemies) {
    assert.deepEqual(stealableIds(data,enemy),['mana_star_1']);
    assert.equal(stolenItem(data,battle,enemy),'mana_star_1');
    assert.deepEqual(stealableIds(data,{...enemy,bountyUniqueMaterial:true}),[]);
  }
  // 3勝後の状態から実際の出口処理で、草原→井戸へ移動。
  loaded.updateRun(run => { run.state='cleared'; run.battle=null; });
  travelWorldExit(data,loaded,'left',loaded.run.worldVisit);
  assert.equal(loaded.run.dungeonId,'map1_well');
  assert.equal(dropIncenseLabel(loaded.run),'使用中：剣の探索香 ★1');
  assert.equal(loaded.game.items[item],1);
  loaded.wipe();
  assert.equal(loaded.run,null);
  assert.equal(loaded.game.items[item],1, '使用した1個は全滅しても戻らない');
});

test('★一致かつ対象種別のときだけ重みを変え、全体正規化で剣は2.5%→20.4%', () => {
  const data = createData(true);
  const run = { dropIncense:data.items.get(item).dropIncense };
  const w = dropIncenseWeight(run,1,'weapon','sword');
  assert.equal(w,10);
  assert.equal(dropIncenseWeight(run,2,'weapon','sword'),1);
  assert.equal(dropIncenseWeight(run,1,'weapon','tome'),1);
  assert.equal(dropIncenseWeight(run,1,'armor','sword','heavy'),1);
  assert.equal((2.5*w / (97.5+2.5*w) * 100).toFixed(1),'20.4');
  const heavy = {dropIncense:data.items.get('drop_incense_heavy_7').dropIncense};
  assert.equal(dropIncenseWeight(heavy,7,'armor','head','heavy'),5);
  assert.equal(dropIncenseWeight(heavy,7,'armor','body','light'),1);
});
