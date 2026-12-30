import { MAGIC_STONE_MASTER } from './magic-stone-master-data.js';

// All runtime item IDs and display values are projections of this one master.
const fail = message => { throw new Error(message); };
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
const token = /^[a-z][a-z0-9_]*$/;
const GROUPS = ['blade','assault','reach','ranged','focus'];
const RANKS = ['low','mid','high'];
const EXCLUSIVE_COUNTS = { element:8, race:18, proc:19, pursuit:4 };
const expectedWeapons = [
  'sword','greatsword','katana','dagger','axe','hammer','fist','spear','scythe','whip',
  'bow','gun','staff','tome','instrument','fan',
];
export function buildMagicStoneCatalog(source) {
  const master = structuredClone(source);
  if (master?.version !== 2 || !Array.isArray(master.effects) || master.effects.length !== 66 ||
      !Array.isArray(master.ranks) || master.ranks.length !== 3 ||
      !master.group_map || Object.keys(master.group_map).length !== 5)
    fail('魔石マスターの形式が不正です。');
  const weaponGroups = new Map(), effects = new Map(), ranks = new Map(), items = new Map(), exclusives = {};
  for (const group of GROUPS) {
    const spec = master.group_map[group];
    if (!spec || typeof spec.name !== 'string' || !Array.isArray(spec.weapons) || !spec.weapons.length)
      fail('武器グループが不正です。');
    for (const kind of spec.weapons) {
      if (!expectedWeapons.includes(kind) || weaponGroups.has(kind)) fail('武器グループが重複または不明です。');
      weaponGroups.set(kind, group);
    }
  }
  if (weaponGroups.size !== 16) fail('16武器の分類が揃っていません。');
  for (let i=0; i<RANKS.length; i++) {
    const rank = master.ranks[i];
    if (rank?.id !== RANKS[i] || rank.cost !== i+1 || rank.min_star !== 1+4*i || typeof rank.name !== 'string')
      fail('魔石ランクが不正です。');
    ranks.set(rank.id, rank);
  }
  if (JSON.stringify(master.capacity) !== JSON.stringify([{min_level:1,capacity:1},{min_level:20,capacity:2},{min_level:40,capacity:3},{min_level:80,capacity:4},{min_level:120,capacity:5}]))
    fail('魔石容量が不正です。');
  for (const effect of master.effects) {
    if (!effect || typeof effect.id !== 'string' || !token.test(effect.id) || effects.has(effect.id) ||
        typeof effect.name !== 'string' || typeof effect.group_specific !== 'boolean' ||
        !Number.isInteger(effect.unlock_star) || effect.unlock_star < 1 || effect.unlock_star > 12 ||
        !Array.isArray(effect.values) || effect.values.length !== 3 ||
        effect.values.some(v=>!Number.isFinite(v)||v<0) ||
        (effect.exclusive != null && !Object.hasOwn(EXCLUSIVE_COUNTS,effect.exclusive)) ||
        (effect.exclusive === 'race' && typeof effect.target !== 'string'))
      fail('魔石効果マスターが不正です。');
    if (effect.exclusive) exclusives[effect.exclusive]=(exclusives[effect.exclusive]??0)+1;
    effects.set(effect.id,effect);
    for (const group of effect.group_specific ? GROUPS : ['all']) {
      for (const [rankId,rank] of ranks) {
        const itemId = `gem_${group}_${effect.id}_${rankId}`;
        if (items.has(itemId)) fail('魔石の品IDが重複しています。');
        const index=RANKS.indexOf(rankId);
        const name=group==='all' ? `${rank.name}・${effect.name}の魔石` : `${rank.name}・${master.group_map[group].name}・${effect.name}の魔石`;
        items.set(itemId,deepFreeze({itemId,name,group,effectId:effect.id,rank:rankId,cost:rank.cost,
          unlockStar:Math.max(rank.min_star,effect.unlock_star),value:effect.values[index],unit:effect.unit,
          exclusive:effect.exclusive??null,target:effect.target??null,
          ...(effect.fixed_physical ? {fixedPhysical:effect.fixed_physical[index]} : {}),
          ...(effect.fixed_magic_bonus ? {fixedMagicBonus:effect.fixed_magic_bonus[index]} : {})}));
      }
    }
  }
  if (items.size!==738 || [...effects.values()].filter(e=>e.group_specific).length!==45 ||
      Object.entries(EXCLUSIVE_COUNTS).some(([g,n])=>exclusives[g]!==n))
    fail('魔石の品数または排他グループが不正です。');
  deepFreeze(master);
  return Object.freeze({
    master, weaponGroup:kind=>weaponGroups.get(kind)??null,
    item:id=>items.get(id)??null, effect:id=>effects.get(id)??null,
    listItems:()=>[...items.values()],
    // Historical unlockStar is acquisition metadata only. Craft/fit permissions
    // do not depend on story progression or known species.
    unlockedItems:()=>[...items.values()],
    listEffects:()=>[...effects.values()],
  });
}

export const magicStoneCatalog = buildMagicStoneCatalog(MAGIC_STONE_MASTER);
export const MAGIC_STONE_SLOTS = 5;
function checkLevel(level) {
  if (!Number.isInteger(level)||level<1||level>120) throw new Error('装着する本人のLvが不正です。');
}
export function magicStoneCapacity(level) {
  checkLevel(level);
  return magicStoneCatalog.master.capacity.filter(row=>level>=row.min_level).at(-1).capacity;
}
export function nextMagicStoneCapacityLevel(level) {
  checkLevel(level);
  return magicStoneCatalog.master.capacity.find(row=>row.min_level>level)?.min_level??null;
}

/** Public lazy entry point for the future combat dispatcher. Do not add the
 * 850-row table to the town/boot path before a consumer asks for it. */
export const loadMagicStoneSkillGuards = () => import('./magic-stone-skill-guards.js');
