// 奥義は通常・パッシブ容量と独立。旧セーブの単一IDも読み込める。
export const ultimateSlotLimit = data => data.basicJobRules?.ultimate?.equip_slots ?? 3;
export function equippedUltimateIds(member) {
  const value = member.loadout?.ultimate;
  return Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
}
