import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { canEquip, maxHp, maxMp, attackSpellPower, scytheSpellPower } from '../js/character.js';
import { fixedScytheSpellEligible } from '../js/fixed-equipment-combat.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { changeJob, learnAndEquipSkill } from '../js/growth.js';
import { createBattle, makeEnemy, nextTurn, prepareQuizAction, setPending, resolvePending } from '../js/battle.js';

const data = await loadPublicGameData();
const id = 'V2-witch-A91';

test('魔女の直接攻撃魔法は鎌術補助の対象、使い魔への指図は対象外', () => {
  // Explicit independent current-master coverage, not a loop over the same
  // allow-list used by the implementation.
  const spells = [...data.skills.values()].filter(s =>
    ['witch', 'necromancer'].includes(s.job) && s.kind === 'attack' && s.effect.base === 'mag');
  assert.equal(spells.length, 13);
  for (const s of spells) assert.equal(fixedScytheSpellEligible(s), s.id !== 'V2-witch-A05', s.id);
});

function cast(seed, quality) {
  const g = createNewGame(data, defaultPartySpecs(data), { fixedEquipment: true });
  const m = g.party[0];
  g.unlockedJobs.push('witch');
  for (const slot of Object.keys(m.equip)) m.equip[slot] = null;
  supplyJobMaterials(data, g, 0, 'witch');
  changeJob(data, g, 0, 'witch');
  assert.equal(m.job, 'witch');
  m.lv = 35; m.ap = 10000;
  for (const slot of Object.keys(m.equip)) m.equip[slot] = null;
  const gear = makeFixedEquipmentGear(data.fixedEquipmentCatalog, g, 'weapon_scythe_2h_s3', quality);
  assert.ok(canEquip(data, m, 'weapon', gear).ok);
  m.equip.weapon = gear;
  m.hp = maxHp(data, m); m.mp = maxMp(data, m);
  learnAndEquipSkill(data, m, id);
  assert.ok(m.loadout.actions.includes(id));
  const skill = data.skills.get(id);
  const spell = scytheSpellPower(data, m);
  const effective = attackSpellPower(data, m, skill);
  assert.ok(spell > 0);
  const e = Object.assign(makeEnemy(data, 'goblin'), {
    hp: 100000, maxHp: 100000, res: 0, evasion: 0,
    weak: [], strongWeak: [], resist: [], immune: [], statusAffinity: {}
  });
  const b = createBattle(data, g, { enemies: [e], seed });
  b.round = 1; b.queue = [{ side: 'ally', i: 0 }];
  assert.equal(nextTurn(data, g, b).i, 0);
  assert.ok(prepareQuizAction(data, g, b));
  setPending(b, {type:'skill', skillId:id, target:0}, {wordId:'scythe-regression'});
  const result = resolvePending(data, g, b, true);
  assert.ok(!result.blocked, result.blocked);
  return { spell, effective, damage: 100000 - b.enemies[0].hp };
}

test('公開データの氷魔法は装備した鎌の術威力を実戦に反映する', () => {
  const measurements = [110,111,112,113,114,115].map(seed =>
    ({seed, low: cast(seed, 0), high: cast(seed, 3)}));
  if(process.env.SCYTHE_AUDIT) console.log(JSON.stringify(measurements));
  for (const row of measurements) {
    assert.equal(row.low.effective, row.low.spell);
    assert.equal(row.high.effective, row.high.spell);
    if(row.low.damage > 0)
      assert.ok(row.high.damage > row.low.damage);
  }
  assert.ok(measurements.some(row => row.low.damage > 0));
});
