// Verification-only compiler for one authored, unmapped direct healing skill.
import assert from 'node:assert/strict';
import { createStage7, stage7Resolve, STAGE7_GENERATION } from './runtime.mjs';

export const HEAL_DESIGN_ID = 'V2-white_mage-A09';
export const HEAL_LAB_ID = 'stage7_lab_white_mage_heal09';

export function createHealingLab(base, game, {master, verification = false, run = null} = {}) {
  const session = createStage7(base, game, {sources: master, verification, run});
  if (session.generation !== STAGE7_GENERATION) return session;
  assert.equal(master?.publicEnabled, false, 'Explicit public-OFF combined master required');
  const row = master.skills.find(s => s.designId === HEAL_DESIGN_ID);
  assert(row, 'Missing authored heal candidate');
  const {jobId, name, baseMp, capacity, levels, effectCandidate: e} = row;
  assert.equal(jobId, 'white_mage');
  assert.equal(row.kind, 'active');
  assert.equal(row.legacyEvidence.runtimeId, null);
  assert.deepEqual([e.category, e.target, e.reference, e.attribute, e.unit, e.equipment,
    e.trigger, e.tradeoff, e.inheritance], ['即時回復', '味方単体', 'MND回復基礎H', '—', 'H',
    'なし（個別条件は要照合）', 'なし（有効な対象が必要）', 'なし（MP/EX別欄）', '汎用']);
  assert.deepEqual(row.ap.prerequisites, []);
  assert([baseMp, capacity, row.ap.learn].every(n => Number.isSafeInteger(n) && n > 0));
  assert.equal(levels.length, row.levelMax);
  assert.equal(levels[0].ap, row.ap.learn);
  levels.forEach((l, i) => {
    assert.equal(l.level, i + 1);
    assert.equal(l.effectText, '追加効果なし');
    assert(Number.isSafeInteger(l.ap) && l.ap > 0 && Number.isFinite(l.multiplier) && l.multiplier > 0);
  });
  assert(!session.data.skills.has(HEAL_LAB_ID));
  session.data.skills.set(HEAL_LAB_ID, {id: HEAL_LAB_ID, job: jobId, kind: 'heal', path: 'lab', stage: 1, name,
    cost: capacity, apToLearn: row.ap.learn, mp: baseMp, effect: {
      master: true, base: 'mnd', tags: ['magic'], tgt: 'single', m: levels[0].multiplier,
      prerequisites: [], levels: levels.slice(1).map(l => ({ap: l.ap, effect: {m: l.multiplier}})),
    }});
  session.skills.set(HEAL_LAB_ID, {id: HEAL_LAB_ID, designId: HEAL_DESIGN_ID,
    supportedMax: row.levelMax, proposedMax: row.levelMax, ultimateEligible: row.ap.countsForUltimate});
  session.unresolved = session.unresolved.filter(x => x.designId !== HEAL_DESIGN_ID);
  return session;
}

export function resolveHealingLab(session, battle, action, question, correct) {
  if (action.type === 'skill' && action.skillId === HEAL_LAB_ID) {
    assert(session.generation === STAGE7_GENERATION && battle.stage7Generation === STAGE7_GENERATION
      && session.skills.has(HEAL_LAB_ID), 'Healing lab disabled');
    const target = session.game.party[action.target];
    // The existing heal handler falls back to self for invalid/dead ally IDs.
    // Explicitly prevent that for this single-target candidate.
    assert(Number.isInteger(action.target) && target?.hp > 0 && !battle.allies[action.target]?.statuses?.petrify,
      'Choose a living, non-petrified ally');
  }
  return stage7Resolve(session, battle, action, question, correct);
}
