// 全アクティブ技能を、使える条件をそろえて1回ずつ実行し、戦闘の状態が何も変わらない技能を探す。
// 「ログに技能名が出たが効果がない」（分岐の書き間違いなど）を見つけるための検査。
//   node game/verification/total-playtest/skill-effect-smoke.mjs
import { realGameData } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxHp, maxMp } from '../../js/character.js';
import { skillMaxLevel, effectiveSkill } from '../../js/growth.js';
import { createBattle, makeEnemy, setPending, resolvePending, targetKind, actionOptions } from '../../js/battle.js';

const data = realGameData();
const weapons = [...data.equipment.values()].filter(x => x.slot === 'weapon' && !x.unique);
const actives = [...data.skills.values()].filter(s => s.kind !== 'passive');

function setup(skill, level) {
  const party = defaultPartySpecs(data);
  party[0].job = skill.job;
  const game = createNewGame(data, party);
  game.facilities = { ...(game.facilities ?? {}), temple: 10 };
  for (const item of data.items.values()) game.items[item.id] = 3;
  const wanted = skill.effect.weapons ?? (skill.effect.require_weapon ? [skill.effect.require_weapon] : null);
  const weapon = wanted ? weapons.find(w => wanted.includes(w.kind)) : weapons.find(w => w.kind === 'sword');
  if (weapon) game.party[0].equip.weapon = makeGear(game, weapon.id);
  const m = game.party[0];
  m.learned = [...new Set([...m.learned, skill.id, ...(skill.effect.prerequisites ?? []).map(p => p.id)])];
  m.skillLevels = { ...(m.skillLevels ?? {}), [skill.id]: level };
  if (skill.isFinal) m.loadout.ultimate = skill.id;
  else m.loadout.actions = [...new Set([...m.loadout.actions, skill.id])];
  for (const member of game.party) { member.lv = 30; member.hp = Math.round(maxHp(data, member) * 0.5); member.mp = 999; member.ultimateGauge = 100; }
  game.party[5].hp = 0; // 蘇生技能の対象
  const enemies = [0, 1].map(() => Object.assign(makeEnemy(data, 'goblin', { lv: 5 }), { skillProfile: null, hp: 50000, maxHp: 50000, spd: 0, evasion: 0 }));
  const b = createBattle(data, game, { enemies, seed: 11 });
  b.round = 1;
  const a = b.allies[0];
  Object.assign(a, { heroCourage: 3, overlordHaki: 3, saintMiracles: 3, sageMemory: { element: 'fire', level: 1 } });
  b.turn = { side: 'ally', i: 0, bleedProcessed: true };
  return { game, b, m };
}

function target(game, b, action) {
  const kind = targetKind(data, action, game.party[0]);
  const skill = effectiveSkill(data, game.party[0], data.skills.get(action.skillId));
  if (skill.effect.select_targets) return { ...action, targets: [0, 1] };
  if (kind === 'ko_allies') return { ...action, targets: [5] };
  if (kind === 'enemy') return { ...action, target: 0 };
  if (kind === 'ally') return { ...action, target: 1 };
  if (kind === 'ko_ally') return { ...action, target: 5 };
  return { ...action, target: null };
}

const snapshot = (game, b) => JSON.stringify({
  party: game.party.map(m => [m.hp, m.mp]),
  enemies: b.enemies.map(e => [e.hp, e.statuses, e.buffs, e.debuffs]),
  allies: b.allies.map(({ statuses, buffs, masterEffects, ...rest }) => [statuses, buffs, masterEffects, rest]),
  partyBuffs: b.partyBuffs, delayed: b.delayed, field: b.field, masterTraps: b.masterTraps,
});

const noEffect = [];
const blocked = [];
for (const skill of actives) {
  const c = setup(skill, 1);
  const entry = actionOptions(data, c.game, c.b, 0).skills.find(e => e.skill.id === skill.id) ?? (skill.isFinal ? actionOptions(data, c.game, c.b, 0).ultimate : null);
  let action = { type: 'skill', skillId: skill.id };
  const elements = entry?.elements ?? skill.effect.rules?.choose_element ?? skill.effect.rules?.choose_mode ?? [];
  if (elements.length) action.element = elements.find(e => e !== 'fire') ?? elements[0];
  const items = [...(entry?.itemChoices ?? []), ...(entry?.civicItems ?? [])];
  if (items.length) action.itemId = items[0].id;
  if (entry?.natureChoices?.length) action.resourceIndex = entry.natureChoices[0].index;
  if (skill.effect.rules?.orders_party) action.targets = [1, 2].slice(0, skill.effect.rules.orders_party.count);
  if (skill.effect.rules?.civic_transfer || skill.effect.rules?.proxy_attack || skill.effect.rules?.move_blessing) action.sourceTarget = 1;
  if (skill.effect.rules?.decoy_ultimate || skill.effect.rules?.kill_followup || skill.effect.rules?.order?.enemy) action.secondaryTarget = 1;
  action = action.targets ? action : target(c.game, c.b, action);
  if (skill.effect.rules?.proxy_attack) action.secondaryTarget = action.target;
  const before = snapshot(c.game, c.b);
  try {
    setPending(c.b, action, {});
    resolvePending(data, c.game, c.b, true);
  } catch (error) {
    blocked.push(`${skill.id} ${skill.name}: 例外 ${error.message}`);
    continue;
  }
  const line = c.b.log.slice(-6).join(' / ');
  if (/使えなかった/.test(line)) { blocked.push(`${skill.id} ${skill.name}: ${entry?.reason || ''} ${line.slice(-80)}`); continue; }
  if (snapshot(c.game, c.b) === before) noEffect.push(`${skill.id} ${skill.name} [${skill.kind}] ${line.slice(-60)}`);
}
console.log(`アクティブ技能 ${actives.length}件`);
console.log(`\n効果が確認できない ${noEffect.length}件`);
for (const row of noEffect) console.log('  ' + row);
console.log(`\nこの条件では使えなかった ${blocked.length}件（条件不足の可能性が高い）`);
for (const row of blocked) console.log('  ' + row);
