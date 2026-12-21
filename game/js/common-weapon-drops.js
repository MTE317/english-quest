// 第3世代は共通枠の武器種だけを変更。出発済みの遠征は保存した世代を使う。
export const WEAPON_LINEUP = 3;
export function commonWeaponAvailable(star, kind, generation) {
  if (generation !== WEAPON_LINEUP) return true;
  if (star === 1) return !['gun', 'whip', 'scythe'].includes(kind);
  return star !== 2 || kind !== 'whip';
}
