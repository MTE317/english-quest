import assert from 'node:assert/strict';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipFromStorage, gearDef, maxHp, maxMp } from '../../js/character.js';
import { equipBlock, equipSkill, jobSkills, learnBlock, learnSkill } from '../../js/growth.js';
import { parseAmounts } from '../../js/csv.js';
import { makeEncounter } from '../../js/encounter.js';
import { craft, craftAccess } from '../legacy-adventure-v3/workshop.js';
import { fight, rngFor } from '../../../sim/balance.mjs';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, path]) =>
  [key, path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
const current = buildGameData({ ...raw, worldEnemyRedesign: readJson('world_enemy_redesign.json'),
  map1Crafting: readJson('map1_crafting.json') });
const previous = { ...current, map1Crafting: { ...current.map1Crafting, affixQuality: undefined } };
const samples = Number(process.argv[2] ?? 60);
assert.ok(Number.isSafeInteger(samples) && samples > 0);
const cases = [
  ['map2_old_catacombs', 'map2_catacombs_nox', 11, 2],
  ['map3_ocean_palace', 'map3_palace_neptos', 20, 4],
  ['map4_thundercrest', 'map4_ridge_zaig', 30, 5],
  ['map5_sector_zero', 'map5_null_azravel', 48, 7],
];

function kitFor(star) {
  const game = createNewGame(current, defaultPartySpecs(current));
  const recipes = [...current.equipment.values()]
    .filter(def => def.star <= star && !current.map1Crafting.recipes.has(def.id))
    .filter(def => craftAccess(current, def, star, game)?.unlocked)
    .sort((a, b) => b.star - a.star || a.id.localeCompare(b.id));
  return game.party.map(member => Object.fromEntries(['weapon', 'body'].map(slot => {
    const starter = gearDef(current, member.equip[slot]);
    const def = recipes.find(item => item.slot === slot
      && (slot === 'weapon' ? item.kind === starter.kind : item.armorWeight === starter.armorWeight));
    return [slot, def ?? null];
  })));
}

function party(data, level, workshop, kit, seed) {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.facilities.workshop = workshop;
  game.gold = 1_000_000;
  game.items = {};
  for (const [i, member] of game.party.entries()) {
    member.lv = level;
    member.ap += level * 2;
    for (const skill of jobSkills(data, member.job).filter(skill => !skill.isFinal)) {
      if (!learnBlock(data, member, skill)) learnSkill(data, member, skill.id);
      if (!equipBlock(data, member, skill)) equipSkill(data, member, skill.id);
    }
    for (const [j, [slot, def]] of Object.entries(kit[i]).entries()) {
      if (!def) continue;
      const { recipe } = craftAccess(data, def, workshop, game);
      game.storage.materials = Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
      craft(data, game, def, rngFor(seed ^ Math.imul(i * 2 + j + 1, 0x45d9f3b)));
      const gear = game.storage.gear.at(-1);
      assert.equal(Boolean(gear.craftRating), data === current, def.id);
      equipFromStorage(data, game, member, slot, gear.uid);
    }
    for (const gear of Object.values(member.equip).filter(Boolean)) gear.enh = 3;
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  return game;
}

const mean = values => values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)) : null;
const output = [];
for (const [dungeonId, bossId, level, star] of cases) {
  const kit = kitFor(star);
  const crafted = kit.flatMap(row => Object.values(row)).filter(Boolean);
  assert.ok(crafted.length > 0, dungeonId);
  const boss = current.monsters.get(bossId).name;
  const floor = current.dungeonFloors.find(row => row.dungeonId === dungeonId && row.worldFixedEncounter?.boss === bossId)?.floor;
  assert.ok(floor, bossId);
  const results = {};
  for (const [label, data] of [['previous', previous], ['current', current]]) {
    const outcomes = [];
    for (let i = 0; i < samples; i++) {
      const seed = Math.imul(0x9e3779b9, i + 1) >>> 0;
      const game = party(data, level, star, kit, seed);
      const encounter = makeEncounter(data, dungeonId, floor, rngFor(seed ^ 0xb9170b86),
        { boss: true, season: 'spring', elites: false });
      const result = fight(data, game, encounter, seed, .8, true);
      outcomes.push({ win: result.win, questions: result.questions, rounds: result.rounds,
        down: game.party.filter(member => member.hp <= 0).length });
    }
    const wins = outcomes.filter(row => row.win);
    results[label] = { wins: wins.length, rounds: mean(wins.map(row => row.rounds)),
      questions: mean(outcomes.map(row => row.questions)), down: mean(outcomes.map(row => row.down)) };
  }
  output.push({ boss, level, star, crafted: crafted.length, kit: kit.map(row =>
    Object.fromEntries(Object.entries(row).map(([slot, def]) => [slot, def && `★${def.star} ${def.name}`]))), results });
}
console.log(JSON.stringify({ samples, cases: output }, null, 2));
