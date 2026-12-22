// node game/verification/skill-retention/compare.mjs [各条件の戦闘数]
// 正答率100%、同じ敵編成・装備・初期乱数を対にし、通常戦で維持効果だけを比較する。
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, canEquip, maxHp, maxMp } from '../../js/character.js';
import { equipSkill, skillMaxLevel } from '../../js/growth.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../../js/encounter-stat-preview.js';
import { makeEnemy, createBattle, nextTurn, actionOptions, setPending, resolvePending } from '../../js/battle.js';

const data = await loadLiveData(), run = {};
pinEnemyStatPreview(data, run);
const live = encounterStatsForRun(data, run);
const trials = Number(process.argv[2] ?? 200);
assert.ok(Number.isSafeInteger(trials) && trials > 0);
const familiar = 'V2-witch-A02';

function partyFor(rank, setup, attack, contract) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const actions = [[setup], contract ? [attack, familiar] : [attack],
    ['V2-warrior-A01'], ['V2-white_mage-A01'], ['V2-hunter-A01'], ['V2-black_mage-A01']];
  const weapon = attack === 'V2-assassin-A05' ? 'dagger' : 'staff';
  const preferred = [setup === 'V2-hunter-A04' ? 'bow' : weapon, weapon, 'sword', 'staff', 'bow', 'staff'];
  for (const [i, member] of game.party.entries()) {
    const skills = actions[i].map(id => data.skills.get(id)), job = skills[0].job;
    Object.assign(member, {job, lv:rank * 10 - 5, visitedJobs:[job], learned:actions[i],
      skillLevels:Object.fromEntries(skills.map(s => [s.id, Math.min(3, skillMaxLevel(s))])),
      loadout:{actions:[],passives:[],ultimate:[]}});
    for (const slot in member.equip) member.equip[slot] = null;
    for (const slot of ['weapon','body','head','arm','cloak']) {
      const choices = [...data.equipment.values()].filter(e => e.star === rank && e.slot === slot &&
        /_t[0-9]+$/.test(e.id) && !e.unique);
      if (slot === 'weapon') choices.sort((a,b) => Number(b.kind === preferred[i]) - Number(a.kind === preferred[i]));
      for (const item of choices) {
        const gear = makeGear(game, item.id);
        if (canEquip(data, member, slot, gear).ok) {
          member.equip[slot] = gear;
          break;
        }
      }
    }
    assert.ok(member.equip.weapon);
    for (const s of skills) equipSkill(data, member, s.id);
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  return game;
}

function fight(base, formation, seed, status, attack, contract, enabled, totals) {
  const game = structuredClone(base), {party} = game;
  const enemies = formation.ids.map(id => makeEnemy(live, id, {dungeonId:formation.dungeonId, boss:false}));
  const b = createBattle(live, game, {enemies, seed});
  let turn, actions = 0;
  const hp = i => party[i].hp / maxHp(data, party[i]);
  while ((turn = nextTurn(live, game, b, {onEnemyAction:() => totals.enemyActions++}))) {
    assert.ok(++actions <= 300);
    const i = turn.i, actor = b.allies[i];
    const alive = enemies.map((_, k) => k).filter(k => enemies[k].hp > 0 && !enemies[k].statuses.petrify);
    const awake = alive.filter(k => !enemies[k].statuses[status]).sort((a,b) => enemies[a].hp - enemies[b].hp);
    const ready = alive.find(k => enemies[k].statuses[status] && !enemies[k].statuses[status].preserved);
    let target = awake[0] ?? alive[0], id = party[i].loadout.actions[0];
    // 付与役はHPの高い敵を狙う。他の味方はできるだけ状態を壊さない。
    if (i === 0) {
      target = awake.sort((a,b) => enemies[b].hp - enemies[a].hp)[0] ?? target;
      if (enemies[target].statuses[status]) id = null;
    }
    if (i === 1 && ready != null) target = ready;
    if (i === 1 && contract) {
      id = familiar;
      target = i;
      contract = false;
    }
    if (i === 3) {
      const low = party.map((_,k) => k).filter(k => party[k].hp > 0).sort((a,b) => hp(a) - hp(b))[0];
      if (hp(low) < .65) target = low;
      else id = null;
    }
    if (id && actionOptions(live, game, b, i).skills.find(s => s.skill.id === id)?.reason) {
      id = null;
      target = alive[0];
    }
    const state = enemies[target]?.statuses[status], uses = actor.familiar?.uses;
    const check = id === attack && state && !state.preserved;
    if (check) totals.attempts++;
    // 対照群ではこの一撃中のみ維持を使用済みにする。ミス・無効時は元に戻す。
    if (check && !enabled) state.preserved = true;
    setPending(b, id ? {type:'skill',skillId:id,target} : {type:'attack',target}, {answerIndex:0});
    const result = resolvePending(live, game, b, true);
    assert.ok(!result.blocked, result.blocked);
    if (check && !enabled) delete state.preserved;
    if (check && enemies[target].statuses[status]?.preserved) {
      totals.kept++;
      if (uses && actor.familiar?.uses === uses) totals.saved++;
    }
  }
  assert.ok(b.result);
  totals.wins += Number(b.result === 'win');
  totals.rounds += b.round;
}

for (const extra of [false,true]) for (const rank of [3,5,7]) {
  const formations = data.worldRoutes.nodes.filter(n => n.rank === rank).flatMap(n =>
    (n.sections ?? []).flatMap(s => (s.formation?.patterns ?? []).map(p => ({dungeonId:n.id, ids:p.enemies}))))
    .filter(f => f.ids.length > 1 && !f.ids.some(id => data.monsters.get(id).isBoss));
  assert.ok(formations.length);
  for (const [status, contract] of [['sleep',false],['freeze',false],['freeze',true]]) {
    const setup = status === 'sleep' ? (extra ? 'V2-hunter-A04' : 'V2-thief-A06') :
      (extra ? 'V2-black_mage-A08' : 'V2-witch-A04');
    const attack = status === 'sleep' ? 'V2-assassin-A05' : 'V2-witch-A01';
    const base = partyFor(rank, setup, attack, contract);
    const totals = [false,true].map(() => ({wins:0, rounds:0, enemyActions:0, attempts:0, kept:0, saved:0}));
    for (let j = 0; j < trials; j++) {
      const formation = formations[(j * 13 + Math.floor(j / 7)) % formations.length];
      for (const [index, out] of totals.entries())
        fight(base, formation, (extra ? 442312 : 201311) + j * 37, status, attack, contract, Boolean(index), out);
    }
    console.log(JSON.stringify({rank, setup, attack, contract, trials, before:totals[0], after:totals[1]}));
  }
}
