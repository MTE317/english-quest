// 戦闘の合間の「おまかせ回復」。セット中の回復魔法と道具で、蘇生 → 状態異常 → HP → MP の順に回復する。
//
// 魔法は戦闘と同じ計算で効かせるため、使い捨ての仮の戦闘で実際に使い、HP・MP・状態異常だけを反映する
// （奥義ゲージ・障壁・強化などは持ち越さない）。英語の問題は出ない。減ったものを戻すだけで強くはならない。
//
// 無限ループにしないための約束
// - 魔法でMPを回復しない（MPを戻すのは道具だけ）。MPを生む技能（奉納の祈りなど）は候補にしない。
// - 1手ごとに（倒れた人数, 状態異常の数, 道具の数, HPの不足, MPの不足）の組が辞書順で必ず減る。
//   蘇生は人数、治療は異常の数、道具は個数、魔法のHP回復はHPの不足を減らし、それより前の値を増やさない。
//   どの値も0以上の整数なので、MPを道具で戻してまた魔法で回復する段階を何周しても必ず終わる。
// - 念のため全体の回数にも上限を置く。
// - 1回押せば止まる所まで回復する（もう一度押しても何もしない）。
// - 戦闘ごとに用意される資源（補給札・皿・薬効・契約・奇跡・勇気など）や「1戦1回」の技能は使わない。
//   仮の戦闘は毎回新しく作るので、戦闘の外で使うと資源や回数制限が毎回戻ってしまうため。
// - 戦闘の外で魔法を唱えても、術者の状態異常の残り回数は減らさない（唱えて異常を消す抜け道を作らない）。
// - 蘇生道具は手持ちの回復手段と回復後の不足・費用を比較し、治療は安い順に使う。HP・MPの道具は今の道具屋で買える物だけを使い、
//   効き目の半分以上が無駄になる時は使わない（宝箱などで得た上位品は温存する）。
import { createBattle, makeEnemy, setPending, resolvePending, finishBattle, actionOptions, targetKind } from './battle.js?v=enemy-redesign-runtime-3-skill-fixed-1';
import { maxHp, maxMp } from './character.js?v=enemy-redesign-runtime-3';
import { effectiveSkill } from './growth.js?v=enemy-redesign-runtime-3';
import { skillCuresPetrify } from './skill-cure-targets.js';
import { FIELD_ITEM_EFFECTS, useItemOutsideBattle } from './dungeon.js?v=inheritance-gates-2-escape-reroll-1';
import { itemShopStock } from './town.js?v=enemy-redesign-runtime-3';

export const AUTO_RECOVERY_MAX_STEPS = 200;
export const PHASES = ['revive', 'cure', 'hp', 'mp'];
const PHASE_KEY = { revive: 'ko', cure: 'statuses', hp: 'hp', mp: 'mp' };
const FRIENDLY_TARGETS = new Set(['ally', 'allies', 'ko_ally', 'ko_allies', 'self']);
// 戦闘ごとの資源・品物・特別な選択を使う技能の規則
const BATTLE_RESOURCE_RULES = ['trio', 'civic', 'nature', 'trio_items', 'civic_items', 'ticket_heal', 'orders_party',
  'decoy_ultimate', 'civic_transfer', 'proxy_attack', 'move_blessing', 'calm'];
const ITEM_PHASE = {
  revive_pct: 'revive', cure_status: 'cure', heal_hp: 'hp', heal_hp_pct: 'hp', heal_hp_all: 'hp', heal_hp_all_pct: 'hp',
  heal_mp: 'mp', heal_mp_pct: 'mp',
};

const petrified = member => (member.persist ?? []).includes('petrify');
const canAct = member => member.hp > 0 && !petrified(member);

/** 回復が必要な量。段階ごとの不足を整数で返す。 */
export function recoveryNeed(data, game, caps = null) {
  const need = { ko: 0, statuses: 0, hp: 0, mp: 0 };
  game.party.forEach((member, index) => {
    if (member.hp <= 0 && !petrified(member)) need.ko += 1;
    need.statuses += (member.persist ?? []).filter(id => data.statusEffects.has(id)).length;
    if (canAct(member)) {
      need.hp += Math.max(0, (caps?.[index].hp ?? maxHp(data, member)) - member.hp);
      need.mp += Math.max(0, (caps?.[index].mp ?? maxMp(data, member)) - member.mp);
    }
  });
  return need;
}

/** 回復の途中で最大HP・最大MPは変わらないので、最初に1回だけ計算する。 */
const partyCaps = (data, game) => game.party.map(member => ({ hp: maxHp(data, member), mp: maxMp(data, member) }));

/** その段階で選んでよい結果か：段階の不足を減らし、前の段階の不足を増やさない。 */
function improves(phase, before, after) {
  const order = PHASES.indexOf(phase);
  for (let i = 0; i < order; i++) if (after[PHASE_KEY[PHASES[i]]] > before[PHASE_KEY[PHASES[i]]]) return false;
  return after[PHASE_KEY[phase]] < before[PHASE_KEY[phase]];
}

function sameJson(a, b) { return JSON.stringify(a ?? null) === JSON.stringify(b ?? null); }

/** 仮の戦闘用の軽い写し。図鑑は空にして、本物の図鑑・所持品に戦闘の記録を残さない。 */
function simulationGame(game) {
  return { ...game, party: structuredClone(game.party), items: { ...(game.items ?? {}) }, catalog: {}, quests: structuredClone(game.quests ?? []) };
}

let dummy;
function dummyEnemy(data) {
  dummy ??= (() => {
    const id = [...data.monsters.keys()][0];
    return { id };
  })();
  return Object.assign(makeEnemy(data, dummy.id, { lv: 1 }), { hp: 1e9, maxHp: 1e9, spd: 0, skillProfile: null });
}

function newBattle(data, game) {
  const b = createBattle(data, game, { enemies: [dummyEnemy(data)], seed: 1, canFlee: false });
  b.round = 1;
  return b;
}

/** 戦闘ごとの資源が減った、または「1戦1回」の記録が増えた */
function usedBattleResource(before, after) {
  if ((after.once?.length ?? 0) > (before.once?.length ?? 0)) return true;
  for (const [key, value] of Object.entries(before)) {
    if (typeof value === 'number' && typeof after[key] === 'number' && after[key] < value
      && !['jobOpportunities', 'evadeCounterRound', 'loaded', 'anger', 'rhythm'].includes(key)) return true;
  }
  return false;
}

/** 魔法を1回、仮の戦闘で使う。使えなかった・戦闘の資源を使った・品物が減った場合は null。 */
const TICK_GUARD = 1000;
function castInField(data, game, caster, action) {
  const sim = simulationGame(game);
  // 行動のたびに減る状態異常の残り回数を、仮の戦闘では減らさない（治療の効果で消えた分だけを反映する）。
  const member = sim.party[caster];
  member.persistState ??= {};
  for (const id of member.persist ?? []) {
    const def = data.statusEffects.get(id);
    const state = member.persistState[id] ?? { turns: def?.turns ?? 1, n: 1 };
    member.persistState[id] = { ...state, turns: (Number(state.turns) || 1) + TICK_GUARD };
  }
  const b = newBattle(data, sim);
  b.turn = { side: 'ally', i: caster, bleedProcessed: true };
  const before = structuredClone(b.allies[caster]);
  const start = b.log.length;
  try {
    setPending(b, action, {});
    if (resolvePending(data, sim, b, true).blocked) return null;
  } catch {
    return null;
  }
  const name = data.skills.get(action.skillId)?.name;
  if (b.log.slice(start).some(line => line.startsWith(`${name}は使えなかった`))) return null;
  if (usedBattleResource(before, b.allies[caster])) return null;
  finishBattle(data, sim, b);
  if (!sameJson(sim.items, game.items) || sim.gold !== game.gold) return null;
  const original = game.party[caster];
  const after = sim.party[caster];
  for (const id of after.persist ?? []) {
    if (original.persistState?.[id]) after.persistState[id] = structuredClone(original.persistState[id]);
    else delete after.persistState?.[id];
  }
  return sim;
}

/** 魔法で使ってよい技能（セット中・奥義でない・MPだけで使える・味方が対象） */
export function fieldSkillEntries(data, game, caster) {
  if (!canAct(game.party[caster])) return [];
  const sim = simulationGame(game);
  const b = newBattle(data, sim);
  b.turn = { side: 'ally', i: caster, bleedProcessed: true };
  return actionOptions(data, sim, b, caster).skills.filter(entry => {
    const skill = entry.skill;
    if (entry.reason || skill.isFinal || entry.hpCost || skill.effect.select_targets) return false;
    if (BATTLE_RESOURCE_RULES.some(key => skill.effect.rules?.[key])) return false;
    if (entry.itemChoices?.length || entry.civicItems?.length || entry.natureChoices?.length) return false;
    return FRIENDLY_TARGETS.has(targetKind(data, { type: 'skill', skillId: skill.id }, game.party[caster]));
  });
}

function skillActions(data, game, caster, entry, phase) {
  const kind = targetKind(data, { type: 'skill', skillId: entry.skill.id }, game.party[caster]);
  const base = { type: 'skill', skillId: entry.skill.id };
  const variants = entry.elements?.length ? entry.elements.map(element => ({ ...base, element })) : [base];
  const needs = index => {
    const member = game.party[index];
    if (phase === 'revive') return member.hp <= 0 && !petrified(member);
    if (phase === 'cure') return member.hp > 0 && (member.persist ?? []).length > 0
      && (!petrified(member) || skillCuresPetrify(data, entry.skill));
    if (!canAct(member)) return false;
    return member.hp < maxHp(data, member);
  };
  const targets = game.party.map((_, index) => index).filter(needs);
  if (!targets.length) return [];
  if (kind === 'ally' || kind === 'ko_ally') return variants.flatMap(action => targets.map(target => ({ ...action, target })));
  if (kind === 'ko_allies') return variants.map(action => ({ ...action, targets: targets.slice(0, 2) }));
  return variants.map(action => ({ ...action, target: null }));
}

/** 道具の効き目（無駄の判定に使う） */
function itemNominal(item, game, target, caps) {
  const living = game.party.map((m, index) => index).filter(index => canAct(game.party[index]));
  switch (item.effect) {
    case 'heal_hp': return item.value;
    case 'heal_hp_pct': return Math.round(caps[target].hp * item.value / 100);
    case 'heal_hp_all': return item.value * living.length;
    case 'heal_hp_all_pct': return living.reduce((sum, index) => sum + Math.round(caps[index].hp * item.value / 100), 0);
    case 'heal_mp': return item.value;
    case 'heal_mp_pct': return Math.round(caps[target].mp * item.value / 100);
    default: return 0;
  }
}

/** 効き目のうち、無駄にしてよい割合の下限（balance.json の auto_recovery.item_min_use。なければ半分） */
function itemMinUse(data) {
  const value = Number(data.balance?.auto_recovery?.item_min_use);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.5;
}

function itemCandidates(data, game, phase, before, caps) {
  const result = [];
  // 蘇生・治療は戦えなくなるので手持ちのどれでも使う（安い順）。HP・MPは今の道具屋で買える（補充できる）道具だけ。
  const stocked = new Set(itemShopStock(data, game).map(({ item }) => item.id));
  const anyItem = phase === 'revive' || phase === 'cure';
  for (const [id, count] of Object.entries(game.items ?? {})) {
    const item = data.items.get(id);
    if (!(count > 0) || !item || !(anyItem || stocked.has(id)) || !FIELD_ITEM_EFFECTS.includes(item.effect) || ITEM_PHASE[item.effect] !== phase) continue;
    const targets = item.effect.endsWith('_all') || item.effect.endsWith('_all_pct') ? [game.party.findIndex(canAct)] : game.party.map((_, i) => i);
    for (const target of targets) {
      if (target < 0) continue;
      const sim = { ...game, party: structuredClone(game.party), items: { ...game.items } };
      try { useItemOutsideBattle(data, sim, id, target); } catch { continue; }
      const after = recoveryNeed(data, sim, caps);
      if (!improves(phase, before, after)) continue;
      const gain = before[PHASE_KEY[phase]] - after[PHASE_KEY[phase]];
      // 買った道具は、効き目の半分以上が無駄になるなら使わない（少しだけ減っている時など）。
      const nominal = itemNominal(item, game, target, caps);
      if (nominal && gain < nominal * itemMinUse(data)) continue;
      result.push({ type: 'item', id, item, target, sim, gain, cost: Math.max(1, item.price ?? 1) });
    }
  }
  return result;
}

/**
 * 回復に関係する技能だけを最初に選ぶ。HPが1の味方・状態異常の味方・戦闘不能の味方がいる試しの状態で1回使い、
 * HP・状態異常・戦闘不能が何も変わらない技能（護衛・号令・歌など）は候補から外す。
 */
const probeCache = new Map();
const memberSignature = member => JSON.stringify([member.job, member.lv, member.learned, member.skillLevels, member.loadout,
  member.common, Object.values(member.equip ?? {}).map(gear => gear && [gear.id, gear.rarity, gear.affixes, gear.lv, gear.plus])]);

export function recoverySkills(data, game) {
  // 仲間の職業・技能・装備が同じなら、前回の調べた結果を使う。
  const key = JSON.stringify(game.party.map(memberSignature));
  const cached = probeCache.get(key);
  if (cached?.data === data) return cached.skills;
  const skills = probeRecoverySkills(data, game);
  if (probeCache.size > 20) probeCache.clear();
  probeCache.set(key, { data, skills });
  return skills;
}

function probeRecoverySkills(data, game) {
  // 行動を止めない異常。術者に付けても魔法は使え、自分を治す技能を見つけられる。
  const casterStatuses = ['poison', 'fear'].filter(id => data.statusEffects.has(id));
  // 呪い（回復阻害）と石化は回復・治療の確認を邪魔するので試しの対象には付けない。
  const targetStatuses = [...data.statusEffects.keys()].filter(id => !['stun', 'taunt', 'curse', 'petrify'].includes(id));
  const result = [];
  // 今は戦闘不能・石化でも、途中で蘇生・治療されれば使えるので、全員の技能を調べておく。
  game.party.forEach((member, caster) => {
    const probe = { ...game, party: structuredClone(game.party) };
    const others = probe.party.map((_, index) => index).filter(index => index !== caster);
    const [hurt, down] = others;
    probe.party.forEach((m, index) => {
      m.persist = []; delete m.persistState;
      m.hp = maxHp(data, m);
    });
    Object.assign(probe.party[caster], { hp: 1, mp: maxMp(data, probe.party[caster]), persist: [...casterStatuses] });
    if (hurt != null) Object.assign(probe.party[hurt], { hp: 1, persist: [...targetStatuses] });
    if (down != null) probe.party[down].hp = 0;
    const found = new Map();
    function check(probe, stoneOnly = false) {
      for (const entry of fieldSkillEntries(data, probe, caster)) {
        if (stoneOnly && !skillCuresPetrify(data, entry.skill)) continue;
        const base = { type: 'skill', skillId: entry.skill.id, ...(entry.elements?.length ? { element: entry.elements[0] } : {}) };
        const kind = targetKind(data, base, probe.party[caster]);
        const action = kind === 'ally' ? (hurt != null ? { ...base, target: hurt } : null)
          : kind === 'ko_ally' ? (down != null ? { ...base, target: down } : null)
            : kind === 'ko_allies' ? (down != null ? { ...base, targets: [down] } : null)
              : { ...base, target: null };
        // 段階ごとに試す技能を絞るため、回復・治療・蘇生のどれが起きたかを記録する。
        const effects = found.get(entry.skill.id)?.effects ?? { revive: false, cure: false, hp: false };
        const note = sim => sim?.party.forEach((m, index) => {
          const before = probe.party[index];
          if (before.hp <= 0 && m.hp > 0) effects.revive = true;
          else if (before.hp > 0 && m.hp > before.hp) effects.hp = true;
          if ((before.persist ?? []).some(id => !(m.persist ?? []).includes(id))) effects.cure = true;
        });
        note(action && castInField(data, probe, caster, action));
        // 対象を選べる技能は、術者自身を対象にした場合も確かめる（自分だけを治す技能など）。
        if (kind === 'ally' && !stoneOnly) note(castInField(data, probe, caster, { ...base, target: caster }));
        if (effects.revive || effects.cure || effects.hp) found.set(entry.skill.id, { caster, skill: entry.skill, entry, effects });
      }
    }
    check(probe);
    // 石化専用の治療は、通常状態異常を付けた試し打ちでは見つからない。
    // 対応する装着技能がある術者だけ別の対象で実際に治せるかを調べる。
    if (hurt != null && (member.loadout?.actions ?? []).some(id => {
      const skill = data.skills.get(id);
      return skill && skillCuresPetrify(data, effectiveSkill(data, member, skill));
    })) {
      const stoneProbe = { ...probe, party: structuredClone(probe.party) };
      stoneProbe.party[hurt].persist = ['petrify'];
      check(stoneProbe, true);
    }
    result.push(...found.values());
  });
  return result;
}

const statusSignature = member => [member.hp <= 0, [...(member.persist ?? [])].sort()];

/**
 * 回復・治療・蘇生の効き目は、術者と各仲間の状態異常・戦闘不能が同じなら変わらない（HPは上限で頭打ちになるだけ）。
 * HPの段階では全員のHPを1にして1回試し、仲間ごとの回復量・治る異常・蘇生・消費MPを覚えて予測に使う。
 * 実際に使う前には今の状態で試し直す（confirm）。
 */
function predict(data, game, caster, action, phase, memo) {
  // 単体の魔法は術者と対象の状態だけで効き目が決まる。全体の魔法は全員の状態で決まる。
  const involved = action.target != null ? [...new Set([caster, action.target])] : game.party.map((_, index) => index);
  const key = JSON.stringify([caster, action, phase, involved.map(index => statusSignature(game.party[index]))]);
  if (memo.has(key)) return memo.get(key);
  const probe = { ...game, party: structuredClone(game.party) };
  probe.party[caster].mp = maxMp(data, probe.party[caster]);
  if (phase === 'hp') for (const member of probe.party) if (canAct(member)) member.hp = 1;
  const sim = castInField(data, probe, caster, action);
  const result = sim ? {
    cost: Math.max(1, probe.party[caster].mp - sim.party[caster].mp),
    members: sim.party.map((after, index) => {
      const before = probe.party[index];
      if (!involved.includes(index)) return { heal: 0, revived: false, cured: 0 };
      return {
        heal: before.hp > 0 ? Math.max(0, after.hp - before.hp) : 0,
        revived: before.hp <= 0 && after.hp > 0,
        cured: (before.persist ?? []).filter(id => !(after.persist ?? []).includes(id)).length,
      };
    }),
  } : null;
  memo.set(key, result);
  return result;
}

function magicCandidates(data, game, phase, skills, memo, caps) {
  if (phase === 'mp') return []; // MPは道具だけで戻す（MPと回復の往復をしない）
  const result = [];
  for (const { caster, entry, effects } of skills) {
    const member = game.party[caster];
    if (!canAct(member) || !effects[phase]) continue;
    for (const action of skillActions(data, game, caster, entry, phase)) {
      const prediction = predict(data, game, caster, action, phase, memo);
      if (!prediction || member.mp < prediction.cost) continue;
      const gain = prediction.members.reduce((sum, effect, index) => sum + (phase === 'revive' ? Number(effect.revived)
        : phase === 'cure' ? effect.cured
          : canAct(game.party[index]) ? Math.min(effect.heal, Math.max(0, caps[index].hp - game.party[index].hp)) : 0), 0);
      if (gain > 0) result.push({ type: 'skill', skill: entry.skill, caster, action, gain, cost: prediction.cost });
    }
  }
  return result;
}

/** 予測で選んだ魔法は、今の状態で実際に試し、不足が減る場合だけ使う。 */
function confirm(data, game, phase, before, candidate, caps) {
  if (candidate.sim) return candidate;
  const sim = castInField(data, game, candidate.caster, candidate.action);
  if (!sim || !improves(phase, before, recoveryNeed(data, sim, caps))) return null;
  return { ...candidate, sim };
}

const best = list => list.sort((a, b) => b.gain / b.cost - a.gain / a.cost || b.gain - a.gain || a.cost - b.cost)[0] ?? null;

// 蘇生後に対象をどれだけ回復できるかを、手持ちの回復魔法の実測予測と
// 現在補充可能な道具だけで見積もる。購入・MP生成・道具の実消費はしない。
// 複数の蘇生候補のHP不足を最優先し、同じ回復見込みなら総費用を比較する。
function reviveEstimate(data, candidate, skills, memo, caps, stocked) {
  const { sim, target, cost } = candidate;
  const cap = caps[target].hp;
  let missing = cap - sim.party[target].hp;
  let total = cost;
  // 同一術者のMPを複数技能に重複して数えない。対象に届く実際の回復だけを評価。
  const capacities = new Map();
  for (const { caster, entry, effects } of skills) {
    if (!effects.hp || !canAct(sim.party[caster])) continue;
    for (const action of skillActions(data, sim, caster, entry, 'hp')) {
      if (action.target != null && action.target !== target && caster !== target) continue;
      const prediction = predict(data, sim, caster, action, 'hp', memo);
      if (!prediction) continue;
      const potential = (prediction.members[target]?.heal ?? 0)
        * Math.floor(sim.party[caster].mp / prediction.cost);
      capacities.set(caster, Math.max(capacities.get(caster) ?? 0, potential));
    }
  }
  for (const amount of capacities.values()) missing = Math.max(0, missing - amount);
  // 有限在庫。通常の回復と同じ無駄判定で、効率順に残りを埋める。
  const items = Object.entries(sim.items ?? {}).flatMap(([id, count]) => {
    const item = data.items.get(id);
    if (!item || !stocked.has(id) || ITEM_PHASE[item.effect] !== 'hp' || count <= 0) return [];
    const effect = item.effect.replace('_all', '');
    const heal = effect === 'heal_hp_pct' ? Math.round(cap * item.value / 100) : item.value;
    return heal > 0 ? [{ heal, count, price: Math.max(1, item.price ?? 1) }] : [];
  }).sort((a,b) => b.heal/b.price-a.heal/a.price || a.price-b.price);
  if (!(sim.party[target].persist ?? []).some(id => data.statusEffects.get(id)?.kind === 'noheal')) {
    for (const { heal, count, price } of items) {
      for (let n = 0; n < count && missing > 0; n++) {
        const gain = Math.min(heal, missing);
        if (gain < heal * itemMinUse(data)) break;
        missing -= gain;
        total += price;
      }
    }
  }
  return { missing: missing <= cap * .05 ? 0 : missing / cap, total };
}

function bestRevive(data, game, candidates, skills, caps) {
  if (candidates.length <= 1) return candidates[0] ?? null;
  const stocked = new Set(itemShopStock(data, game).map(({ item }) => item.id));
  // 蘇生候補で状態が違うため、通常の回復予測キャッシュとは分離。
  const memo = new Map();
  const scored = candidates.map(candidate => ({ candidate,
    ...reviveEstimate(data, candidate, skills, memo, caps, stocked) }));
  scored.sort((a,b) => a.missing-b.missing || a.total-b.total || a.candidate.cost-b.candidate.cost
    || a.candidate.target-b.candidate.target);
  return scored[0].candidate;
}

function describeChanges(data, before, after) {
  const parts = [];
  before.party.forEach((member, index) => {
    const now = after.party[index];
    const changes = [];
    if (member.hp <= 0 && now.hp > 0) changes.push('蘇生');
    else if (now.hp > member.hp) changes.push(`HP+${now.hp - member.hp}`);
    if (now.mp > member.mp) changes.push(`MP+${now.mp - member.mp}`);
    const cured = (member.persist ?? []).filter(id => !(now.persist ?? []).includes(id)).map(id => data.statusEffects.get(id)?.name ?? id);
    if (cured.length) changes.push(`${cured.join('・')}が治った`);
    if (changes.length) parts.push(`${member.name} ${changes.join('・')}`);
  });
  return parts.join('、');
}

function applyRecovery(game, sim) {
  sim.party.forEach((member, index) => {
    const target = game.party[index];
    target.hp = member.hp;
    target.mp = member.mp;
    target.persist = [...(member.persist ?? [])];
    if (member.persistState && Object.keys(member.persistState).length) target.persistState = structuredClone(member.persistState);
    else delete target.persistState;
  });
  game.items = sim.items;
}

/**
 * おまかせ回復を行う（game を直接変える）。
 * @returns { steps: [{ phase, type, text }], used: { skills: Map, items: Map }, before, after, capped }
 */
export function autoRecover(data, game, { maxSteps = AUTO_RECOVERY_MAX_STEPS, useItems = true } = {}) {
  const start = recoveryNeed(data, game);
  const skills = recoverySkills(data, game);
  const memo = new Map();
  const caps = partyCaps(data, game);
  const steps = [];
  const usedSkills = new Map();
  const usedItems = new Map();
  let count = 0;
  let capped = false;
  // 道具でMPを戻すと、また魔法で回復できることがある。何もできなくなるまで段階を回し直す。
  for (let progressed = true; progressed && !capped;) {
    progressed = false;
  for (const phase of PHASES) {
    for (;;) {
      if (count >= maxSteps) { capped = true; break; }
      const before = recoveryNeed(data, game, caps);
      if (before[PHASE_KEY[phase]] <= 0) break;
      // 魔法を先に使い、使える魔法がなければ道具で補う。
      let choice = null;
      const magic = magicCandidates(data, game, phase, skills, memo, caps)
        .sort((a, b) => b.gain / b.cost - a.gain / a.cost || b.gain - a.gain || a.cost - b.cost);
      for (const candidate of magic) if ((choice = confirm(data, game, phase, before, candidate, caps))) break;
      if (useItems && !choice) {
        const items = itemCandidates(data, game, phase, before, caps);
        choice = phase === 'revive' ? bestRevive(data, game, items, skills, caps) : best(items);
      }
      if (!choice) break;
      const snapshot = { party: structuredClone(game.party) };
      applyRecovery(game, choice.sim);
      const changes = describeChanges(data, snapshot, game);
      if (choice.type === 'skill') {
        const caster = game.party[choice.caster];
        const mp = snapshot.party[choice.caster].mp - caster.mp;
        steps.push({ phase, type: 'skill', text: `${caster.name}の${choice.skill.name}（MP${mp}）：${changes}` });
        const key = `${choice.skill.name}（${caster.name}）`;
        usedSkills.set(key, (usedSkills.get(key) ?? 0) + 1);
      } else {
        steps.push({ phase, type: 'item', text: `${choice.item.name}：${changes}` });
        usedItems.set(choice.item.name, (usedItems.get(choice.item.name) ?? 0) + 1);
      }
      count += 1;
      progressed = true;
    }
    if (capped) break;
  }
  }
  return { steps, useItems, used: { skills: usedSkills, items: usedItems }, before: start, after: recoveryNeed(data, game, caps), capped };
}

/** 画面に出す短い要約 */
export function recoverySummary(report) {
  const list = map => [...map].map(([name, n]) => n > 1 ? `${name}×${n}` : name).join('、');
  const lines = [];
  if (report.used.skills.size) lines.push(`魔法：${list(report.used.skills)}`);
  if (report.used.items.size) lines.push(`道具：${list(report.used.items)}`);
  const left = report.after;
  const rest = [left.ko ? `戦闘不能 ${left.ko}人` : '', left.statuses ? `状態異常 ${left.statuses}件` : '',
    left.hp ? `HP不足 ${left.hp}` : '', left.mp ? `MP不足 ${left.mp}` : ''].filter(Boolean);
  if (!report.steps.length) {
    const before = report.before;
    lines.unshift(before.ko || before.statuses || before.hp || before.mp
      ? (report.useItems === false ? '使える回復魔法がありません。道具は使いません。' : '使える回復魔法・道具がありません。') : '回復が必要な仲間はいません。');
  }
  if (report.steps.length && rest.length && report.useItems === false) lines.push(`残り：${rest.join('・')}（道具は使っていません）`);
  else if (report.steps.length && rest.length) lines.push(`残り：${rest.join('・')}（使える手段がないか、道具の効き目の多くが無駄になるため使っていません）`);
  else if (report.steps.length) lines.push('全員を回復しました。');
  return lines;
}
