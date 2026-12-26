import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { battleRewards, makeEnemy } from '../../js/battle.js';
import { gainXp, levelCap, maxHp, maxMp, xpToNext } from '../../js/character.js';
import { afterBattle, startNextBattle, startRun } from '../../js/dungeon.js';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';

import { ORIGINAL_XP_EXPR, SMOOTH_XP_EXPR } from './reference.mjs';
const live = await loadLiveData();
const oldFormula = ORIGINAL_XP_EXPR;
const candidateFormula = SMOOTH_XP_EXPR;
const withThreshold = xp_to_next => ({ ...live, balance: { ...live.balance, player: {
  ...live.balance.player, level_cap: 99, xp_to_next, xp_to_next_overrides: undefined,
} } });
const legacy = withThreshold(oldFormula);
// Preview runs against cloned balance; release CI reads the actual public data.
const release = process.env.EQ_STEP25_LIVE === '1';
const data = release ? live : withThreshold(candidateFormula);
const party = source => createNewGame(source, defaultPartySpecs(source));
const xpFields = ({ lv, xp }) => ({ lv, xp });
const expedition = { dungeonId: 'map1_grassland', stoneId: '00', seed: 192 };

test('published level-based curve or historical C-prime matches every rounded threshold up to the cap', () => {
  assert.equal(levelCap(data), release ? 120 : 99);
  const old = lv => Math.round(37.5 * lv ** 1.5);
  const original=JSON.parse(readFileSync(new URL('../../../data/balance.json',import.meta.url),'utf8').replace(/^\uFEFF/,'')).player.xp_to_next_overrides;
  const anchors=[[49,1927],[59,2400],[60,2440],[70,2600],[80,3060],[90,3420],[100,3990],[110,4370],[119,4960]];
  for (let lv = 1; lv <= levelCap(data); lv++) {
    let expected;
    if (!release) expected=lv<10?old(lv):Math.max(Math.round(old(lv)/2),old(9)+25*(lv-9));
    else if(lv<10||lv===120) expected=(10+2*lv)*(lv<=10?lv+5:15+Math.floor((lv-11)/20));
    else if(lv<=49) expected=original.values[lv-original.first_level];
    else {
      const j=anchors.findIndex(([l])=>l>=lv),[l,v]=anchors[j-1],[r,w]=anchors[j];
      expected=Math.round(v+(w-v)*(lv-l)/(r-l));
    }
    assert.equal(xpToNext(data,lv),expected,'level '+lv);
    if(lv>1) assert(xpToNext(data,lv)>xpToNext(data,lv-1),'level '+lv);
  }
  if (!release) assert.deepEqual(Array.from({ length: 8 }, (_, i) => xpToNext(data, 9 + i)), [1013, 1038, 1063, 1088, 1113, 1138, 1163, 1200]);
});

test('one award can level multiple times; preserves HP/MP deficits and does not revive', () => {
  const alive = party(data).party[0];
  alive.lv = 9;
  alive.xp = xpToNext(data, 9) - 13;
  alive.hp = maxHp(data, alive) - 12;
  alive.mp = maxMp(data, alive) - 7;
  const dead = structuredClone(alive);
  dead.hp = 0;
  const awarded = 13 + xpToNext(data, 10) + xpToNext(data, 11) + 5;
  for (const m of [alive, dead]) {
    assert.equal(gainXp(data, m, awarded), 3);
    assert.deepEqual(xpFields(m), { lv: 12, xp: 5 });
    assert.equal(m.mp, maxMp(data, m) - 7);
  }
  assert.equal(alive.hp, maxHp(data, alive) - 12);
  assert.equal(dead.hp, 0);
});

test('The configured cap reached after multiple levels discards overflow and never raises the cap', () => {
  const m = party(data).party[0];
  const cap = levelCap(data);
  m.lv = cap - 2;
  m.xp = 1;
  m.hp = maxHp(data,m) - 1;
  m.mp = maxMp(data,m) - 1;
  assert.equal(gainXp(data, m, xpToNext(data,cap - 2) + xpToNext(data,cap - 1) + 950), 2);
  assert.deepEqual(xpFields(m), { lv: cap, xp: 0 });
  assert.equal(gainXp(data, m, 1000), 0);
  assert.deepEqual(xpFields(m), { lv: cap, xp: 0 });
  assert.equal(m.hp, maxHp(data, m) - 1);
  assert.equal(m.mp, maxMp(data, m) - 1);
});

test('changing thresholds does not change same-state battle EXP/overlevel or XP for KO members', () => {
  const game = party(data);
  const enemy = makeEnemy(data, 'slime');
  for (const [i, m] of game.party.entries()) {
    m.lv = enemy.lv + [0,0,2,2,5,5][i];
    m.equip = {};
    m.loadout = null;
    m.hp = i % 2 ? 0 : 1;
  }
  const battle = { enemies: [enemy], allies: game.party.map(() => ({ statuses: {} })) };
  const a = battleRewards(legacy, game, battle);
  const c = battleRewards(data, game, battle);
  assert.deepEqual(c, a);
  assert(c.xp[0] > 0);
  assert.equal(c.xp[1], c.xp[0], 'KO still earns EXP');
  assert.equal(c.xp[2], Math.round(c.xp[0] * .75));
  assert.equal(c.xp[3], c.xp[2], 'KO still earns overlevel-adjusted EXP');
  assert.deepEqual(c.xp.slice(4), [0,0]);
  assert(c.ap[0] > 0);
  assert.equal(c.ap[1], 0);
});

test('old remainder is not normalized at town load, or at mid-expedition reload/wipe', () => {
  const storage = new MemoryStorage();
  let session = new GameSession({ storage });
  const game = party(legacy);
  game.party.forEach(m => { m.lv = 10; m.xp = 1100; m.hp = maxHp(legacy,m); m.mp = maxMp(legacy,m); });
  session.startNew(game);
  session = new GameSession({ storage });
  normalizeSessionGame(data, session);
  const assertLegacy = s => assert(s.game.party.every(m => m.lv === 10 && m.xp === 1100));
  assertLegacy(session);
  startRun(data, session, expedition);
  startNextBattle(data, session);
  session = new GameSession({ storage });
  normalizeSessionGame(data, session);
  assertLegacy(session);
  session.run.battle.result = 'lose';
  for (const m of session.game.party) m.hp = 0;
  const report = afterBattle(data, session);
  assert.equal(report.wiped, true);
  session = new GameSession({ storage });
  normalizeSessionGame(data, session);
  assertLegacy(session);
});

test('a real positive EXP award consumes a legacy remainder through normal settlement, without resurrecting a KO member', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const game = party(legacy);
  game.party.forEach(m => { m.lv = 10; m.xp = 1100; m.hp = maxHp(legacy,m); m.mp = maxMp(legacy,m); });
  session.startNew(game);
  startRun(data,session,expedition);
  startNextBattle(data,session);
  session.run.battle.result = 'win';
  for (const e of session.run.battle.enemies) { e.lv = 10; e.hp = 0; } // fixture makes the award positive; does not alter enemy data
  session.game.party[0].hp = 0;
  const report = afterBattle(data,session);
  assert.equal(report.result, 'win');
  assert(report.growth[0].xp > 0);
  let expectedLv = 10, expectedXp = 1100 + report.growth[0].xp;
  while (expectedXp >= xpToNext(data, expectedLv)) expectedXp -= xpToNext(data, expectedLv++);
  assert.equal(report.growth[0].levels, expectedLv - 10);
  assert.deepEqual(xpFields(session.game.party[0]), { lv: expectedLv, xp: expectedXp });
  assert.equal(session.game.party[0].hp, 0);
});

test('a native overlevel win with zero EXP does not level an imported legacy remainder', { skip: !release }, () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const game = party(legacy);
  game.party.forEach(m => { m.lv = 10; m.xp = 1100; m.hp = maxHp(legacy,m); m.mp = maxMp(legacy,m); });
  session.startNew(game);
  startRun(data,session,expedition);
  startNextBattle(data,session);
  session.run.battle.result = 'win';
  for (const enemy of session.run.battle.enemies) enemy.hp = 0; // actual early-grassland enemy levels provide zero EXP
  const report = afterBattle(data,session);
  assert.equal(report.result, 'win');
  assert(report.growth.every(({ xp }) => xp === 0));
  assert(report.growth.some(({ ap }) => ap > 0));
  assert(report.growth.every(({ levels }) => levels === 0));
  assert(session.game.party.every(({ lv, xp }) => lv === 10 && xp === 1100));
  const reopened = new GameSession({ storage });
  assert(reopened.game.party.every(({ lv, xp }) => lv === 10 && xp === 1100));
});
