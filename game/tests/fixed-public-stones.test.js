import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { MemoryStorage } from './helpers.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { makeWorldBountyOffer, planWorldBounty } from '../js/encounter.js';
import { dropRefreshRole } from '../js/drop-refresh.js';
import { rollBattleMaterialA, rollClearMaterialA } from '../js/material-economy-a.js';
import { magicSiteImprints } from '../js/magic-stone-economy.js';
import { unequip } from '../js/character.js';
import { createTownStoneBridge } from '../js/ui/magic-stone-bridge.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { magicStoneContext, executeTownMagicStoneCommand, knownMagicStoneRaces } from '../js/magic-stone-town.js';
import { planMagicStoneCommand, quoteMagicStoneCraft } from '../js/magic-stone-transactions.js';

const data = await loadPublicGameData();
const fresh = () => createNewGame(data,defaultPartySpecs(data));
function load(storage) {
  const session = new GameSession({storage});
  assert.equal(session.loadStatus,'ok');
  normalizeSessionGame(data,session);
  return session;
}
function seed(game) {
  const storage = new MemoryStorage();
  assert.ok(new GameSession({storage}).startNew(game));
  return storage;
}
function give(game,itemId,owner=null) {
  const state = game.magicStoneV1;
  const uid = 'ms:'+state.nextUid++;
  state.instances.push({uid,itemId,ownerMemberId:owner?.id??null,slotIndex:owner?0:null});
  return uid;
}

test('主武器が不適合・未装備なら町で修復でき、ほかの仲間の魔石を無効にしたまま出発しない', async () => {
  for (const unarmed of [false,true]) {
    const game = fresh(), [first,second] = game.party;
    if (unarmed) unequip(data,game,first,'weapon');
    const uid = give(game,'gem_focus_elem_fire_low',first);
    const other = give(game,'gem_all_atk_hit_low',second);
    const storage = seed(game), session = load(storage);
    const before = storage.getItem(SAVE_KEY);
    const depart = () => startRun(data,session,{dungeonId:'map1_grassland',seed:42});
    assert.throws(depart, error => error.message.includes(first.name) && /主武器.*魔石/.test(error.message));
    assert.throws(()=>session.enterDungeon({challenge:'arena'}),/主武器.*魔石/);
    assert.equal(session.run,null);
    assert.equal(session.game.gold,game.gold);
    assert.equal(storage.getItem(SAVE_KEY),before);

    const bridge = createTownStoneBridge(session,data);
    await bridge.confirm(await bridge.prepare('unequip',{uid}));
    depart();
    startNextBattle(data,session);
    const restored = load(storage);
    assert.deepEqual(restored.run.battle.magicStoneLoadouts.map(row=>row.stones.map(s=>s.uid)),[[other]]);
    assert.deepEqual(restored.game.magicStoneV1.instances.map(s=>[s.uid,s.ownerMemberId]),
      [[uid,null],[other,second.id]]);
  }
});

test('公開版の魔石は旧おまかせ一括変更を受け付けず、手動で移動・解除できる', async () => {
  const game = fresh(), [from,to] = game.party;
  const uid = give(game,'gem_all_support_mp_low',from);
  const storage = seed(game), session = load(storage), before = storage.getItem(SAVE_KEY);
  assert.throws(()=>executeTownMagicStoneCommand(session,data,{
    type:'replaceLoadout',stoneUids:Array(5).fill(null),memberId:from.id,requestId:'retired',expectedRevision:0,
  }),/取引情報/);
  assert.equal(storage.getItem(SAVE_KEY),before);
  const bridge = createTownStoneBridge(session,data);
  const fields = {uid,from:from.id,to:to.id,slotIndex:4};
  const cancelled = await bridge.prepare('transfer',fields);
  bridge.cancel();
  await assert.rejects(bridge.confirm(cancelled),/古く/);
  assert.equal(storage.getItem(SAVE_KEY),before);
  const view = await bridge.prepare('transfer',fields);
  await bridge.confirm(view);
  await assert.rejects(bridge.confirm(view),/古く/);
  const restored = load(storage), state = restored.game.magicStoneV1;
  assert.equal(state.revision,1);
  assert.deepEqual(state.instances,[{uid,itemId:'gem_all_support_mp_low',ownerMemberId:to.id,slotIndex:4}]);
  const next = createTownStoneBridge(restored,data);
  await next.confirm(await next.prepare('unequip',{uid}));
  const after = load(storage).game;
  assert.equal(after.gold,game.gold);
  assert.deepEqual(after.magicStoneV1.instances.map(s=>[s.uid,s.ownerMemberId,s.slotIndex]),[[uid,null,null]]);
});

test('魔石の既知種族は遭遇済みの魔物だけから取得し、制作見積もりでは生息地を再構築しない', () => {
  const game = fresh();
  game.catalog.monsters = ['slime'];
  game.habitatPurchases = ['map1_grassland'];
  const expected = new Set(data.monsters.get('slime').types);
  assert.ok(expected.size);
  assert.deepEqual(knownMagicStoneRaces(data,game),expected);
  Object.defineProperty(game,'habitatPurchases',{get(){assert.fail('購入済み生息地への不要な参照');}});
  const context = magicStoneContext(data,game);
  assert.deepEqual(context.knownRaces,expected);
  const quote = quoteMagicStoneCraft(game,context,{itemId:'gem_blade_elem_fire_low',recipeIndex:0,qty:1});
  assert.equal(quote.maxCraftable,0);
});

test('公開版の全制作経路で材料と料金を正確に消費し、同一取引の再実行で増殖しない', () => {
  const context = magicStoneContext(data,fresh());
  for (const item of magicStoneCatalog.listItems()) {
    const {itemId} = item, recipe = context.recipes.get(itemId);
    for (const [recipeIndex,option] of recipe.options.entries()) {
      const materials = Object.fromEntries(option.map(m=>[m.id,m.qty*2]));
      const game = {party:[],gold:recipe.gold*2,storage:{materials}};
      const fields = {itemId,recipeIndex,qty:2};
      const q = quoteMagicStoneCraft(game,context,fields);
      assert.equal(q.maxCraftable,2,itemId);
      assert.equal(q.affordable,true);
      assert.equal(q.gold,game.gold);
      assert.deepEqual(Object.fromEntries(q.payments.map(m=>[m.id,m.qty])),materials);
      const cmd = {...fields,type:'craft',requestId:'craft',expectedRevision:0,quoteToken:q.quoteToken};
      const {nextGame,result} = planMagicStoneCommand(game,context,cmd);
      assert.equal(nextGame.gold,0);
      assert.deepEqual(nextGame.storage.materials,{});
      assert.deepEqual(nextGame.magicStoneV1.instances.map(s=>[s.itemId,s.uid,s.ownerMemberId]),
        [[itemId,'ms:1',null],[itemId,'ms:2',null]]);
      const retry = planMagicStoneCommand(nextGame,context,cmd);
      assert.equal(retry.replayed,true);
      assert.equal(retry.nextGame,nextGame);
      assert.deepEqual(retry.result,result);
      const shortage = {...game,storage:{materials:{...materials}}};
      shortage.storage.materials[option.at(-1).id]--;
      const low = quoteMagicStoneCraft(shortage,context,fields);
      assert.equal(low.maxCraftable,1);
      assert.equal(low.affordable,false);
      assert.throws(()=>planMagicStoneCommand(shortage,context,{...cmd,quoteToken:low.quoteToken}),/足りません/);
    }
  }
});

test('全レシピの素材が公開地点の踏破報酬か出現可能な敵の報酬に含まれる', () => {
  const available = new Set();
  const collect = rewards => {
    for (const [id,count] of Object.entries(rewards)) if (count>0) available.add(id);
  };
  const game = fresh(), zero = () => 0;
  for (const node of data.worldRoutes.nodes.filter(n=>!n.pending)) {
    const site = node.id, imprints = magicSiteImprints(site);
    for (const [i,id] of imprints.entries()) {
      // 刻印石の各抽選区間の中央を通し、初踏破の原石も実際の報酬関数で取得する。
      const rewards = rollClearMaterialA(site,node.rank,true,zero,undefined,1,
        {fixedEquipment:true,magicRng:()=>(i+.5)/imprints.length});
      assert.ok(rewards[id]>0,site+' '+id);
      collect(rewards);
    }
    const floors = data.dungeonFloors.filter(f=>f.dungeonId===site);
    const enemies = new Set();
    for (const floor of floors) {
      if (floor.worldFixedEncounter) {
        for (const id of floor.worldFixedEncounter.enemies) enemies.add(id);
      } else {
        const {patterns,counts} = floor.worldEncounter.formation;
        for (const p of patterns) if (p.weight>0 && counts[p.count]>0)
          for (const id of p.enemies) enemies.add(id);
      }
    }
    for (const bounty of node.bounties) {
      const presented = node.bounties.filter(b=>b!==bounty).map(b=>b.id);
      const option = planWorldBounty(data,game,node,zero,{presented});
      if (!option) continue;
      const floor = floors.find(f=>f.floor===option.floor);
      const offer = makeWorldBountyOffer(data,site,floor,option,null,zero);
      for (const enemy of offer.enemies) enemies.add(enemy.monsterId);
    }
    // 成功側の乱数で入手経路を検査。確率の妥当性や周回数の評価とは分ける。
    for (const id of enemies) {
      const enemy = {id,role:dropRefreshRole(data,{monsterId:id}),types:data.monsters.get(id).types};
      collect(rollBattleMaterialA(site,node.rank,[enemy],zero,{fixedEquipment:true}));
    }
  }
  for (const item of magicStoneCatalog.listItems()) {
    for (const option of data.magicStoneRecipesV1.get(item.itemId).options)
      for (const m of option) assert.ok(available.has(m.id),item.itemId+' '+m.id);
  }
});
