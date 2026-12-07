import assert from 'node:assert/strict';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { gearDef, makeGear, maxHp, maxMp } from '../../js/character.js';
import { equipBlock, equipSkill, jobSkills, learnBlock, learnSkill } from '../../js/growth.js';
import { gearDropPool } from '../../js/gear-drop-rules.js';
import { makeEncounter } from '../../js/encounter.js';
import { elementMul, makeEnemy } from '../../js/battle.js';
import { fight, rngFor } from '../../../sim/balance.mjs';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, path]) =>
  [key, path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
const data = buildGameData({...raw, worldEnemyRedesign: readJson('world_enemy_redesign.json')});
assert.equal(data.worldRoutes.encounterRevision, 'world-enemy-v2');

const samples = Number(process.argv[2] ?? 16);
assert.ok(Number.isSafeInteger(samples) && samples > 0);
const prepared = process.argv.includes('--prepared');
const previous = new Map([...data.equipmentTiers].map(([star, tier]) =>
  [star, {...tier, weaponBase: Math.round((16.8 + 16 * (star - 1)) * 10) / 10}]));
const specialBases = [null, null, 147, 190, 245, 315, 398, 506];
const cases = [
  ['map1_well', 'map1_well_keeper', 5, 1],
  ['map1_well', 'map1_well_keeper', 5, 2],
  ['map2_old_catacombs', 'map2_catacombs_nox', 11, 2],
  ['map2_forest_king_gate', 'map2_gate_sylvan', 15, 3],
  ['map3_ocean_palace', 'map3_palace_neptos', 20, 4],
  ['map4_thundercrest', 'map4_ridge_zaig', 30, 5],
  ['map4_primeval_dragon_den', 'map4_den_ryuzan', 40, 6],
  ['map5_sector_zero', 'map5_null_azravel', 48, 7],
];

function buildParty(level, star, enemy) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const pool = gearDropPool(data, star, game.affixRulesGeneration, game.armorRulesGeneration);
  for (const member of game.party) {
    member.lv = level;
    member.ap += level * 2;
    for (const skill of jobSkills(data, member.job).filter(skill => !skill.isFinal)) {
      if (!learnBlock(data, member, skill)) learnSkill(data, member, skill.id);
      if (!equipBlock(data, member, skill)) equipSkill(data, member, skill.id);
    }
    for (const [slot, current] of Object.entries(member.equip)) {
      if (!current) continue;
      const def = gearDef(data, current);
      const group = slot === 'weapon' ? 'weapon' : slot === 'offhand' ? 'shield' : 'armor';
      if (def.star !== star) {
        const drop = pool[group].find(candidate => candidate.slot === def.slot &&
          (group === 'armor' ? candidate.armorWeight === def.armorWeight : candidate.kind === def.kind));
        assert.ok(drop, `武器・防具プールに対象なし: ★${star} ${group} ${def.kind}`);
        member.equip[slot] = makeGear(game, drop.id, {
          affixGeneration: game.affixRulesGeneration, effectSchema: game.affixRulesGeneration,
          armorRulesGeneration: group === 'armor' ? game.armorRulesGeneration : undefined,
        });
      }
      if (prepared) member.equip[slot].enh = 3;
    }
    if (prepared) {
      const weapon = member.equip.weapon;
      const type = data.weaponTypes.get(gearDef(data, weapon).kind);
      const weak = [...enemy.strongWeak, ...enemy.weak].find(id => data.affixV2.registry.has('ELEMENT:' + id)
        && type.elements.every(native => elementMul(data, enemy, id) > elementMul(data, enemy, native)));
      const stat = type.attackStat === 'mag' ? 'MAG' : 'STR';
      weapon.effectSchema = game.affixRulesGeneration;
      weapon.affixGeneration = game.affixRulesGeneration;
      weapon.affixes = {[stat]: Math.round(4 * data.equipmentTiers.get(star).affixScale)};
      if (weak) weapon.affixes['ELEMENT:' + weak] = 1;
    }
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  // 専用制作の比較では戦士1人の武器に同じ制作補正を入れる。付与と強化は全員なし。
  game.party.find(member => member.job === 'warrior').equip.weapon.crafted = true;
  return game;
}

function customWeapon(game, base) {
  const warrior = game.party.find(member => member.job === 'warrior');
  const gear = warrior.equip.weapon;
  const def = gearDef(data, gear);
  const id = '__simulation_crafted_weapon';
  const definition = {...def, id, weaponBase: base};
  warrior.equip.weapon = {...gear, id, effectSchema: game.affixRulesGeneration};
  return {...data, equipment: new Map([...data.equipment, [id, definition]]),
    individualEquipment: {...data.individualEquipment,
      definitions: new Map([...data.individualEquipment.definitions, [id, definition]])}};
}

const mean = values => values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)) : null;
const output = [];
for (const [dungeonId, bossId, level, star] of cases) {
  const dungeon = data.dungeons.get(dungeonId);
  assert.ok(dungeon, dungeonId);
  const floor = data.dungeonFloors.find(row => row.dungeonId === dungeonId && row.worldFixedEncounter?.boss === bossId)?.floor;
  assert.ok(floor, bossId);
  const party = buildParty(level, star, makeEnemy(data, bossId, {dungeonId, boss: true}));
  const variants = [
    ['previous', {...data, equipmentTiers: previous}, party],
    ['standard', data, party],
  ];
  if (specialBases[star]) {
    const highCraft = structuredClone(party);
    variants.push(['oneSpecial', customWeapon(highCraft, specialBases[star]), highCraft]);
  }
  const row = {boss: data.monsters.get(bossId).name, level, star, encounter: makeEncounter(data, dungeonId, floor,
    rngFor(1), {boss: true, season: 'spring'}).map(enemy => enemy.name), results: {}};
  for (const accuracy of prepared ? [0.8] : [0.65, 0.8]) {
    row.results[accuracy] = {};
    for (const [label, rules, template] of variants) {
      const wins = [];
      for (let i = 0; i < samples; i++) {
        const seed = Math.imul(0x9e3779b9, i + 1) >>> 0;
        const enemies = makeEncounter(rules, dungeonId, floor, rngFor(seed), {boss: true, season: 'spring'});
        const game = structuredClone(template);
        const result = fight(rules, game, enemies, seed, accuracy);
        if (result.win) wins.push({rounds: result.rounds, questions: result.questions,
          down: game.party.filter(member => member.hp <= 0).length});
      }
      row.results[accuracy][label] = {wins: wins.length, rounds: mean(wins.map(win => win.rounds)),
        questions: mean(wins.map(win => win.questions)), down: mean(wins.map(win => win.down))};
    }
  }
  output.push(row);
}
console.log(JSON.stringify({samples, prepared, jobs: defaultPartySpecs(data).map(spec => spec.job), cases: output}, null, 2));
