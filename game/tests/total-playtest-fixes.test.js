// 2026-11 の総合テストで見つかった不具合の回帰テスト。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, relative } from 'node:path';
import { LearningStore, LEARNING_KEY, LEARNING_BROKEN_KEY, STORAGE_ERROR_EVENT, reportStorageError } from '../js/storage.js';
import { GameSession } from '../js/save.js';
import { Scheduler } from '../js/srs.js';
import { QuestionPicker } from '../js/picker.js';
import { MemoryStorage, readJson, realGameData, realLexicon, T0, DAY } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp, makeGear } from '../js/character.js';
import { createBattle, makeEnemy, setPending, resolvePending } from '../js/battle.js';
import { allyEffectEntries } from '../js/ui/battle-view.js';

const sch = new Scheduler(readJson('srs.json'));
const day = sch.dayOf(T0);
const answer = (store, id, correct, time = T0) => store.recordAnswer(id, sch.review(store.get(id), correct, time), sch.dayOf(time), correct);

// ---------------- 学習記録：別の画面・タブ・空の状態での上書き ----------------
test('先に開いた古い画面が保存しても、別の画面で増えた学習記録を消さない', () => {
  const mem = new MemoryStorage();
  const stale = new LearningStore(mem);
  const fresh = new LearningStore(mem);
  answer(fresh, 'w1', true);
  answer(fresh, 'w2', false);
  answer(stale, 'w3', true);
  const after = new LearningStore(mem);
  assert.deepEqual([...after.words.keys()].sort(), ['w1', 'w2', 'w3']);
  assert.deepEqual(after.dailyTotal(day), { answered: 3, correct: 2 });
  // 古い画面も最新の記録を取り込んでいる
  assert.ok(stale.get('w1'));
});

test('旧学習履歴を読み込み時に書き換えず、別画面から現行の学習記録と一緒に保存できる', () => {
  const mem = new MemoryStorage();
  const empty = new LearningStore(mem);
  const player = new LearningStore(mem);
  for (let i = 0; i < 20; i++) answer(player, `w${i}`, i % 3 !== 0);
  const archive = {
    read: ['stone-1'],
    awakened: { '00': { day: 15 } },
    exams: { 'promotion:D': { wordPassed: true }, 'awakening:01': { passedDay: 16 } },
  };
  const before = JSON.stringify({ ...JSON.parse(mem.getItem(LEARNING_KEY)), ...archive });
  mem.setItem(LEARNING_KEY, before);
  const loaded = new LearningStore(mem);
  assert.equal(mem.getItem(LEARNING_KEY), before, '旧履歴の読み込みだけで保存を発生させない');
  assert.equal(loaded.isRead('stone-1'), true);

  answer(empty, 'w20', true);
  const after = new LearningStore(mem);
  const serialized = JSON.parse(mem.getItem(LEARNING_KEY));
  assert.equal(after.size, 21);
  assert.equal(after.dailyTotal(day).answered, 21);
  assert.equal(after.isRead('stone-1'), true);
  for (const [key, value] of Object.entries(archive)) assert.deepEqual(serialized[key], value);
});

test('新規の学習記録は廃止機能の項目を作らず、別タブで消去した履歴は復活しない', () => {
  const mem = new MemoryStorage();
  const a = new LearningStore(mem);
  answer(a, 'initial', true);
  const fresh = JSON.parse(mem.getItem(LEARNING_KEY));
  for (const key of ['read', 'awakened', 'exams']) assert.equal(Object.hasOwn(fresh, key), false);
  mem.setItem(LEARNING_KEY, JSON.stringify({ ...fresh, read: ['old-word'], awakened: { '00': { day: 15 } }, exams: { old: { passedDay: 15 } } }));
  const stale = new LearningStore(mem);
  assert.equal(stale.isRead('old-word'), true);
  new LearningStore(mem).clear();
  answer(stale, 'new', true);
  assert.equal(new LearningStore(mem).isRead('old-word'), false);
  for (const key of ['read', 'awakened', 'exams']) assert.equal(Object.hasOwn(JSON.parse(mem.getItem(LEARNING_KEY)), key), false);
});

test('同じ語は新しい回答の記録を残し、古い画面の読み込み時点の記録で戻さない', () => {
  const mem = new MemoryStorage();
  const first = new LearningStore(mem);
  answer(first, 'w1', true, T0);
  const stale = new LearningStore(mem);
  answer(first, 'w1', true, T0 + 3 * DAY);
  const newest = first.get('w1');
  answer(stale, 'w2', true, T0 + 3 * DAY);
  assert.deepEqual(new LearningStore(mem).get('w1'), newest);
});

test('古い画面が記録を減らして上書きしても、次の保存で知っている記録を戻す', () => {
  const mem = new MemoryStorage();
  const player = new LearningStore(mem);
  for (let i = 0; i < 5; i++) answer(player, `w${i}`, true);
  // 修正前の版の画面が古い内容を書いた状態
  mem.setItem(LEARNING_KEY, JSON.stringify({ v: 2, words: {}, everLearned: [], daily: {}, read: [], awakened: {}, exams: {} }));
  answer(player, 'w5', true);
  const after = new LearningStore(mem);
  assert.equal(after.size, 6);
  assert.equal(after.dailyTotal(day).answered, 6);
});

test('「すべて消す」は他の画面に伝わり、古い画面の記録で復活しない', () => {
  const mem = new MemoryStorage();
  const a = new LearningStore(mem);
  answer(a, 'old', true);
  const b = new LearningStore(mem);
  b.clear();
  answer(a, 'after-clear', true);
  const after = new LearningStore(mem);
  assert.deepEqual([...after.words.keys()], ['after-clear']);
  assert.equal(after.dailyTotal(day).answered, 1);
  assert.equal(new LearningStore(mem).get('old'), null);
});

test('保存の失敗（容量不足など）で例外を投げず、次の保存で書き込む', () => {
  const mem = new MemoryStorage();
  let fail = true;
  const storage = {
    getItem: k => mem.getItem(k),
    setItem: (k, v) => { if (fail) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } mem.setItem(k, v); },
    removeItem: k => mem.removeItem(k),
  };
  const store = new LearningStore(storage);
  assert.doesNotThrow(() => answer(store, 'w1', true));
  assert.ok(store.saveError);
  assert.equal(mem.getItem(LEARNING_KEY), null);
  fail = false;
  answer(store, 'w2', true);
  const after = new LearningStore(mem);
  assert.deepEqual([...after.words.keys()].sort(), ['w1', 'w2']);
  assert.equal(after.dailyTotal(day).answered, 2);
  assert.equal(store.saveError, null);
});

test('保存の失敗は画面に知らせる出来事として送る', () => {
  const events = [];
  const previous = globalThis.dispatchEvent;
  globalThis.dispatchEvent = event => events.push(event);
  try { reportStorageError('learning', new Error('quota')); }
  finally { if (previous) globalThis.dispatchEvent = previous; else delete globalThis.dispatchEvent; }
  assert.equal(events.length, 1);
  assert.equal(events[0].type, STORAGE_ERROR_EVENT);
  assert.equal(events[0].detail.kind, 'learning');
});

test('読めない学習記録は別の場所に写して残し、新しい記録を始められる', () => {
  const mem = new MemoryStorage();
  mem.setItem(LEARNING_KEY, '{"v":2,"words":{"w1":[1,2');
  const store = new LearningStore(mem);
  assert.equal(store.size, 0);
  assert.equal(mem.getItem(LEARNING_BROKEN_KEY), '{"v":2,"words":{"w1":[1,2');
  answer(store, 'w9', true);
  assert.equal(new LearningStore(mem).size, 1);
  assert.equal(mem.getItem(LEARNING_BROKEN_KEY), '{"v":2,"words":{"w1":[1,2');
});

test('ゲームのセーブも容量不足で例外を投げず、戦闘の処理を止めない', () => {
  const storage = { m: new Map(), full: false, getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); this.m.set(k, v); }, removeItem(k) { this.m.delete(k); } };
  const session = new GameSession({ storage, now: () => T0 });
  assert.equal(session.startNew({ day: 1, gold: 0 }), true);
  storage.full = true;
  assert.equal(session.save(), false);
  assert.doesNotThrow(() => session.update(g => { g.gold += 1; }));
  assert.equal(session.game.gold, 1);
});

// ---------------- 出題：保存から再開した状態に消えた項目がある ----------------
test('保存した出題の状態に教材から消えた項目があっても、出題を続ける', () => {
  const lex = realLexicon();
  const store = new LearningStore(new MemoryStorage());
  const stoneId = lex.stones[0].id;
  const base = new QuestionPicker({ lex, store, scheduler: sch, stoneId, nowMs: T0 }).toState();
  const picker = new QuestionPicker({ lex, store, scheduler: sch, stoneId, nowMs: T0,
    state: { ...base, dueQueue: ['removed-1', 'removed-2'], retry: [{ id: 'removed-3', after: 0 }] } });
  for (let i = 0; i < 5; i++) {
    const next = picker.next();
    assert.ok(next?.word, `${i}問目`);
    assert.ok(lex.wordsById.has(next.word.id));
  }
});

// ---------------- 伝説職：勇気・覇気・身代わりの数値 ----------------
const data = realGameData();
function legendary(job) {
  const party = defaultPartySpecs(data); party[0].job = job;
  const game = createNewGame(data, party); game.facilities.temple = 10;
  const weapon = [...data.equipment.values()].find(x => x.slot === 'weapon' && x.kind === (job === 'overlord' ? 'axe' : 'sword') && !x.unique)
    ?? [...data.equipment.values()].find(x => x.slot === 'weapon' && !x.unique);
  game.party[0].equip.weapon = makeGear(game, weapon.id);
  for (const m of game.party) { m.lv = 25; m.hp = maxHp(data, m); m.mp = maxMp(data, m); }
  const enemy = Object.assign(makeEnemy(data, 'goblin', { lv: 1 }), { skillProfile: null, hp: 1e8, maxHp: 1e8, spd: 0 });
  const b = createBattle(data, game, { enemies: [enemy], seed: 7 }); b.round = 1;
  return { game, b, m: game.party[0] };
}
function teach(c, id) {
  const s = data.skills.get(id);
  c.m.learned = [...new Set([...c.m.learned, id])]; c.m.skillLevels ??= {}; c.m.skillLevels[id] = 1;
  const key = s.kind === 'passive' ? 'passives' : 'actions';
  c.m.loadout[key] = [...new Set([...c.m.loadout[key], id])];
}
function act(c, actor, action) {
  c.game.party[actor].mp = 999;
  c.b.turn = { side: 'ally', i: actor, bleedProcessed: true };
  setPending(c.b, action, {});
  resolvePending(data, c.game, c.b, true);
}

test('勇者の守護の光を勇気0で使っても勇気がNaNにならず、その後も勇気を得られる', () => {
  const c = legendary('hero'); teach(c, 'hero_A05');
  assert.equal(c.b.allies[0].heroCourage, undefined);
  act(c, 0, { type: 'skill', skillId: 'hero_A05', target: 1 });
  assert.equal(c.b.allies[0].heroCourage, 0);
  act(c, 0, { type: 'skill', skillId: 'hero_A05', target: 1, spendCourage: true });
  assert.equal(c.b.allies[0].heroCourage, 0);
});

test('覇王の進軍の盾を覇気0で使っても覇気がNaNにならない', () => {
  const c = legendary('overlord'); teach(c, 'overlord_A08');
  act(c, 0, { type: 'skill', skillId: 'overlord_A08', target: null, spendHaki: false });
  assert.equal(c.b.allies[0].overlordHaki, 0);
});

test('身代わりの誓いは護衛対象が行動しても数え減らさず、保存して再開しても同じく残る', () => {
  const c = legendary('hero'); teach(c, 'hero_A02');
  act(c, 0, { type: 'skill', skillId: 'hero_A02', target: 1 });
  const cover = () => c.b.allies[0].masterCover;
  assert.ok(cover());
  act(c, 1, { type: 'attack', target: 0 });
  assert.ok(cover(), '継続して遊んだ場合');
  assert.ok(!Number.isNaN(cover().remaining));
  // 閉じて開き直した（JSONで保存・復元した）場合も同じ
  c.b = JSON.parse(JSON.stringify(c.b));
  act(c, 1, { type: 'attack', target: 0 });
  assert.ok(cover(), '保存から再開した場合');
  const labels = allyEffectEntries(data, c.game, c.b, 1).map(entry => entry.text ?? entry.label ?? String(entry));
  assert.ok(JSON.stringify(allyEffectEntries(data, c.game, c.b, 1)).includes('がかばう（次の1回）'), JSON.stringify(labels));
});

// ---------------- モジュールの重複読み込み ----------------
test('同じモジュールは全ページで同じ ?v= で読み込み、重複して実行しない', () => {
  const game = fileURLToPath(new URL('..', import.meta.url));
  const files = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      const rel = relative(game, file);
      if (/^(tests|verification|node_modules)\b/.test(rel)) continue;
      if (statSync(file).isDirectory()) walk(file);
      else if (/\.(js|html)$/.test(name)) files.push(file);
    }
  };
  walk(game);
  const jsRef = /(?:\bfrom|\bimport)\s*\(?\s*(['"])(\.{1,2}\/[^'"\n]+?\.js)(\?[^'"\n]*)?\1/g;
  const htmlRef = /<script[^>]*\bsrc=(["'])(js\/[^"'\n]+?\.js)(\?[^"'\n]*)?\1/g;
  const versions = new Map();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    // HTML は <script src> と、ページ内に直接書いた import の両方を確かめる。
    const refs = file.endsWith('.html') ? [...text.matchAll(htmlRef), ...text.matchAll(jsRef)] : text.matchAll(jsRef);
    for (const m of refs) {
      const target = relative(game, normalize(join(dirname(file), m[2])));
      if (!versions.has(target)) versions.set(target, new Map());
      versions.get(target).set(m[3] ?? '', relative(game, file));
    }
  }
  const duplicated = [...versions].filter(([, v]) => v.size > 1)
    .map(([target, v]) => `${target}: ${[...v].map(([q, f]) => `${q || '(なし)'} ← ${f}`).join(' / ')}`);
  assert.deepEqual(duplicated, []);
});

// ---------------- 画面で選べる技能が、実行時に「使えなかった」にならない ----------------
import { actionOptions, targetKind } from '../js/battle.js';

test('味方全体・敵全体の技能は、画面と同じく対象なしで実行しても対象の選び直しを求めない', () => {
  const refused = [];
  for (const skill of data.skills.values()) {
    if (skill.kind === 'passive') continue;
    const kind = targetKind(data, { type: 'skill', skillId: skill.id });
    if (!['allies', 'enemies', 'self', 'none'].includes(kind)) continue;
    // 人数指定・囮の味方など、画面が別に選ばせる技能は対象外
    const rules = skill.effect.rules ?? {};
    if (rules.orders_party || rules.decoy_ultimate || rules.civic_transfer || rules.proxy_attack || rules.move_blessing || skill.effect.select_targets) continue;
    const c = legendary(skill.job);
    c.m.learned = [...new Set([...c.m.learned, skill.id])]; c.m.skillLevels = { ...(c.m.skillLevels ?? {}), [skill.id]: 1 };
    if (skill.isFinal) c.m.loadout.ultimate = skill.id; else c.m.loadout.actions = [...new Set([...c.m.loadout.actions, skill.id])];
    c.m.ultimateGauge = 100;
    Object.assign(c.b.allies[0], { heroCourage: 3, overlordHaki: 3, saintMiracles: 3 });
    const entry = [...actionOptions(data, c.game, c.b, 0).skills, actionOptions(data, c.game, c.b, 0).ultimate].find(e => e?.skill.id === skill.id);
    if (!entry || entry.reason) continue; // 準備の要る技能はメニューで押せない
    const action = { type: 'skill', skillId: skill.id, target: null, ...(entry.elements.length ? { element: entry.elements[0] } : {}) };
    act(c, 0, action);
    const line = c.b.log.find(text => text.startsWith(`${skill.name}は使えなかった`));
    if (line && /選んで|選ぶ/.test(line)) refused.push(`${skill.id}: ${line}`);
  }
  assert.deepEqual(refused, []);
});

test('覇王の攻撃技能は敵にダメージを与え、覇気の檄は敵を攻撃しない（else の結び付きの誤り）', () => {
  for (const [id, damages] of [['overlord_A01', true], ['overlord_A03', true], ['overlord_A09', true], ['overlord_A05', false]]) {
    const c = legendary('overlord'); teach(c, id);
    c.b.allies[0].overlordHaki = 3;
    c.b.enemies[0].evasion = 0;
    const before = c.b.enemies[0].hp;
    act(c, 0, { type: 'skill', skillId: id, target: 0 });
    assert.equal(c.b.enemies[0].hp < before, damages, id);
  }
  const c = legendary('overlord'); teach(c, 'overlord_A08');
  act(c, 0, { type: 'skill', skillId: 'overlord_A08', target: null });
  assert.ok(c.b.allies.every((ally, index) => c.game.party[index].hp <= 0 || ally.masterEffects?.overlord_A08?.shield > 0));
});

test('使い魔の型・皿の味は今と同じものを選べず、MPを渡せない味方と印のない敵は対象にできない', () => {
  const witch = legendary('witch'); teach(witch, 'witch_A05');
  witch.b.allies[0].familiar = { mode: 'pursuit', uses: 3, remaining: 3 };
  const familiar = actionOptions(data, witch.game, witch.b, 0).skills.find(e => e.skill.id === 'witch_A05');
  assert.ok(!familiar.elements.includes('pursuit'));

  const merchant = legendary('merchant'); teach(merchant, 'merchant_A03');
  merchant.game.party[1].mp = maxMp(data, merchant.game.party[1]);
  merchant.game.party[2].mp = 0;
  const transfer = actionOptions(data, merchant.game, merchant.b, 0).skills.find(e => e.skill.id === 'merchant_A03');
  assert.ok(transfer.allyTargetReasons[0]);
  assert.ok(transfer.allyTargetReasons[1]);
  assert.equal(transfer.allyTargetReasons[2], '');

  const archaeologist = legendary('archaeologist'); teach(archaeologist, 'archaeologist_A05');
  const decode = actionOptions(data, archaeologist.game, archaeologist.b, 0).skills.find(e => e.skill.id === 'archaeologist_A05');
  assert.equal(decode.targetReasons[0], '鑑定印がない');
  archaeologist.b.enemies[0].civicMarks = { 0: { remaining: 2 } };
  assert.equal(actionOptions(data, archaeologist.game, archaeologist.b, 0).skills.find(e => e.skill.id === 'archaeologist_A05').targetReasons[0], '');
});

test('錬金術師の中和障壁は反応槽にある属性だけ、反応組み替えは先頭と別の属性だけを選べる', () => {
  const c = legendary('alchemist'); teach(c, 'alchemist_A07'); teach(c, 'alchemist_A08');
  Object.assign(c.b.allies[0], { trioInitialized: true, reagents: [{ element: 'ice' }, { element: 'ice' }] });
  const options = actionOptions(data, c.game, c.b, 0).skills;
  assert.deepEqual(options.find(e => e.skill.id === 'alchemist_A07').elements, ['ice']);
  assert.ok(!options.find(e => e.skill.id === 'alchemist_A08').elements.includes('ice'));
});
