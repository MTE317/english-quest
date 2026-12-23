import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { skillMaxLevel } from '../js/growth.js';
import { autoRecover, recoverySummary, recoveryNeed, recoverySkills, PHASES } from '../js/auto-recovery.js';

const data = realGameData();

function party({ healer = 'white_mage', skills = ['white_mage_A01', 'white_mage_A02', 'white_mage_A03', 'white_mage_A04'] } = {}) {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.facilities = { ...(game.facilities ?? {}), item_shop: 1 };
  const m = game.party[2];
  m.job = healer;
  m.loadout = { actions: [], passives: [], ultimate: null };
  m.skillLevels = {};
  for (const id of skills) {
    const skill = data.skills.get(id);
    m.learned = [...new Set([...m.learned, id])];
    m.skillLevels[id] = 1;
    if (skill.isFinal) m.loadout.ultimate = id;
    else m.loadout[skill.kind === 'passive' ? 'passives' : 'actions'].push(id);
  }
  for (const member of game.party) { member.lv = 20; member.hp = maxHp(data, member); member.mp = maxMp(data, member); }
  game.items = {};
  return game;
}
const hurt = (data, member, rate) => { member.hp = Math.max(1, Math.round(maxHp(data, member) * rate)); };

test('蘇生 → 状態異常 → HP → MP の順に、セット中の魔法を優先して足りない分を道具で補う', () => {
  const game = party();
  game.party[0].hp = 0;
  game.party[1].persist = ['poison']; game.party[1].persistState = { poison: { turns: 3, n: 1 } };
  game.party[3].persist = ['curse'];
  for (const index of [1, 2, 3, 4, 5]) hurt(data, game.party[index], 0.3);
  for (const member of game.party) member.mp = Math.round(maxMp(data, member) / 2);
  game.items = { potion: 20, ether: 10, panacea: 1, revive_salts: 1 };
  const report = autoRecover(data, game);
  const phases = report.steps.map(step => step.phase);
  // 段階は前に戻らない（MPを道具で戻した後、また魔法で回復することはある）
  const firstMp = phases.indexOf('mp');
  assert.ok(phases.indexOf('revive') < phases.indexOf('cure') && phases.indexOf('cure') < phases.indexOf('hp'));
  assert.ok(firstMp > phases.indexOf('hp'));
  assert.equal(report.steps.find(step => step.phase === 'revive').type, 'skill', '蘇生は魔法を先に使う');
  assert.ok(report.steps.some(step => step.phase === 'cure' && step.type === 'item' && step.text.startsWith('万能薬')), '呪いは道具で治す');
  assert.equal(game.items.revive_salts, 1, '魔法で蘇生できたので気付け薬は使わない');
  const after = recoveryNeed(data, game);
  assert.equal(after.ko, 0);
  assert.equal(after.statuses, 0);
  assert.equal(after.hp, 0);
  assert.equal(report.capped, false);
});

test('1回押せば止まる所まで回復し、もう一度押しても何もしない', () => {
  const game = party();
  for (const member of game.party) { hurt(data, member, 0.2); member.mp = 5; }
  game.items = { potion: 3, ether: 8 };
  const first = autoRecover(data, game);
  assert.ok(first.steps.length > 0);
  const second = autoRecover(data, game);
  assert.deepEqual(second.steps, []);
});

test('MPを回復する手段は道具だけ。MPを渡す・生む技能や、戦闘ごとの資源・品物を使う技能は使わない', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  const jobs = ['bard', 'shrine_maiden', 'merchant', 'apothecary', 'cook', 'white_mage'];
  game.party.forEach((m, i) => {
    m.job = jobs[i]; m.loadout = { actions: [], passives: [], ultimate: null }; m.skillLevels = {};
    for (const s of data.skills.values()) if (s.job === m.job) {
      m.learned = [...new Set([...m.learned, s.id])]; m.skillLevels[s.id] = skillMaxLevel(s);
      if (s.isFinal) m.loadout.ultimate = s.id; else m.loadout[s.kind === 'passive' ? 'passives' : 'actions'].push(s.id);
    }
    m.lv = 30; m.hp = Math.round(maxHp(data, m) / 3); m.mp = Math.round(maxMp(data, m) / 2); m.ultimateGauge = 100;
  });
  game.items = { potion: 5 };
  const usable = recoverySkills(data, game).map(entry => entry.skill.id);
  for (const id of ['bard_A05', 'shrine_maiden_A09', 'merchant_A03', 'merchant_A09', 'apothecary_A01', 'apothecary_A06', 'cook_A05', 'merchant_U01'])
    assert.ok(!usable.includes(id), id);
  const before = game.party.map(m => m.mp);
  const report = autoRecover(data, game);
  assert.ok(report.steps.every(step => step.phase !== 'mp' || step.type === 'item'));
  // MPを戻す道具を持っていないので、誰のMPも増えない
  game.party.forEach((m, i) => assert.ok(m.mp <= before[i], m.job));
  assert.ok(game.party.every(m => m.ultimateGauge === 100), '奥義ゲージは変わらない');
});

test('戦闘の外で魔法を唱えても、術者の状態異常の残り回数は減らない（唱えて異常を消す抜け道にしない）', () => {
  const game = party({ skills: ['white_mage_A01'] });
  const healer = game.party[2];
  healer.persist = ['blind'];
  healer.persistState = { blind: { turns: 1, n: 1 } };
  hurt(data, game.party[0], 0.2);
  const report = autoRecover(data, game);
  assert.ok(report.steps.some(step => step.text.includes('癒しの光')));
  assert.deepEqual(healer.persist, ['blind']);
  assert.equal(healer.persistState.blind.turns, 1);
});

test('お金・倉庫・図鑑は変わらず、道具は使った回数だけ減る', () => {
  const game = party();
  for (const member of game.party) { hurt(data, member, 0.1); member.mp = 0; }
  game.items = { potion: 10, ether: 10 };
  game.gold = 777;
  const snapshot = structuredClone({ gold: game.gold, storage: game.storage, catalog: game.catalog, items: game.items });
  const report = autoRecover(data, game);
  assert.equal(game.gold, snapshot.gold);
  assert.deepEqual(game.storage, snapshot.storage);
  assert.deepEqual(game.catalog, snapshot.catalog);
  const used = Object.entries(snapshot.items).reduce((sum, [id, n]) => sum + n - (game.items[id] ?? 0), 0);
  assert.equal(used, report.steps.filter(step => step.type === 'item').length);
});

test('HP・MPには今の道具屋で買える道具だけを使い、効き目の半分以上が無駄になる時は使わない。蘇生・治療は手持ちから使う', () => {
  const game = party({ skills: [] });
  game.facilities.item_shop = 1; // 回復薬・魔力の水・気付け薬・毒消しは買える。上回復薬・万能薬は買えない
  const [a, b, c, d] = game.party;
  a.hp = maxHp(data, a) - 50; // 回復薬（150）では半分以上が無駄
  b.hp = maxHp(data, b) - 300;
  c.hp = 0;
  d.persist = ['curse'];
  game.items = { hi_potion: 5, potion: 5, life_drop: 1, panacea: 1 };
  autoRecover(data, game);
  assert.equal(game.items.hi_potion, 5, '上回復薬（今は買えない）はHP回復に使わない');
  assert.equal(game.items.life_drop, undefined, '蘇生は手持ちの命の雫を使う');
  assert.equal(game.items.panacea, undefined, '呪いは手持ちの万能薬で治す');
  assert.equal(a.hp, maxHp(data, a) - 50, '少しだけ減っている時は回復薬を使わない');
  assert.ok(b.hp >= maxHp(data, b) - 75);
});

test('回復が不要な時・手段がない時は、その旨だけを伝える', () => {
  const game = party({ skills: [] });
  assert.deepEqual(recoverySummary(autoRecover(data, game)), ['回復が必要な仲間はいません。']);
  hurt(data, game.party[0], 0.5);
  assert.deepEqual(recoverySummary(autoRecover(data, game)), ['使える回復魔法・道具がありません。']);
});

test('念のための回数の上限に達したら止まり、上限に達したことを返す', () => {
  const game = party();
  for (const member of game.party) hurt(data, member, 0.05);
  game.items = { potion: 50 };
  const report = autoRecover(data, game, { maxSteps: 3 });
  assert.equal(report.steps.length, 3);
  assert.equal(report.capped, true);
  assert.deepEqual(PHASES, ['revive', 'cure', 'hp', 'mp']);
});

test('道具を使わない場合も魔法は使い、MP不足・蘇生・治療でも所持品を減らさない', () => {
  const game = party();
  game.items = { potion: 8, ether: 10, revive_salts: 3, panacea: 2 };
  hurt(data, game.party[0], 0.3);
  const stock = { ...game.items };
  const report = autoRecover(data, game, { useItems: false });
  assert.ok(report.steps.some(step => step.type === 'skill'));
  assert.deepEqual(game.items, stock);
  for (const member of game.party) member.mp = 0;
  game.party[0].hp = 0;
  game.party[1].persist = ['poison'];
  hurt(data, game.party[4], 0.2);
  const before = structuredClone(game);
  const blocked = autoRecover(data, game, { useItems: false });
  assert.deepEqual(blocked.steps, []);
  assert.deepEqual(game, before);
  assert.match(recoverySummary(blocked).join(''), /道具は使いません/);
  const normal = structuredClone(game);
  assert.deepEqual(autoRecover(data, game), autoRecover(data, normal, { useItems: true }));
  assert.deepEqual(game, normal);
  assert.notDeepEqual(game.items, stock);
});
