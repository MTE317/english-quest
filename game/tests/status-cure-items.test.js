import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { curedBy } from '../js/battle.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { useItemOutsideBattle } from '../js/dungeon.js';

const data = realGameData({ world: true });
const cureItems = [...data.items.values()].filter(it => it.effect === 'cure_status' && it.source === '店');
const curesOf = it => [...data.statusEffects.values()].filter(st => curedBy(st, it.name)).map(st => st.id).sort();

test('状態異常の道具は、決めた組み合わせだけを治し、道具屋Lvで段階的に増える', () => {
  const expect = {
    antidote: [1, 'poison|toxic'], blood_salve: [1, 'bleed|burn'], numb_remedy: [1, 'bind|paralysis'], eye_drops: [1, 'blind|confusion'],
    wake_herb: [2, 'freeze|sleep'], throat_drop: [2, 'seal|silence'], courage_nut: [2, 'fear'],
    purify_draught: [3, 'bleed|burn|poison|toxic'], awaken_draught: [3, 'bind|freeze|paralysis|sleep'],
    clarity_draught: [3, 'blind|confusion|fear|seal|silence'],
  };
  for (const [id, [rank, ids]] of Object.entries(expect)) {
    const it = data.items.get(id);
    assert.equal(it.shopRank, rank, id);
    assert.deepEqual(curesOf(it), ids.split('|'), id);
  }
  const panacea = data.items.get('panacea');
  assert.equal(panacea.shopRank, 5);
  assert.deepEqual(curesOf(panacea), [...data.statusEffects.keys()].sort(), '万能薬はすべて治す');
  // 道具屋Lv3までで、戦闘中に残る状態異常（自然に治る・正解で治るもの以外、持ち越す重いもの以外）は道具で治せる
  const byLv3 = cureItems.filter(it => it.shopRank <= 3);
  for (const st of data.statusEffects.values()) {
    if (['stun', 'taunt', 'charm', 'curse', 'petrify', 'weaken', 'doom'].includes(st.id)) continue;
    assert.ok(byLv3.some(it => curedBy(st, it.name)), st.id);
  }
});

test('遠征中に使うと、持ち越した状態異常のうち治せるものだけが治る', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  const m = game.party[0];
  m.persist = ['curse', 'petrify'];
  game.items = { panacea: 1 };
  useItemOutsideBattle(data, game, 'panacea', 0);
  assert.deepEqual(m.persist, []);
});
