// 触媒とドロップ優遇で武器系統を共有する。
export const WEAPON_GROUPS = Object.freeze({
  blade: ['刀剣系', ['sword','greatsword','katana','dagger']],
  assault: ['強襲系', ['axe','hammer','fist']],
  reach: ['間合い系', ['spear','scythe','whip']],
  ranged: ['射撃系', ['bow','gun']],
  focus: ['術具系', ['staff','tome','instrument','fan']],
});

export const weaponGroup = type => Object.keys(WEAPON_GROUPS).find(key => WEAPON_GROUPS[key][1].includes(type));
