import { el } from '../dom.js?v=step9-debug-cleanup-1';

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

export function monsterNameParts(data, monster, known) {
  return [el('span', {}, monster.name), known.types && typeIcons(data, monster.types ?? [])];
}
