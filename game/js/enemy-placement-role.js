// Published placement categories. The older material ledger contains the
// reviewed role of original-world enemies; new regions supply it directly.
export function currentMonsterRole(data,id) {
  const role=data.monsterMaterialDrops?.drops.get(id)?.role
    ?? data.rewardProfiles?.[id]?.role ?? data.monsters.get(id)?.role;
  if (['regionalBoss','optionalBoss','boss'].includes(role)) return 'boss';
  return ['strong','midboss','bounty'].includes(role) ? role : 'normal';
}
export function currentEncounterRole(data,enemy) {
  const role=currentMonsterRole(data,enemy.monsterId);
  if (enemy.bounty||role==='bounty') return 'bounty';
  if (role==='midboss') return 'midboss';
  if (enemy.boss||role==='boss') return 'boss';
  if (role==='strong'||enemy.eliteId) return 'strong';
  return 'normal';
}
