import assert from 'node:assert/strict';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipFromStorage, gearDef, maxHp, maxMp } from '../../js/character.js';
import { makeEncounter } from '../../js/encounter.js';
import { craft } from '../legacy-adventure-v3/workshop.js';
import { fight, rngFor } from '../../../sim/balance.mjs';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, path]) =>
  [key, path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
const worldEnemyRedesign = readJson('world_enemy_redesign.json');
const config = readJson('map1_crafting.json');
const current = buildGameData({ ...raw, worldEnemyRedesign, map1Crafting: config });
const previous = buildGameData({ ...raw, worldEnemyRedesign, map1Crafting: { ...config, affixQuality: undefined } });
const samples = Number(process.argv[2] ?? 120);
assert.ok(Number.isSafeInteger(samples) && samples > 0);

function party(data, level, kit, seed) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const rng = rngFor(seed);
  for (const member of game.party) {
    member.lv = level;
    if (kit) for (const slot of ['weapon', 'body']) {
      const starter = gearDef(data, member.equip[slot]);
      const recipe = [...data.map1Crafting.recipes.values()].find(row => {
        const item = data.equipment.get(row.id);
        return row.series === 'basic' && item.star === 1 && item.slot === slot
          && (slot === 'weapon' ? starter.kind === item.kind : starter.armorWeight === item.armorWeight);
      });
      assert.ok(recipe, member.job + ' / ' + slot);
      craft(data, game, data.equipment.get(recipe.id), rng);
      equipFromStorage(data, game, member, slot, game.storage.gear.at(-1).uid);
    }
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  return game;
}

const meadow = { location: 'map1_grassland', floor: 1, level: 1, name: '草原・通常戦' };
const well = { location: 'map1_well', level: 5, name: '井守のグラム' };
well.floor = current.dungeonFloors.find(row => row.dungeonId === well.location
  && row.worldFixedEncounter?.boss === 'map1_well_keeper').floor;
const simple = values => values.length
  ? Math.round(10 * values.reduce((a, b) => a + b, 0) / values.length) / 10 : null;

const output = [];
for (const scenario of [meadow, { ...well, level: 3 }, well]) {
  for (const [label, data, kit] of [
    ['初期装備', current, false], ['従来の製作装備', previous, true], ['6枠の製作装備', current, true],
  ]) {
    const wins = [];
    const questions = [];
    const down = [];
    let gold = 0;
    for (let i = 0; i < samples; i++) {
      const seed = Math.imul(0x9e3779b9, i + 1) >>> 0;
      const game = party(data, scenario.level, kit, seed ^ 0x45d9f3b);
      const enemies = makeEncounter(data, scenario.location, scenario.floor, rngFor(seed ^ 0xb9170b86),
        { boss: scenario.location === well.location, season: 'spring', elites: false });
      const result = fight(data, game, enemies, seed, 0.8, true);
      if (result.win) wins.push(result.rounds);
      questions.push(result.questions);
      down.push(game.party.filter(member => member.hp <= 0).length);
      gold = game.gold;
    }
    output.push({ battle: scenario.name, level: scenario.level, kit: label,
      wins: wins.length, samples, victoryRounds: simple(wins), questions: simple(questions),
      knockedOut: simple(down), remainingStartingGold: gold });
  }
}
console.log(JSON.stringify(output, null, 2));
