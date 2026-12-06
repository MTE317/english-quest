import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { computeStats, equipmentAttackPreview, equipRecommended, makeGear, spellPower, weaponPower } from '../js/character.js';
import { createBattle, makeEnemy, resolvePending, setPending } from '../js/battle.js';
import { learnSkill, equipSkill, upgradeSkill } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY } from '../js/storage.js';

const fresh = data => createNewGame(data, defaultPartySpecs(data));

for (const rules of ['legacy', 'configured']) {
  const data = loadData({ rules });
  test(`${rules}: 全16武器種の威力・魔法補助・能力・プレビューは旧熟練度に依存しない`, () => {
    const game = fresh(data), member = game.party[0];
    for (const type of data.weaponTypes.values()) {
      member.equip.weapon = makeGear(game, `${type.id}_t1`);
      delete member.mastery;
      const values = () => {
        const { ref, ...preview } = equipmentAttackPreview(data, member);
        return {
          power: weaponPower(data, member, member.equip.weapon),
          spell: spellPower(data, member), stats: computeStats(data, member),
          preview, reference: ref?.(member.equip.weapon),
        };
      };
      const baseline = values();
      for (const kills of [30, 300, 999999]) {
        member.mastery = { [type.id]: kills };
        assert.deepEqual(values(), baseline, `${type.id}: ${kills}`);
      }
    }
  });

  test(`${rules}: 二刀流の主副武器とおすすめ装備が旧熟練度に引っ張られない`, () => {
    const game = fresh(data), member = game.party[0];
    member.learned = ['sword_saint_P06'];
    member.loadout = { actions: [], passives: ['sword_saint_P06'], ultimate: null };
    member.equip.weapon = makeGear(game, 'sword_t1');
    member.equip.offhand = makeGear(game, 'dagger_t1');
    game.storage.gear.push(makeGear(game, 'axe_t1', { enh: 2 }));
    const before = computeStats(data, member);
    const control = structuredClone(game);
    member.mastery = { sword: 300, dagger: 300, axe: 0 };
    assert.deepEqual(computeStats(data, member), before);
    equipRecommended(data, control, control.party[0]);
    equipRecommended(data, game, member);
    assert.deepEqual(member.equip, control.party[0].equip);
  });

  test(`${rules}: 同じ乱数の通常攻撃・魔法は旧熟練度の有無で同じ結果になり、撃破しても蓄積しない`, () => {
    for (const skillId of [null, 'black_mage_A01']) for (const hp of [1, 100000]) {
      const base = fresh(data), member = base.party[0];
      if (skillId) {
        member.job = 'black_mage'; member.learned = [skillId];
        member.loadout = { actions: [skillId], passives: [], ultimate: null };
        member.equip.weapon = makeGear(base, 'tome_t1');
        member.mp = 1000;
      }
      const play = game => {
        const enemy = Object.assign(makeEnemy(data, 'slime', { lv: 1 }), {
          maxHp: 100000, hp, def: 0, res: 0, evasion: 0,
          weak: [], resist: [], strongWeak: [], immune: [],
        });
        const battle = createBattle(data, game, { enemies: [enemy], seed: 412 });
        battle.round = 1; battle.turn = { side: 'ally', i: 0, bleedProcessed: true };
        setPending(battle, skillId ? { type: 'skill', skillId, target: 0 } : { type: 'attack', target: 0 }, {});
        resolvePending(data, game, battle, true);
        return battle.enemies[0].hp;
      };
      const old = structuredClone(base);
      old.party[0].mastery = { sword: 300, tome: 300 };
      const result = play(base);
      assert.equal(play(old), result);
      if (hp === 1) assert.equal(result, 0, '撃破まで実行する');
      else assert.ok(result < hp, '攻撃が実際に命中する');
      assert.equal(base.party[0].mastery, undefined);
      assert.deepEqual(old.party[0].mastery, { sword: 300, tome: 300 });
    }
  });

  test(`${rules}: 旧熟練度入りセーブを再開・再保存・全滅しても育成と装備・学習記録を保持する`, () => {
    const game = fresh(data), member = game.party[0];
    member.ap = 300;
    learnSkill(data, member, 'warrior_A01');
    upgradeSkill(data, member, 'warrior_A01');
    equipSkill(data, member, 'warrior_A01');
    member.lv = 12; member.xp = 37;
    member.masteredJobs = ['thief'];
    member.mastery = { sword: 300, dagger: 90 };
    const preserved = structuredClone(member);
    const storage = new MemoryStorage();
    storage.setItem(LEARNING_KEY, '{"unchanged":true}');
    let session = new GameSession({ storage });
    session.startNew(game);
    session.enterDungeon({ dungeonId: 'mossy_cave', stoneId: 'rs_1_001' });
    session = new GameSession({ storage });
    normalizeGame(data, session.game, session.run);
    assert.deepEqual(session.game.party[0], preserved);
    assert.deepEqual(session.run.snapshot.party[0], preserved);
    const normalized = structuredClone(session.game);
    normalizeGame(data, session.game, session.run);
    assert.deepEqual(session.game, normalized, '再読込で変化しない');
    session.save();
    session = new GameSession({ storage });
    session.wipe();
    session = new GameSession({ storage });
    normalizeGame(data, session.game);
    for (const key of ['lv', 'xp', 'ap', 'learned', 'skillLevels', 'loadout', 'equip', 'masteredJobs', 'mastery']) {
      assert.deepEqual(session.game.party[0][key], preserved[key], key);
    }
    assert.equal(storage.getItem(LEARNING_KEY), '{"unchanged":true}');
    const without = structuredClone(session.game.party[0]); delete without.mastery;
    assert.deepEqual(computeStats(data, session.game.party[0]), computeStats(data, without));
  });
}
