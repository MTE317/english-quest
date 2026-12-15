// 闘技場の逃亡は既存の挑戦中止と同様に精算する。
export function enableArenaFlee(run) {
  if (run?.challenge === 'arena' && run.battle && !run.battle.result) {
    run.battle.canFlee = true;
  }
}

export function settleArenaFlee(session, recover) {
  if (session.run?.challenge !== 'arena' || session.run.battle?.result !== 'fled') {
    throw new Error('逃亡が確定していません。');
  }
  session.rollbackRun(recover);
}
