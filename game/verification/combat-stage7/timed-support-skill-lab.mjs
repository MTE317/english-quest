// STEP 2: isolated compiler for two authored target-action skills.
import assert from 'node:assert/strict';
import {createHealingLab, resolveHealingLab} from './direct-healing-skill-lab.mjs';
import {STAGE7_GENERATION} from './runtime.mjs';

export const FOCUS_ID = 'stage7_lab_black_mage_focus10';
export const REGEN_ID = 'stage7_lab_druid_regen06';

const profiles = [
  {id: FOCUS_ID, designId: 'V2-black_mage-A10', job: 'black_mage', name: '魔力解放',
    contract: ['強化・治療・支援', '自身', '技能効果・対象値', '—'], kind: 'self_buff', tgt: 'self',
    rankEffect(l) {
      const percent = /^MAG\+(\d+)%（3対象行動）$/.exec(l.effectText)?.[1];
      assert(l.multiplier == null && Number(percent) > 0 && Number(percent) <= 100, 'Unexpected MAG effect');
      return {buff: {mag: Number(percent) / 100}};
    }},
  {id: REGEN_ID, designId: 'V2-druid-A06', job: 'druid', name: '若葉の恵み',
    contract: ['継続回復', '味方単体', 'MND回復基礎H', 'H/回'], kind: 'ally_buff', tgt: 'single',
    rankEffect(l) {
      assert(l.effectText === '（3対象行動）' && Number.isFinite(l.multiplier) && l.multiplier > 0,
        'Unexpected MND regeneration effect');
      return {rules: {regen: {m: l.multiplier, trigger: 'end'}}};
    }},
];

export function createTimedSupportLab(base, game, options = {}) {
  const session = createHealingLab(base, game, options);
  if (session.generation !== STAGE7_GENERATION) return session;
  for (const {id, designId, job, name, contract, kind, tgt, rankEffect} of profiles) {
    const row = options.master.skills.find(s => s.designId === designId);
    assert(row && row.legacyEvidence.runtimeId == null, designId);
    assert.equal(row.jobId, job);
    assert.equal(row.name, name);
    assert.equal(row.kind, 'active');
    const e = row.effectCandidate;
    assert.deepEqual([e.category, e.target, e.reference, e.unit], contract);
    assert.deepEqual([e.attribute, e.equipment, e.duration, e.trigger, e.tradeoff, e.inheritance],
      ['—', 'なし（個別条件は要照合）', '3対象行動', 'なし（有効な対象が必要）', 'なし（MP/EX別欄）', '汎用']);
    assert.deepEqual(row.ap.prerequisites, []);
    assert([row.baseMp, row.capacity, row.ap.learn].every(n => Number.isSafeInteger(n) && n > 0));
    assert.equal(row.levels.length, 5);
    assert.equal(row.levelMax, row.levels.length);
    assert.equal(row.levels[0].ap, row.ap.learn);
    const ranks = row.levels.map((level, i) => {
      assert(level.level === i+1 && Number.isSafeInteger(level.ap) && level.ap > 0, designId);
      return {ap: level.ap, effect: rankEffect(level)};
    });
    assert(!session.data.skills.has(id));
    session.data.skills.set(id, {id, job, kind, name, path: 'lab', stage: 1,
      cost: row.capacity, apToLearn: row.ap.learn, mp: row.baseMp,
      effect: {master: true, tags: ['magic'], tgt, turns: 3, prerequisites: [],
        ...ranks[0].effect, levels: ranks.slice(1)}});
    session.skills.set(id, {id, designId, supportedMax: row.levelMax, proposedMax: row.levelMax,
      ultimateEligible: row.ap.countsForUltimate});
    session.unresolved = session.unresolved.filter(x => x.designId !== designId);
  }
  return session;
}

export function resolveTimedSupportLab(session, battle, action, question, correct) {
  if (action.type === 'skill' && (action.skillId === FOCUS_ID || action.skillId === REGEN_ID)) {
    assert(session.generation === STAGE7_GENERATION && battle.stage7Generation === STAGE7_GENERATION
      && session.skills.has(action.skillId), 'Timed support lab disabled');
    if (action.skillId === REGEN_ID) {
      const target = session.game.party[action.target];
      assert(Number.isInteger(action.target) && target?.hp > 0 && !battle.allies[action.target]?.statuses?.petrify,
        'Choose a living, non-petrified ally');
    }
  }
  return resolveHealingLab(session, battle, action, question, correct);
}
