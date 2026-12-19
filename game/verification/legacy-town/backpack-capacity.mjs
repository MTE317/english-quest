// 旧容量モデルの比較専用。現行の遠征には枠・容量制限がない。
export function backpackUsed(pack) {
  const mats = Object.values(pack.materials).reduce((a, n) => a + Math.ceil(n / 99), 0);
  return pack.gear.length + mats;
}
