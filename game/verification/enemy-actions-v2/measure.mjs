import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadData, chooseAction, rngFor } from '../../../sim/balance.mjs';
import { maxHp, maxMp } from '../../js/character.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { learnAndEquipSkill, learnSkill, upgradeSkill } from '../../js/growth.js';

const samples = 128;
const temp = mkdtempSync(join(tmpdir(), 'english-quest-enemy-actions-'));
const source = fileURLToPath(new URL('../../', import.meta.url));
const roundTo = (value, places = 1) => Number(value.toFixed(places));

try {
  cpSync(join(source, 'js'), join(temp, 'game/js'), { recursive: true });
  cpSync(join(source, 'package.json'), join(temp, 'game/package.json'));
  execFileSync('git', ['apply', fileURLToPath(new URL('./preview.patch', import.meta.url))], { cwd: temp });
  await verify(await import(pathToFileURL(join(temp, 'game/js/battle.js'))));
} finally {
  rmSync(temp, { recursive: true, force: true });
}

async function verify(engine) {
  const { createBattle, makeEnemy, nextTurn, collectBattleHits, actionOptions,
    prepareQuizAction, setPending, resolvePending } = engine;
  const data = loadData({ worldLayout: 'map5' });
  const patchSkill = (enemy, index, properties) => Object.assign(enemy.skillProfile.skills[index], properties);
  const basicElement = (enemy, element) => patchSkill(enemy, 0, { element });
  const parties = new Map();
  function party(level) {
    if (parties.has(level)) return structuredClone(parties.get(level));
    const game = createNewGame(data, defaultPartySpecs(data));
    game.cleared.windward_plain = 1;
    for (const member of game.party) {
      member.lv = level;
      member.hp = maxHp(data, member);
      member.mp = maxMp(data, member);
      member.ap = 100;
    }
    const warrior = game.party[0];
    learnAndEquipSkill(data, warrior, 'warrior_A01');
    upgradeSkill(data, warrior, 'warrior_A01');
    learnAndEquipSkill(data, warrior, 'warrior_A02');
    learnAndEquipSkill(data, game.party[2], 'white_mage_A01');
    const thief = game.party[3];
    learnSkill(data, thief, 'thief_A01');
    upgradeSkill(data, thief, 'thief_A01');
    learnSkill(data, thief, 'thief_A04');
    learnAndEquipSkill(data, thief, 'thief_A06');
    assert.ok(engine.knownSkills(data, thief).some(s => s.id === 'thief_A06'));
    Object.assign(game.items, { potion: 6, antidote: 3 });
    parties.set(level, game);
    return structuredClone(game);
  }

  const cases = {
    heal: { ids: ['owl_sage','canyon_wolf'], dungeon: 'map2_windward_trail', level: 11, setup: ([owl, wolf]) => {
      basicElement(owl, 'pierce');
      basicElement(wolf, 'pierce');
      patchSkill(owl, 2, { preview: 'heal', weight: 90, threshold: 55, rate: .25 });
      wolf.hp = Math.floor(wolf.hp * .48);
    }},
    cover: { ids: ['stone_statue','fort_bandit'], dungeon: 'map2_stoneguard_pass', level: 8, setup: ([guardian, bandit]) => {
      basicElement(guardian, 'blunt');
      basicElement(bandit, 'slash');
      patchSkill(guardian, 1, { name: '護衛の構え', kind: 'cover', preview: 'cover', weight: 90, mp: 1, cooldown: 1 });
      patchSkill(guardian, 2, { element: 'blunt' });
    }},
    poison: { ids: ['poison_spider','bog_zombie'], dungeon: 'map2_old_catacombs', level: 6, setup: ([spider, zombie]) => {
      patchSkill(spider, 0, { element: 'pierce', weight: 30 });
      if (zombie.skillProfile) basicElement(zombie, 'blunt');
      patchSkill(spider, 1, { name: '毒牙噛み', preview: 'poisonApply', weight: 70, element: 'pierce', power: .70, statusRate: .75 });
      spider.skillProfile.skills.push({ id: 'preview_poison_combo', name: '追毒の牙', preview: 'poisonCombo', guaranteed: true,
        kind: 'attack', magic: false, element: 'pierce', power: 1, comboPower: 1.5, mp: 2, cooldown: 1 });
    }},
    singleCharge: { ids: ['map2_pass_grondel'], dungeon: 'map2_stoneguard_pass', level: 10, setup: ([boss]) => {
      basicElement(boss, 'blunt');
      boss.skillProfile.skills.splice(1, 2, { id: 'preview_single', name: '岩砕きの大拳', kind: 'attack', preview: 'charge',
        magic: false, element: 'blunt', power: 1.75, weight: 60, mp: 4, cooldown: 3 });
    }},
    areaCharge: { ids: ['map2_trail_valstorm'], dungeon: 'map2_windward_trail', level: 12, setup: ([boss]) => {
      basicElement(boss, 'pierce');
      patchSkill(boss, 1, { element: 'pierce' });
      patchSkill(boss, 2, { preview: 'charge', weight: 90, power: .80, cooldown: 3 });
    }},
  };

  function fixture(id, seed) {
    const { ids, dungeon, level, setup } = cases[id];
    const game = party(level);
    const enemies = ids.map(monsterId => makeEnemy(data, monsterId, { dungeonId: dungeon }));
    setup(enemies);
    const battle = createBattle(data, game, { enemies, seed, canFlee: false });
    return { game, battle };
  }

  function forceForBoundary(setup, kind) {
    setup.battle.enemies[0].skillProfile.skills.find(skill => skill.preview === kind).guaranteed = true;
    return setup;
  }

  const events = (battle, type) => (battle.previewEvents ?? []).filter(event => event.type === type);
  const action = (game, battle, act, correct = true) => {
    if (!prepareQuizAction(data, game, battle)) return false;
    setPending(battle, act, { wordId: 'preview' });
    const result = resolvePending(data, game, battle, correct);
    assert.ok(!result.blocked, result.blocked);
    return true;
  };
  const guard = { type: 'previewGuard' };

  function oneTurn(setup, turn) {
    const { game, battle } = setup;
    battle.round ||= 1;
    battle.turn = null;
    battle.queue = [turn];
    battle.result = null;
    // Pause after one enemy by putting a ready player at the end of the queue.
    if (turn.side === 'enemy') battle.queue.push({ side: 'ally', i: 0 });
    return nextTurn(data, game, battle);
  }

  function checkRules() {
    const checks = {};
    function check(name, operation) {
      operation();
      checks[name] = 'pass';
    }
    check('healOnlyOtherAliveAndThreshold', () => {
      const setup = forceForBoundary(fixture('heal', 42), 'heal');
      const [owl, wolf] = setup.battle.enemies;
      owl.hp = Math.ceil(owl.maxHp * .20);
      wolf.maxHp = 800;
      wolf.hp = 441;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'heal').length, 0);
      for (const status of ['curse','petrify']) {
        wolf.hp = 440;
        wolf.statuses[status] = { turns: 99 };
        oneTurn(setup, { side: 'enemy', i: 0 });
        assert.equal(events(setup.battle, 'heal').length, 0);
        wolf.statuses = {};
      }
      wolf.hp = 440;
      owl.mp = 10;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'heal')[0].target, 1);
      assert.equal(wolf.hp, 640);
      assert.equal(owl.hp, Math.ceil(owl.maxHp * .20));
      assert.equal(owl.mp, 7);
      wolf.hp = 440;
      setup.battle.round = 3;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'heal').length, 1);
      setup.battle.round = 4;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'heal').length, 2);
      wolf.hp = 0;
      setup.battle.round = 7;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'heal').length, 2);
    });

    check('coverOnceAndAreaBypasses', () => {
      const setup = forceForBoundary(fixture('cover', 61121), 'cover');
      const { game, battle } = setup;
      const [guardian, protectedEnemy] = battle.enemies;
      oneTurn(setup, { side: 'enemy', i: 0 });
      const hp = protectedEnemy.hp;
      const options = actionOptions(data, game, battle, 0);
      assert.ok(options.skills.some(s => s.skill.id === 'warrior_A02' && !s.reason));
      action(game, battle, { type: 'skill', skillId: 'warrior_A02' });
      assert.ok(protectedEnemy.hp < hp);
      assert.equal(events(battle, 'coverIntercept').length, 0);
      oneTurn(setup, { side: 'ally', i: 3 });
      action(game, battle, { type:'attack', target: 1 });
      assert.equal(events(battle, 'coverIntercept').length, 1);
      assert.equal(guardian.previewCover, undefined);
      const after = protectedEnemy.hp;
      oneTurn(setup, { side: 'ally', i: 0 });
      action(game, battle, { type:'attack', target: 1 });
      assert.ok(protectedEnemy.hp < after);
      assert.equal(events(battle, 'coverIntercept').length, 1);
    });

    check('higherPowerMayDefeatCasterBeforeRelease', () => {
      const setup = forceForBoundary(fixture('singleCharge', 61121), 'charge');
      const { game, battle } = setup;
      oneTurn(setup, { side:'enemy', i:0 });
      assert.equal(events(battle,'chargeStart').length, 1);
      const boss = battle.enemies[0];
      boss.hp = 1;
      action(game, battle, { type:'attack', target:0 });
      assert.equal(boss.hp, 0);
      nextTurn(data, game, battle);
      assert.equal(battle.result, 'win');
      assert.equal(events(battle,'chargeRelease').length, 0);
    });

    check('coverStopsWhenIncapacitatedOrDead', () => {
      const setup = forceForBoundary(fixture('cover', 61121), 'cover');
      const { game, battle } = setup;
      const [guardian] = battle.enemies;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(guardian.previewCover?.target, 1);
      const copy = structuredClone(setup);
      guardian.hp = 0;
      action(game, battle, { type:'attack', target: 1 });
      assert.equal(events(battle, 'coverIntercept').length, 0);
      copy.battle.enemies[0].statuses.sleep = { turns: 2 };
      action(copy.game, copy.battle, { type:'attack', target: 1 });
      assert.equal(events(copy.battle, 'coverIntercept').length, 0);
    });

    let poisonSelection;
    check('poisonUseAndApplicationAreSeparateRolls', () => {
      const seeds = rngFor(458912);
      const attempts = 1024;
      let chosen = 0, applied = 0;
      for (let i = 0; i < attempts; i++) {
        const setup = fixture('poison', Math.floor(seeds() * 2 ** 32));
        const [spider] = setup.battle.enemies;
        oneTurn(setup, { side: 'enemy', i: 0 });
        if (spider.lastSkillId === spider.skillProfile.skills[1].id) chosen++;
        applied += events(setup.battle, 'poisonApplied').length;
      }
      assert.ok(chosen / attempts > .65 && chosen / attempts < .75, `chosen ${chosen}/${attempts}`);
      assert.ok(applied > 0 && applied < chosen, `applied ${applied}/${chosen}`);
      poisonSelection = { attempts, chosen, applied };
    });

    check('poisonRequiresPlayerActionAndAntidoteRemovesTrigger', () => {
      const setup = fixture('poison', 61121);
      const { game, battle } = setup;
      const [spider] = battle.enemies;
      spider.skillProfile.skills = spider.skillProfile.skills.filter(s => s.preview !== 'poisonApply');
      spider.sureHit = true;
      battle.allies[1].statuses.poison = { turns: 3, n: 1 };
      battle.allies[1].poisonAppliedAt = battle.actionClock;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(battle, 'poisonCombo').length, 0);
      const cure = structuredClone(setup);
      action(game, battle, { type: 'attack', target: 1 });
      action(cure.game, cure.battle, { type: 'item', itemId: 'antidote', target: 1 });
      oneTurn(setup, { side: 'enemy', i: 0 });
      oneTurn(cure, { side: 'enemy', i: 0 });
      assert.equal(events(battle, 'poisonCombo').at(-1)?.target, 1);
      assert.equal(events(battle, 'poisonCombo').at(-1)?.boosted, true);
      assert.equal(events(cure.battle, 'poisonCombo').length, 0);
      assert.equal(cure.game.items.antidote, 2);
    });

    function openCharge(id) {
      const setup = forceForBoundary(fixture(id, 61121), 'charge');
      setup.battle.enemies[0].sureHit = true;
      oneTurn(setup, { side: 'enemy', i: 0 });
      assert.equal(events(setup.battle, 'chargeStart').length, 1);
      assert.equal(events(setup.battle, 'chargeRelease').length, 0);
      assert.ok(setup.battle.log.some(line => /次の巡の終わり・(物理|魔法)・(打撃|風)・/.test(line)));
      return setup;
    }

    const betweenRounds = (setup, round) => {
      setup.battle.round = round;
      setup.battle.turn = null;
      setup.battle.queue = [];
      return nextTurn(data, setup.game, setup.battle);
    };

    check('chargeAtEndOfFollowingRoundWithSinglePaymentAndSave', () => {
      const setup = openCharge('areaCharge');
      const { game, battle } = setup;
      const mpAfterPrep = battle.enemies[0].mp;
      assert.equal(mpAfterPrep, battle.enemies[0].maxMp - 4);
      const cloned = JSON.parse(JSON.stringify(setup));
      assert.equal(events(battle, 'previewDamage').length, 0);
      betweenRounds(setup, 1);
      betweenRounds(cloned, 1);
      assert.equal(events(battle, 'chargeRelease').length, 0);
      assert.deepEqual(cloned, JSON.parse(JSON.stringify({ game, battle })));
      betweenRounds(setup, 2);
      betweenRounds(cloned, 2);
      assert.deepEqual(cloned, JSON.parse(JSON.stringify({ game, battle })));
      const release = events(battle, 'chargeRelease')[0];
      assert.equal(release.round, 2);
      assert.equal(release.mp, mpAfterPrep);
      assert.equal(events(battle, 'previewDamage').length, 6);
    });

    check('chargeCancellationsForControlAndUnavailableTargets', () => {
      for (const [id, status] of [['singleCharge','seal'],['singleCharge','sleep'],['areaCharge','silence'],['areaCharge','fear'],['areaCharge','petrify']]) {
        const setup = openCharge(id);
        const mp = setup.battle.enemies[0].mp;
        setup.battle.enemies[0].statuses[status] = { turns: 1 };
        betweenRounds(setup, 2);
        assert.equal(events(setup.battle,'chargeRelease').length, 0, status);
        assert.equal(events(setup.battle,'chargeCancel').length, 1, status);
        assert.equal(setup.battle.enemies[0].mp, mp, status);
      }
      for (const lost of ['targetDead','targetPetrified','casterDefeated']) {
        const setup = openCharge('singleCharge');
        const target = events(setup.battle, 'chargeStart')[0].target;
        if (lost === 'targetDead') setup.game.party[target].hp = 0;
        if (lost === 'targetPetrified') setup.battle.allies[target].statuses.petrify = { turns: 99 };
        if (lost === 'casterDefeated') setup.battle.enemies[0].hp = 0;
        betweenRounds(setup, 2);
        assert.equal(events(setup.battle,'chargeRelease').length, 0, lost);
        assert.equal(events(setup.battle,'chargeCancel').length, 1, lost);
      }
    });

    check('matchingPhysicalResistanceReducesChargeDamage', () => {
      const setup = openCharge('singleCharge');
      const target = events(setup.battle, 'chargeStart')[0].target;
      const blunt = structuredClone(setup), slash = structuredClone(setup);
      blunt.battle.allies[target].buffs['eres:blunt'] = [.30, 2];
      slash.battle.allies[target].buffs['eres:slash'] = [.30, 2];
      for (const state of [setup, blunt, slash]) betweenRounds(state, 2);
      const amount = state => events(state.battle, 'previewDamage')[0].calculated;
      assert.equal(amount(slash), amount(setup));
      assert.ok(Math.abs(amount(blunt) - amount(setup) * .7) <= 1);
    });

    check('guardReducesDirectDamageAndOnlyCurrentRound', () => {
      const setup = openCharge('singleCharge');
      const hit = events(setup.battle, 'chargeStart')[0].target;
      const early = structuredClone(setup);
      const defend = structuredClone(setup);
      oneTurn(early, { side:'ally', i:hit });
      action(early.game,early.battle,guard);
      defend.battle.round = 2;
      oneTurn(defend, { side:'ally', i:hit });
      action(defend.game,defend.battle,guard);
      defend.battle.rng = early.battle.rng = setup.battle.rng;
      for (const state of [setup, early, defend]) betweenRounds(state, 2);
      const amount = state => events(state.battle, 'previewDamage')[0].calculated;
      assert.equal(amount(early), amount(setup));
      assert.ok(Math.abs(amount(defend) - amount(setup) * .6) <= 1);
    });

    return { checks, poisonSelection };
  }

  function chooseForPair(id, withResponse, game, battle) {
    const i = battle.turn.i;
    const options = actionOptions(data, game, battle, i);
    const active = battle.enemies.findIndex(enemy => enemy.hp > 0 && enemy.previewCharge?.round === battle.round);
    if (withResponse && active >= 0) {
      const charge = battle.enemies[active].previewCharge;
      if (charge?.target === -1 || charge?.target === i) return guard;
    }
    if (id === 'poison' && withResponse && (game.items.antidote ?? 0) > 0 && battle.enemies[0].hp > 0) {
      const target = battle.allies.findIndex((ally, j) => game.party[j].hp > 0 && (ally.statuses.poison || ally.statuses.toxic));
      if (target >= 0) return { type:'item', itemId:'antidote', target };
    }
    const openingControl = withResponse === true && ['heal','cover'].includes(id) && battle.round === 1;
    if (openingControl && battle.enemies[0].hp > 0
      && options.skills.some(s => s.skill.id === 'thief_A06' && !s.reason)) {
      return { type:'skill', skillId:'thief_A06', target:0 };
    }
    const fallback = chooseAction(data, game, battle, {
      ...options, skills: options.skills.filter(entry => entry.skill.id !== 'thief_A06'),
    });
    if (fallback.type === 'item' && fallback.itemId === 'antidote') {
      return { type:'attack', target: battle.enemies.findIndex(enemy => enemy.hp > 0) };
    }
    if (id === 'heal' && ['attack','skill'].includes(fallback.type)
      && (fallback.type === 'attack' || data.skills.get(fallback.skillId).kind === 'attack')) {
      const preferred = withResponse === 'focusHealer' ? 0 : 1;
      if (battle.enemies[preferred].hp > 0) return { type:'attack', target: preferred };
    }
    if (id === 'cover' && ['attack','skill'].includes(fallback.type)
      && (fallback.type === 'attack' || data.skills.get(fallback.skillId).kind === 'attack')) {
      if (battle.enemies[1].hp > 0) {
        if (withResponse && battle.enemies[0].hp > 0 && battle.enemies[0].previewCover?.target === 1
          && options.skills.some(s => s.skill.id === 'warrior_A02' && !s.reason)) {
          return { type:'skill', skillId:'warrior_A02' };
        }
        return { type:'attack', target:1 };
      }
    }
    return fallback;
  }

  function run(id, seed, withResponse) {
    const { game, battle } = fixture(id, seed);
    let questions = 0, heals = 0, cures = 0, guardCount = 0, damage = 0, hpRecovered = 0;
    const capture = advance => {
      for (const hit of collectBattleHits(battle, advance, { recoveries: true })) {
        if (hit.target.side !== 'ally') continue;
        damage += hit.damage ?? 0;
        if (hit.resource === 'HP') hpRecovered += hit.recovery ?? 0;
      }
    };
    for (let attempts = 0; attempts < 200 && !battle.result; attempts++) {
      capture(() => nextTurn(data, game, battle));
      if (!battle.turn) break;
      const { i } = battle.turn;
      const act = chooseForPair(id, withResponse, game, battle);
      const correct = rngFor(seed ^ Math.imul(battle.round, 0x5bd1e995) ^ Math.imul(i + 1, 0xb5297a4d))() < .8;
      let taken;
      capture(() => { taken = action(game, battle, act, act === guard || correct); });
      if (!taken) continue;
      if (act === guard) guardCount++;
      else questions++;
      if (act.itemId === 'antidote') cures++;
      else if (act.itemId === 'potion' || (act.type === 'skill' && data.skills.get(act.skillId).kind === 'heal')) heals++;
    }
    assert.ok(battle.result, `Unfinished ${id}/${seed}`);
    const result = { win: +(battle.result === 'win'), rounds: battle.round, questions, heals, cures, guardCount, damage, hpRecovered,
      healUses: events(battle,'heal').length,
      enemyRecovered: events(battle,'heal').reduce((sum,event)=>sum + event.amount,0),
      coverStarts: events(battle,'coverStart').length, intercepts: events(battle,'coverIntercept').length,
      poisonApply: events(battle,'poisonApplied').length, poisonBoost: events(battle,'poisonCombo').filter(x => x.boosted).length,
      prepares: events(battle,'chargeStart').length, releases: events(battle,'chargeRelease').length,
      calculatedChargeDamage: events(battle,'previewDamage').filter(hit => hit.charged)
        .reduce((sum,hit) => sum + hit.calculated,0),
      bossSurvivedPreparation: +(events(battle, 'chargeRelease').length > 0),
      membersDown: game.party.filter(member => member.hp <= 0).length,
    };
    return result;
  }

  const { checks, poisonSelection } = checkRules();
  const series = {};
  for (const id of Object.keys(cases)) {
    const pairs = Array.from({ length: samples }, (_, i) => {
      const seed = (Math.imul(i + 1, 0x85ebca6b) ^ 0x92d68ca2) >>> 0;
      return [run(id, seed, false), run(id, seed, true), ...(id === 'heal' ? [run(id, seed, 'focusHealer')] : [])];
    });
    const metrics = Object.keys(pairs[0][0]);
    const summarize = index => {
      const rows = pairs.map(pair => pair[index]);
      return Object.fromEntries(metrics.map(key => {
        const sum = rows.reduce((total, row) => total + row[key], 0);
        return [key, ['win','healUses','enemyRecovered','coverStarts','intercepts','poisonApply','poisonBoost','prepares','releases','calculatedChargeDamage','bossSurvivedPreparation'].includes(key)
          ? sum : roundTo(sum / samples, 2)];
      }));
    };
    const bothReleased = pairs.filter(([a,b]) => a.bossSurvivedPreparation && b.bossSurvivedPreparation);
    series[id] = { baseline: summarize(0), response: summarize(1), ...(id === 'heal' ? { focusHealer: summarize(2) } : {}),
      bothReleased: bothReleased.length,
      bothReleasedDamage: bothReleased.map(pair => pair.map(row => row.calculatedChargeDamage))
        .reduce(([a,b],[x,y])=>[a+x,b+y],[0,0]).map(total=>bothReleased.length ? roundTo(total / bothReleased.length, 2) : null),
    };
  }
  console.log(JSON.stringify({ samples, checks, poisonSelection, series }, null, 2));
}
