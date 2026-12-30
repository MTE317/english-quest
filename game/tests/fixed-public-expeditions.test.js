import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { dropRefreshRole } from '../js/drop-refresh.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown } from '../js/dungeon.js';

// 到達率や勝率の検証とは分け、全地点を直接開き勝利確定後の精算・復元を通す。
// 抽選の変更を伴わない修正では、同じシードの診断値を変更前と比較できる。
test('公開版の全地点で初回・周回の報酬を中断再開し、発行した装備だけを持ち帰る', async t => {
  const data = await loadPublicGameData();
  const base = createNewGame(data, defaultPartySpecs(data));
  const sites = data.worldRoutes.nodes.filter(n => !n.pending);
  assert.equal(sites.length,123);
  assert.equal(new Set(sites.map(n=>n.rank)).size,12);
  const regions = new Set();
  for (const seeds of [null,[1972,0x9e3779b1]]) {
    const log = createHash('sha256');
    let runs = 0, battles = 0, restores = 0, gear = 0, bounties = 0;
    for (const node of sites) {
      const stone = data.worldRoutes.stones.find(st=>st.region===(node.region??1));
      regions.add(stone.id);
      const storage = new MemoryStorage(), game = structuredClone(base);
      game.gold = 1_000_000;
      game.worldJourney.stones = [...new Set([...game.worldJourney.stones,stone.id])];
      game.worldJourney.seen = [...new Set([...game.worldJourney.seen,node.key])];
      let session = new GameSession({storage});
      assert.ok(session.startNew(game));
      function resume() {
        const loaded = new GameSession({storage});
        assert.equal(loaded.loadStatus,'ok',node.id);
        normalizeSessionGame(data,loaded);
        assert.deepEqual(loaded.run?.fixedEquipmentDropSite,session.run?.fixedEquipmentDropSite);
        assert.equal(loaded.run?.fixedEquipmentRng,session.run?.fixedEquipmentRng);
        assert.equal(loaded.run?.magicStoneRewardRng,session.run?.magicStoneRewardRng);
        session = loaded;
        restores++;
      }
      resume();
      for (let i=0; i<2; i++) {
        const equipmentFocus = i ? {category:'weapon',mode:'category'} : null;
        startRun(data,session,{worldStoneId:stone.id,dungeonId:node.id,seed:seeds?.[i]??(4787+runs),stoneId:'00',equipmentFocus});
        resume();
        let rounds = 0;
        while (!session.run.cleared) {
          assert.ok(++rounds<=35,node.id + ' 進行停止 ' + session.run.state);
          startNextBattle(data,session);
          if (session.run.state==='bounty_choice') {
            resume();
            chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
          }
          const battle = session.run.battle;
          const roles = battle.enemies.map(e=>dropRefreshRole(data,e));
          if (roles.includes('bounty')) bounties++;
          battle.result = 'win';
          for (const enemy of battle.enemies) enemy.hp = 0;
          assert.ok(session.save());
          resume();
          const next = session.game.nextUid;
          const {loot} = afterBattle(data,session);
          assert.equal(session.game.nextUid,next+loot.gear.length);
          log.update(JSON.stringify([node.id,roles,loot.gear,loot.gold,loot.materials,session.game.gold,
            session.run.fixedEquipmentRng,session.run.magicStoneRewardRng]));
          gear += loot.gear.length;
          battles++;
          if (session.run.pendingLoot?.length) flushPendingLoot(data,session);
        }
        resume();
        const before = session.game.storage.gear.length;
        const bag = session.run.backpack.gear.map(item=>item.uid);
        returnToTown(data,session);
        resume();
        assert.equal(session.run,null);
        const stock = session.game.storage.gear;
        assert.equal(stock.length,before+bag.length);
        const stored = new Set(stock.map(item=>item.uid));
        assert.equal(stored.size,stock.length);
        assert.ok(bag.every(uid=>stored.has(uid)));
        runs++;
      }
    }
    assert.equal(runs,sites.length*2);
    t.diagnostic(JSON.stringify({runs,battles,bounties,restores,gear,hash:log.digest('hex')}));
  }
  assert.equal(regions.size,20);
});
