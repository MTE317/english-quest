import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { changeJob, jobWeightPlan } from '../../js/growth.js';
import { makeEnemy, nextTurn } from '../../js/battle.js';
import { createStage7, equipStage7, purchaseStage7, stage7Options, stage7Resolve,
  startStage7Battle, ultimateGate } from './runtime.mjs';

const data = await loadLiveData({legacySkillFixtures:true});
const source = createNewGame(data, defaultPartySpecs(data));
const path = process.env.EQ_STAGE7_MASTER;
const sources = path && JSON.parse(readFileSync(path, 'utf8'));

test('damage/protection/healing portfolio debits 430 AP and 1000 G through live purchase and visits', () => {
  const trial = createStage7(data, source, { verification: true, sources });
  const { game, data: d } = trial, index = game.party.findIndex(m => m.job === 'warrior');
  const m = game.party[index];
  // An affordability control, not a route result. Neither AP nor EX is earned in this fixture.
  m.ap = 430;
  game.gold = 1000;
  const spend = ({ job, learn, improve, invested }) => {
    if (m.job !== job) {
      const plan = jobWeightPlan(d, m, job);
      changeJob(d, game, index, job, { removeUids: plan?.removed.map(item => item.uid) ?? [] });
    }
    for (const id of learn) purchaseStage7(trial, m, job + '_' + id);
    for (const pair of improve) for (let i = 0; i < pair[1]; i++)
      purchaseStage7(trial, m, job + '_' + pair[0], { upgrade: true });
    assert.equal(ultimateGate(trial, m, job).invested, invested);
    purchaseStage7(trial, m, job + '_U01');
    equipStage7(trial, m, job + '_U01');
  };
  spend({ job: 'warrior', learn: ['A01', 'A02', 'P01'], improve: [['A01', 3]], invested: 85 });
  spend({ job: 'knight', learn: ['A01', 'A02', 'A03', 'P01'], improve: [['A02', 2]], invested: 80 });
  spend({ job: 'white_mage', learn: ['A01', 'A02', 'P02'], improve: [['A01', 3]], invested: 85 });
  changeJob(d, game, index, 'warrior');
  assert.equal(m.ap, 0);
  assert.equal(game.gold, 0);
  assert.deepEqual(m.stage7.ultimates, ['warrior_U01', 'knight_U01', 'white_mage_U01']);
  assert.equal(source.party[index].ap, 20);
  assert.deepEqual(m.visitedJobs, ['warrior','knight','white_mage']);
  // Give each option an independent starting snapshot, then verify the selected
  // slot spends that same character gauge. HP deficit permits a genuine heal.
  for (const id of m.stage7.ultimates) {
    const session = createStage7(data, game, { verification: true, sources });
    const member = session.game.party[index];
    member.ultimateGauge = 100;
    for (const ally of session.game.party) ally.hp = Math.max(1, Math.floor(ally.hp / 2));
    const combat = startStage7Battle(session, {
      enemies: [makeEnemy(session.data, 'm01_001', { lv: 8 })], seed: 1,
    });
    for (let i = 0; i < 20; i++) {
      const turn = nextTurn(session.data, session.game, combat);
      if (turn?.side === 'ally' && turn.i === index) break;
      if (turn?.side === 'ally') stage7Resolve(session, combat, { type: 'redesignGuard' }, null, true);
    }
    assert.deepEqual(combat.turn?.i, index);
    const opt = stage7Options(session, combat, index).ultimates.find(o => o.skill.id === id);
    assert.equal(opt?.reason, '', id);
    assert.equal(stage7Resolve(session, combat, { type: 'skill', skillId: id, target: 0 }, null, true)?.blocked, undefined);
    assert.equal(member.ultimateGauge, 0, id);
    assert(stage7Options(session, combat, index).ultimates.every(o => o.reason), id);
  }
});
