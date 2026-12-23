// 既存の二体戦は coBoss を使用。主ボスを先頭に、戦闘順で返す。
export function fixedBossIds(battle) {
  if (!battle?.boss) return [];
  if (battle.coBosses != null && (!Array.isArray(battle.coBosses) || !battle.coBosses.length || battle.coBoss != null)) {
    throw new Error('同時出現ボスの指定が不正です：' + battle.id);
  }
  return [battle.boss, ...(battle.coBosses ?? (battle.coBoss != null ? [battle.coBoss] : []))];
}
