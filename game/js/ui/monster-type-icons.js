import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { currentEncounterRole } from '../enemy-placement-role.js';

// Row order in monster-types.png differs from the monster type master.
const typeSprites = [
  'amorphous', 'beast', 'humanoid', 'bird', 'insect', 'spirit',
  'plant', 'undead', 'ghost', 'golem', 'giant', 'aquatic',
  'demon', 'machine', 'fairy', 'dragon', 'aberration', 'divine_beast',
];

function typeIcons(data, types) {
  if (!types.length) return null;
  return el('span', { class:'catalog-types', 'aria-hidden':'true' }, types.map(id => {
    const index = typeSprites.indexOf(id);
    if (index < 0) return null;
    return el('span', { class:'catalog-type', 'data-monster-type':id,
      title:data.monsterTypes.get(id)?.name ?? id,
      style:`background-position:${(index % 6) * 20}% ${Math.floor(index / 6) * 50}%` });
  }));
}

// 種族とは別の現行配置区分。希少種だけは通常の報酬区分と区別する。
const roleLabels = Object.freeze({
  normal:'通常敵', strong:'強敵', midboss:'中ボス',
  boss:'ボス', rare:'希少種', bounty:'賞金首',
});

export function monsterCategory(data, monster) {
  if (monster.isRare || monster.rare) return 'rare';
  return currentEncounterRole(data, {
    ...monster, monsterId:monster.monsterId ?? monster.id, boss:monster.boss ?? monster.isBoss,
  });
}

export function monsterCategoryIcon(data, monster, known) {
  if (!known.role) return null;
  const role = monsterCategory(data, monster);
  const label = roleLabels[role];
  return el('img', {class:'catalog-role-icon', 'data-monster-role':role,
    src:new URL('../../art/items/enemy-roles/'+role+'.png', import.meta.url).href,
    alt:label, title:label, width:24, height:24, decoding:'async'});
}

export function monsterCategoryLabel(data, monster, known) {
  return known.role ? roleLabels[monsterCategory(data, monster)] : '';
}

export function monsterNameParts(data, monster, known) {
  return [monsterCategoryIcon(data, monster, known), el('span', {}, monster.name),
    known.types && typeIcons(data, monster.types ?? [])];
}
