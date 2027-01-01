import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicAdventureData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession, BattleSettlementSaveError } from '../js/save.js';
import { SAVE_KEY, SAVE_VERSION } from '../js/save-format.js';
import { isFixedEquipmentGear } from '../js/fixed-equipment.js';
import { fixedEquipmentRun } from '../js/fixed-equipment-acquisition.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { startRun, startNextBattle, afterBattle, returnToTown } from '../js/dungeon.js';
import { nextTurn, setPending, resolvePending, collectBattleHits, createBattle, makeEnemy } from '../js/battle.js';
import { maxHp, maxMp } from '../js/character.js';
import { expeditionMagicStoneSnapshot } from '../js/magic-stone-state.js';
import { skillDetails } from '../js/ui/skill-details.js';
import { QuestionPicker } from '../js/picker.js';
import { DIRECTION, makePracticeQuestion } from '../js/quiz.js';
import { LearningStore, withLearningLock } from '../js/storage.js';
import { Scheduler } from '../js/srs.js';
import { MemoryStorage, seededRng, T0 } from './helpers.js';

const { data, catalog, srs } = await loadPublicAdventureData();

test('公開版のデータで固定装備・魔石・全地域・冒険用の単語を読み込む', () => {
  assert.equal(data.fixedEquipmentPublicRelease, true);
  assert.equal(data.currentBattleOnly, true);
  assert.equal(data.currentSkillCatalogOnly, true);
  assert.equal(data.currentWorldOnly, true);
  assert.equal(data.jobs.length, 50);
  assert.equal(data.skills.size, 895);
  assert.equal(data.worldRoutes.stones.length, 20);
  assert.equal(data.worldRoutes.nodes.filter(node => !node.pending).length, 123);

  const models = data.fixedEquipmentCatalog.models;
  assert.equal(new Set(models.map(m => m.id)).size, 1457);
  assert.equal(models.filter(m => m.category === 'weapon').length, 817);
  assert.equal(data.materials.size, 449);
  const stones = magicStoneCatalog.listItems();
  assert.equal(new Set(stones.map(s => s.effectId)).size, 66);
  assert.equal(new Set(stones.map(s => s.itemId)).size, 738);
  let paths = 0;
  for (const stone of stones) {
    const recipe = data.magicStoneRecipesV1.get(stone.itemId);
    assert.ok(recipe?.options.length, stone.itemId);
    for (const option of recipe.options) {
      paths++;
      for (const { id } of option) assert.ok(data.materials.has(id), id);
    }
  }
  assert.equal(paths, 738);
  assert.deepEqual(catalog.activeLearningTypes, ['words']);
  assert.equal(catalog.lexicon.words.length, 1600);
  assert.equal(catalog.phrases.length, 0);
  assert.equal(catalog.chunks.length, 0);
});

test('新規編成の基本8職は初期AP・支度金と片手武器への盾支給が説明どおり', () => {
  const jobs = data.jobs.filter(j => j.tier === 'base');
  assert.equal(jobs.length, 8);
  for (const job of jobs) {
    const specs = defaultPartySpecs(data);
    specs[0].job = job.id;
    const game = createNewGame(data, specs);
    const m = game.party[0];
    assert.equal(m.ap, data.basicJobRules.starting_ap);
    assert.equal(game.gold, data.balance.new_game.gold);
    const weapon = data.fixedEquipmentCatalog.get(m.equip.weapon.id);
    assert.equal(m.equip.offhand?.id, weapon.fixed.hands === 1 ? 'shield_s1' : undefined);
  }
});

test('全技能の条件と説明から旧装備の付与文言を除く', () => {
  const m = createNewGame(data, defaultPartySpecs(data)).party[0];
  for (const skill of data.skills.values()) {
    const detail = skillDetails(data, { ...m, job: skill.job }, skill);
    assert.doesNotMatch(JSON.stringify([detail, skill.effect.description]), /エンチャント/, skill.id);
    if (skill.id === 'V2-hunter-P08') assert.match(detail.extra.join(''), /魔石.*変換.*追撃しない/);
  }
});

test('狩人の弱点追撃は魔石で変換した炎だけが弱点の場合は発動せず、元の突属性で判定する', () => {
  const passive = 'V2-hunter-P08';
  for (const weak of [[], ['pierce'], ['fire'], ['pierce','fire']]) {
    const specs = defaultPartySpecs(data);
    specs[0].job = 'hunter';
    const game = createNewGame(data, specs);
    const m = game.party[0];
    m.lv = 30;
    m.learned = [passive];
    m.loadout = { actions: [], passives: [passive] };
    m.hp = maxHp(data, m);
    m.mp = maxMp(data, m);
    game.magicStoneV1.nextUid = 2;
    game.magicStoneV1.instances = [{ uid:'ms:1', itemId:'gem_ranged_elem_fire_low', ownerMemberId:m.id, slotIndex:0 }];
    const enemy = Object.assign(makeEnemy(data, 'goblin', { lv:1 }), {
      hp:100000, maxHp:100000, def:0, res:0, evasion:0, weak, resist:[], strongWeak:[], immune:[],
    });
    const b = createBattle(data, game, { enemies:[enemy], seed:110, expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game) });
    b.round = 1;
    b.turn = { side:'ally', i:0, bleedProcessed:true };
    setPending(b, { type:'attack', target:0 }, {});
    const hits = collectBattleHits(b, () => resolvePending(data, game, b, true));
    assert.equal(hits.filter(h => h.target.side === 'enemy' && h.damage > 0).length, weak.includes('pierce') ? 2 : 1);
    assert.equal(b.log.some(line => line.includes('追加攻撃！')), weak.includes('pierce'));
  }
});

function reopen(storage) {
  const session = new GameSession({ storage, now: () => T0 });
  assert.equal(session.loadStatus, 'ok');
  assert.equal(session.state.version, SAVE_VERSION);
  normalizeSessionGame(data, session);
  return session;
}

// 敵HPや勝敗を上書きせず、実際の行動順と回答で勝利まで進める。
async function winOpeningBattle(session, storage) {
  const lex = catalog.lexicon;
  const scheduler = new Scheduler(srs);
  const rng = seededRng(1230);
  let answers = 0;
  while (!session.run.battle.result) {
    const battle = session.run.battle;
    const turn = nextTurn(data, session.game, battle);
    if (!turn) break;
    assert.ok(answers < 100, '初戦の行動が終わらない');
    const target = battle.enemies.findIndex(e => e.hp > 0 && !e.fled && !e.statuses.petrify);
    assert.ok(target >= 0);
    const picker = new QuestionPicker({
      lex, scheduler, store: new LearningStore(storage), stoneId: session.run.stoneId,
      nowMs: T0, state: session.run.quiz,
    });
    const { word, reason } = picker.next();
    const q = makePracticeQuestion(word, lex, { direction: DIRECTION.EN_JA, format: 'meaning', rng });
    assert.equal(q.choices.length, 4);
    assert.equal(q.choices[q.answerIndex].id, word.id);
    const question = {
      answerId: 'opening-' + answers, wordId: word.id, reason,
      prompt: q.prompt, choices: q.choices, answerIndex: q.answerIndex, direction: q.direction,
    };
    setPending(battle, { type: 'attack', target }, question);
    session.run.quiz = picker.toState();
    assert.ok(session.save());
    const index = q.choices.findIndex(choice => choice.id === word.id);
    const attempt = { id: question.answerId, time: T0, index, correct: index === question.answerIndex };
    const review = () => withLearningLock(() =>
      new LearningStore(storage).reviewAnswer(word.id, scheduler, attempt));
    const receipt = await review();
    if (answers === 0) {
      // 学習だけが保存され、戦闘側の回答が未確定な時点で再読込。
      session = reopen(storage);
      assert.deepEqual(session.run.battle.pending.question, question);
      assert.deepEqual(await review(), receipt);
    }
    picker.report(word.id, receipt.correct);
    session.run.quiz = picker.toState();
    resolvePending(data, session.game, session.run.battle, receipt.correct);
    answers++;
  }
  assert.ok(answers > 0);
  assert.equal(session.run.battle.result, 'win');
  assert.ok(session.save());
  return { answers, day: scheduler.dayOf(T0) };
}

test('公開版の新規6人で出発し、出題再開・初勝利・精算再試行・帰還を一度ずつ反映する', async t => {
  const storage = new MemoryStorage();
  const fresh = new GameSession({ storage, now: () => T0 });
  assert.ok(fresh.startNew(createNewGame(data, defaultPartySpecs(data))));
  const town = reopen(storage);
  assert.ok(fixedEquipmentRun(town.game));
  assert.equal(town.game.party.length, 6);
  const starter = town.game.party.flatMap(m => Object.values(m.equip).filter(Boolean));
  assert.ok(town.game.party.every(m => m.equip.weapon && m.equip.body));
  assert.ok(starter.every(g => isFixedEquipmentGear(g) && g.quality === 0));
  assert.equal(new Set(starter.map(g => g.uid)).size, starter.length);
  assert.deepEqual(town.game.magicStoneV1.instances, []);

  startRun(data, town, { dungeonId: 'map1_grassland', stoneId: '00', seed: 117 });
  assert.ok(fixedEquipmentRun(town.run));
  assert.ok(fixedEquipmentRun(town.run.snapshot));
  assert.equal(town.run.fixedEquipmentDropSite.siteId, town.run.dungeonId);
  assert.equal(town.run.fixedEquipmentDropSite.revision, 9);
  startNextBattle(data, town);
  const { answers, day } = await winOpeningBattle(town, storage);

  const won = reopen(storage);
  assert.equal(won.run.battle.result, 'win');
  const before = storage.getItem(SAVE_KEY);
  const { gold, nextUid } = won.game;
  const ap = won.game.party.map(m => m.ap);
  t.mock.method(won.store, 'write', () => false, { times: 1 });
  assert.throws(() => afterBattle(data, won), BattleSettlementSaveError);
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(won.run.battle.result, 'win');
  assert.equal(won.game.nextUid, nextUid);
  assert.equal(won.game.gold, gold);
  assert.deepEqual(won.game.party.map(m => m.ap), ap);

  const { loot, growth } = afterBattle(data, won);
  // Seed 117's first normal equipment attempt misses; victory still settles normally.
  assert.equal(loot.gear.length, 0);
  assert.ok(loot.gear.every(g => isFixedEquipmentGear(g) && data.fixedEquipmentCatalog.get(g.id)));
  assert.ok(loot.materials.length > 0);
  assert.ok(loot.materials.every(m => data.materials.has(m.id) && m.count > 0));
  const materials = Object.fromEntries(loot.materials.map(m => [m.id, m.count]));
  const settled = reopen(storage);
  assert.equal(settled.run.battlesDone, 1);
  assert.equal(settled.run.quiz.asked, answers);
  assert.equal(settled.run.earned.xp, growth.reduce((sum, member) => sum + member.xp, 0));
  assert.equal(settled.game.gold, gold + loot.gold);
  assert.equal(settled.game.nextUid, nextUid + loot.gear.length);
  assert.deepEqual(settled.game.party.map(m => m.ap), ap.map((n, i) => n + growth[i].ap));
  assert.deepEqual(settled.run.backpack.gear, loot.gear);
  assert.deepEqual(settled.run.backpack.materials, materials);
  assert.deepEqual(settled.game.storage.gear, []);
  assert.deepEqual(settled.game.storage.materials, {});
  assert.throws(() => afterBattle(data, settled), /戦闘はまだ終わっていません/);

  returnToTown(data, settled, 'return_feather');
  const home = reopen(storage);
  assert.equal(home.run, null);
  assert.equal(home.game.items.return_feather ?? 0, 0);
  assert.deepEqual(home.game.storage.gear, loot.gear);
  assert.deepEqual(home.game.storage.materials, materials);
  assert.equal(home.game.gold, gold + loot.gold);
  assert.equal(home.game.nextUid, nextUid + loot.gear.length);
  assert.deepEqual(home.game.party.map(m => m.ap), settled.game.party.map(m => m.ap));
  for (const gear of loot.gear) assert.ok(home.game.catalog.gear.includes(gear.id));
  assert.throws(() => returnToTown(data, home, 'return_feather'), /遠征中ではありません/);
  assert.deepEqual(new LearningStore(storage).dailyTotal(day), { answered: answers, correct: answers });
});
