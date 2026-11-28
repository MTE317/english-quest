// 全50職・全技能・ランダムな敵で、戦闘画面と同じ順序の処理を乱択で回す。
// 例外・進行不能・数値の破綻・保存の往復で壊れる状態を検出し、再現用の種と状態を残す。
//   node game/verification/total-playtest/battle-fuzz.mjs --battles=400 --seed=1
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { realGameData, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxHp, maxMp } from '../../js/character.js';
import { effectiveSkill, skillMaxLevel } from '../../js/growth.js';
import {
  createBattle, makeEnemy, nextTurn, actionOptions, setPending, prepareQuizAction, resolvePending,
  targetKind, collectBattleHits, enemyCanAct, finishBattle, battleRewards,
} from '../../js/battle.js';

const args = new Map(process.argv.slice(2).map(arg => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  return [key, value];
}));
const battles = Number(args.get('battles') ?? 300);
const firstSeed = Number(args.get('seed') ?? 1);
const roundTrip = args.get('roundtrip') !== 'false';
const preferSkills = args.get('prefer-skills') === 'true';
const outDir = fileURLToPath(new URL('./out/', import.meta.url));
const data = realGameData();
const jobs = data.jobs.filter(job => [...data.skills.values()].some(s => s.job === job.id));
const weapons = [...data.equipment.values()].filter(x => x.slot === 'weapon' && !x.unique);
const armors = [...data.equipment.values()].filter(x => x.slot !== 'weapon' && !x.unique);
const monsters = [...data.monsters.values()];
const battleItems = [...data.items.values()];

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

function teach(member, skill, level) {
  member.learned = [...new Set([...(member.learned ?? []), skill.id])];
  member.skillLevels ??= {};
  member.skillLevels[skill.id] = level;
  member.loadout ??= { actions: [], passives: [], ultimate: null };
  if (skill.isFinal) member.loadout.ultimate = skill.id;
  else {
    const key = skill.kind === 'passive' ? 'passives' : 'actions';
    member.loadout[key] = [...new Set([...(member.loadout[key] ?? []), skill.id])];
  }
}

function makeParty(rng) {
  const specs = defaultPartySpecs(data).map(spec => ({ ...spec, job: pick(rng, jobs).id }));
  const game = createNewGame(data, specs);
  game.facilities = { ...(game.facilities ?? {}), temple: 10 };
  for (const item of battleItems) if (rng() < 0.5) game.items[item.id] = 1 + Math.floor(rng() * 3);
  for (const member of game.party) {
    member.lv = 1 + Math.floor(rng() * 50);
    const skills = [...data.skills.values()].filter(s => s.job === member.job);
    // 技能を持つ武器を優先し、素手の場合も残す。
    const wanted = skills.flatMap(s => s.effect.weapons ?? (s.effect.require_weapon ? [s.effect.require_weapon] : []));
    const fitting = weapons.filter(w => wanted.includes(w.kind));
    const weapon = rng() < 0.15 ? null : pick(rng, fitting.length && rng() < 0.8 ? fitting : weapons);
    if (weapon) member.equip.weapon = makeGear(game, weapon.id);
    for (const slot of ['head', 'body', 'arms', 'legs', 'accessory']) {
      const options = armors.filter(a => a.slot === slot);
      if (options.length && rng() < 0.6) member.equip[slot] = makeGear(game, pick(rng, options).id);
    }
    for (const skill of skills) if (rng() < 0.85) teach(member, skill, 1 + Math.floor(rng() * skillMaxLevel(skill)));
    member.ultimateGauge = rng() < 0.4 ? 100 : Math.floor(rng() * 100);
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
    if (rng() < 0.08) member.hp = 0;
  }
  if (game.party.every(m => m.hp <= 0)) game.party[0].hp = 1;
  return game;
}

function makeEnemies(rng) {
  const count = 1 + Math.floor(rng() * 6);
  return Array.from({ length: count }, () => {
    const monster = pick(rng, monsters);
    const elites = data.monsterElites?.byMonster?.get?.(monster.id) ?? [];
    return makeEnemy(data, monster.id, {
      lv: 1 + Math.floor(rng() * 60), boss: rng() < 0.1,
      eliteId: elites.length && rng() < 0.2 ? pick(rng, elites).id : null,
    });
  });
}

/** 戦闘画面（battle-view.js）の選択規則を写し、画面で押せる行動だけを組み立てる。 */
function chooseAction(rng, game, b) {
  const actor = b.turn.i;
  const member = game.party[actor];
  const opts = actionOptions(data, game, b, actor);
  if (opts.landing) return opts.landing;
  const choices = [{ type: 'attack' }];
  const skillEntries = [...new Map([...opts.skills, ...(opts.ultimate?.skill ? [opts.ultimate] : [])].map(e => [e.skill.id, e])).values()];
  for (const entry of skillEntries) if (!entry.reason) choices.push({ entry });
  for (const { item, reason } of opts.items) if (!reason && rng() < 0.3) choices.push({ type: 'item', itemId: item.id });
  if (!opts.flee.reason && rng() < 0.05) choices.push({ type: 'flee' });
  const skillChoices = choices.filter(c => c.entry);
  const choice = preferSkills && skillChoices.length && rng() < 0.9 ? pick(rng, skillChoices)
    : rng() < 0.15 ? choices[0] : pick(rng, choices);
  let action;
  let targetReasons = {};
  if (choice.entry) {
    const { entry } = choice;
    const skill = entry.skill;
    action = { type: 'skill', skillId: skill.id };
    targetReasons = { ...(entry.targetReasons ?? {}), ally: entry.allyTargetReasons ?? {} };
    const elements = entry.elements ?? skill.effect.rules?.choose_element ?? skill.effect.rules?.choose_mode ?? [];
    if (elements.length) action.element = pick(rng, elements);
    if (entry.natureChoices?.length) action.resourceIndex = pick(rng, entry.natureChoices).index;
    if ((skill.effect.rules?.trio_items || skill.effect.rules?.civic_items)) {
      const items = [...(entry.itemChoices ?? []), ...(entry.civicItems ?? [])];
      if (!items.length) return null;
      action.itemId = pick(rng, items).id;
    }
    if (entry.optionalClone) action.consumeClone = rng() < 0.5;
    if (entry.optionalBlessing) action.consumeBlessing = rng() < 0.5;
    if (entry.optionalCourage) action.spendCourage = rng() < 0.5;
    if (entry.optionalHaki) action.spendHaki = rng() < 0.5;
    if (entry.boost && member.mp >= entry.boost.mp && rng() < 0.5) action.boost = true;
  } else action = choice;
  return chooseTarget(rng, game, b, action, targetReasons);
}

function chooseTarget(rng, game, b, action, targetReasons) {
  const actor = b.turn.i;
  const member = game.party[actor];
  const skill = action.type === 'skill' ? effectiveSkill(data, member, data.skills.get(action.skillId)) : null;
  const magicPrimary = skill && !skill.isFinal && skill.kind === 'attack' && skill.effect.base === 'mag'
    && Object.values(b.allies[actor].masterEffects ?? {}).some(effect => effect.nextMagicEcho)
    && targetKind(data, action, member) === 'enemies' && !skill.effect.select_targets;
  const kind = magicPrimary ? 'enemy' : targetKind(data, action, member);
  const rule = skill?.effect.rules ?? {};
  const living = game.party.flatMap((m, index) => m.hp > 0 && !b.allies[index].statuses.petrify ? [index] : []);
  if (rule.civic_transfer && action.sourceTarget == null) {
    if (!living.length) return null;
    return chooseTarget(rng, game, b, { ...action, sourceTarget: pick(rng, living) }, targetReasons);
  }
  if (rule.proxy_attack && action.sourceTarget == null) {
    const indices = game.party.flatMap((m, index) => m.hp > 0 && !['petrify', 'sleep', 'freeze', 'stun', 'paralysis', 'confusion', 'charm'].some(id => b.allies[index].statuses[id]) ? [index] : []);
    if (!indices.length) return null;
    return chooseTarget(rng, game, b, { ...action, sourceTarget: pick(rng, indices) }, targetReasons);
  }
  if (rule.orders_party) {
    const count = Math.min(rule.orders_party.count, living.length);
    const shuffled = [...living].sort(() => rng() - 0.5);
    return { ...action, targets: shuffled.slice(0, count) };
  }
  if (rule.decoy_ultimate && action.secondaryTarget == null) {
    if (!living.length) return null;
    return chooseTarget(rng, game, b, { ...action, secondaryTarget: pick(rng, living) }, targetReasons);
  }
  if (rule.move_blessing && action.sourceTarget == null) {
    return null; // 加護の所有判定は画面内部の関数で、ここでは選ばない。
  }
  if (skill?.effect.select_targets) {
    const indices = b.enemies.flatMap((enemy, index) => enemy.hp > 0 ? [index] : []);
    const limit = Math.min(skill.effect.target_limit, indices.length);
    if (!limit) return null;
    const shuffled = [...indices].sort(() => rng() - 0.5);
    return { ...action, targets: shuffled.slice(0, 1 + Math.floor(rng() * limit)) };
  }
  if (kind === 'ko_allies') {
    const indices = game.party.flatMap((t, index) => t.hp <= 0 && !b.allies[index].statuses?.petrify ? [index] : []);
    if (!indices.length) return null;
    return { ...action, targets: indices.slice(0, 2) };
  }
  if (!['enemy', 'ally', 'ko_ally'].includes(kind)) return { ...action, target: null };
  let indices;
  if (kind === 'enemy') indices = b.enemies.flatMap((enemy, index) => enemyCanAct(enemy) && !targetReasons[index] ? [index] : []);
  else if (kind === 'ko_ally') indices = game.party.flatMap((t, index) => t.hp <= 0 && !b.allies[index].statuses?.petrify ? [index] : []);
  else indices = game.party.flatMap((t, index) => t.hp > 0
    && !targetReasons.ally?.[index]
    && !(skill?.effect.master && b.allies[index].statuses?.petrify)
    && (!(rule.order_front || rule.order_speed) || b.queue.some(u => u.side === 'ally' && u.i === index))
    && !(rule.decoy_move && b.allies[actor].decoy?.target === index)
    && !(rule.cover?.target === 'selected' && index === actor) ? [index] : []);
  if (!indices.length && kind === 'ko_ally' && skill?.effect.rules?.revive && skill.kind === 'heal_all') return { ...action, target: null };
  if (!indices.length) return null;
  const target = pick(rng, indices);
  if (rule.proxy_attack) return { ...action, target, secondaryTarget: target };
  if (rule.order?.enemy) {
    const enemies = b.enemies.flatMap((enemy, index) => enemy.hp > 0 ? [index] : []);
    return { ...action, target, secondaryTarget: enemies.length ? pick(rng, enemies) : null };
  }
  if (rule.kill_followup) {
    const others = b.enemies.flatMap((enemy, index) => enemy.hp > 0 && index !== target ? [index] : []);
    return { ...action, target, secondaryTarget: others.length ? pick(rng, others) : null };
  }
  return { ...action, target };
}

function badNumbers(value, path = '$', found = []) {
  if (typeof value === 'number' && !Number.isFinite(value)) found.push(`${path}=${value}`);
  else if (value instanceof Map || value instanceof Set) found.push(`${path} is ${value.constructor.name}`);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) badNumbers(v, `${path}.${k}`, found);
  return found;
}

const failures = [];
const stats = { battles: 0, actions: 0, results: {}, skillsUsed: new Set(), maxActions: 0, refused: new Map() };
for (let n = 0; n < battles; n++) {
  const seed = firstSeed + n;
  const rng = seededRng(seed * 7919);
  let game; let b; let step = 0; let lastAction = null;
  const trace = [];
  try {
    game = makeParty(rng);
    b = createBattle(data, game, { enemies: makeEnemies(rng), seed: seed * 104729 });
    const initial = structuredClone({ game, b });
    while (!b.result) {
      if (++step > 4000) throw new Error('4000行動を超えても戦闘が終わらない');
      if (!b.pending && !b.turn) collectBattleHits(b, () => nextTurn(data, game, b));
      if (b.result) break;
      const action = chooseAction(rng, game, b);
      if (!action) {
        // 画面で選べない場合は通常攻撃に切り替える。
        const fallback = chooseTarget(rng, game, b, { type: 'attack' }, {});
        if (!fallback) throw new Error('通常攻撃の対象もいない');
        lastAction = fallback;
      } else lastAction = action;
      trace.push({ actor: b.turn.i, job: game.party[b.turn.i].job, action: lastAction });
      if (trace.length > 30) trace.shift();
      let ready;
      collectBattleHits(b, () => { ready = prepareQuizAction(data, game, b); });
      if (!ready) continue;
      setPending(b, lastAction, { wordId: 'fuzz', choices: [], answerIndex: 0 });
      if (lastAction.skillId) stats.skillsUsed.add(lastAction.skillId);
      const logBefore = b.log.length;
      collectBattleHits(b, () => resolvePending(data, game, b, rng() < 0.7));
      stats.actions++;
      if (lastAction.skillId) {
        // 画面のメニューで選べた技能が、実行時に「使えなかった」になる食い違い（1ターン無駄になる）
        const name = data.skills.get(lastAction.skillId).name;
        const refused = b.log.slice(Math.max(0, logBefore - 40)).find(line => line.startsWith(`${name}は使えなかった`));
        if (refused && !b.log.slice(0, Math.max(0, logBefore - 40)).includes(refused)) {
          const key = `${lastAction.skillId}: ${refused}`;
          stats.refused.set(key, (stats.refused.get(key) ?? 0) + 1);
        }
      }
      const broken = badNumbers({ party: game.party.map(m => ({ hp: m.hp, mp: m.mp, gauge: m.ultimateGauge })), battle: b });
      if (broken.length) throw new Error(`数値の破綻: ${broken.slice(0, 5).join(', ')}`);
      if (roundTrip && rng() < 0.25) {
        // 画面を閉じて開き直したときと同じく、JSONで保存・復元した状態で続ける。
        ({ game, b } = JSON.parse(JSON.stringify({ game, b })));
      }
    }
    finishBattle(data, game, b);
    if (b.result === 'win') battleRewards(data, game, b, { dungeonId: null });
    stats.results[b.result] = (stats.results[b.result] ?? 0) + 1;
    stats.maxActions = Math.max(stats.maxActions, step);
    void initial;
  } catch (error) {
    failures.push({ seed, step, message: error.message, stack: error.stack?.split('\n').slice(0, 6).join('\n'),
      lastAction, trace: trace.slice(-8), jobs: game?.party.map(m => m.job) });
  }
  stats.battles++;
}

const summary = {
  battles: stats.battles, actions: stats.actions, results: stats.results, maxActions: stats.maxActions,
  skillsUsed: stats.skillsUsed.size, skillsTotal: [...data.skills.values()].filter(s => s.kind !== 'passive').length,
  failures: failures.length,
  distinctFailures: [...new Set(failures.map(f => f.message))],
  refusedAfterMenu: Object.fromEntries([...stats.refused].sort((a, b) => b[1] - a[1])),
};
mkdirSync(outDir, { recursive: true });
writeFileSync(new URL(`./out/battle-fuzz-${firstSeed}.json`, import.meta.url), JSON.stringify({ summary, failures }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const f of failures.slice(0, 6)) console.log(`\n--- seed ${f.seed} step ${f.step}: ${f.message}\n${f.stack}\nlast=${JSON.stringify(f.lastAction)} jobs=${f.jobs}`);
if (args.get('strict') === 'true') assert.equal(failures.length, 0);
