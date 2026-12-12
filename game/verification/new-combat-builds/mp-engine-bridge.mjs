import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expeditionMpLedger } from './mp-policy-lab.mjs';

// Verification-only engine copy in memory. Exact match requirements detect engine drift.
const url = new URL('../../js/battle.js', import.meta.url);
const key = 'eq-verify/stage7-mp-engine';
let engine;
export function loadMpBudgetEngine() {
  return engine ??= (async () => {
    let source = await readFile(url, 'utf8');
    const inject = (before, after) => {
      assert.equal(source.split(before).length, 2, 'review MP engine source anchor');
      source = source.replace(before, after);
    };
    inject("  if (skill.id === 'shrine_maiden_A02' &&",
      `  if (skill.id === 'shrine_maiden_A09' && b[Symbol.for('${key}')]?.exhausted())
    return '検証用の遠征MP生成枠を消費済み';
  if (skill.id === 'shrine_maiden_A02' &&`);
    inject('    targetMember.mp+=shrineOfferingRecovery(data,targetMember,r);',
      `    const generatedMp=shrineOfferingRecovery(data,targetMember,r);
    targetMember.mp+=b[Symbol.for('${key}')]?.apply('generation', actor, t, generatedMp).delivered ?? generatedMp;`);
    inject('      const v = e.transfer ? Math.min(m.mp, requested) : requested;',
      `      const v = e.transfer
        ? b[Symbol.for('${key}')]?.apply('transfer', i, t, requested, m.mp).debit ?? Math.min(m.mp, requested)
        : requested;`);
    inject('        m.mp += recovery;',
      `        m.mp += b[Symbol.for('${key}')]?.apply('normal-exempt', i, i, recovery).delivered ?? recovery;`);
    // Relative imports are resolved exactly as in game/js/battle.js, preserving URL query versions.
    source=source.replace(/(\bfrom\s+)(['"])(\.\/[^'"]+)\2/g,
      (_, before, quote, path) => before+quote+new URL(path,url).href+quote);
    return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  })();
}

export function createEngineMpBudget(maxima, { ratio }) {
  const ledger = expeditionMpLedger(maxima,{ratio});
  const armed = new WeakSet();
  const events = [];
  let sequence = 0;
  return {
    get initial() { return ledger.initial; },
    get remaining() { return ledger.remaining; },
    get events() { return events.map(event => ({...event})); },
    attach(battle) {
      const hook = Symbol.for(key);
      assert(!armed.has(battle) && !battle[hook], 'already instrumented battle');
      armed.add(battle);
      const battleNumber = ++sequence;
      let eventNumber=0;
      Object.defineProperty(battle,hook,{value:{
        exhausted: () => ledger.remaining===0,
        apply(kind, actor, target, request, donorMp=0) {
          // Every engine anchor already computes request <= recipient deficit.
          const eventId=`${battleNumber}:${++eventNumber}`;
          const result=ledger.apply({eventId,kind,request,room:request,donorMp});
          events.push({eventId,kind,actor,target,request,...result});
          return result;
        }
      }});
    }
  };
}
