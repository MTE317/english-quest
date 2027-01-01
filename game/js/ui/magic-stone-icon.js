import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { spriteIcon } from './item-icons.js?v=unique-crystals-extra-1';

// art/items/magic-stones.png は 64px 四方、11列×6行。マスターの並べ替えで絵を変えない。
export const STONE_ICON_IDS = Object.freeze([
  'elem_fire', 'elem_ice', 'elem_wind', 'elem_earth', 'elem_thunder', 'elem_water', 'elem_light', 'elem_dark', 'phys_slash', 'phys_pierce', 'phys_blunt',
  'race_amorphous', 'race_beast', 'race_humanoid', 'race_bird', 'race_insect', 'race_spirit', 'race_plant', 'race_undead', 'race_golem', 'race_ghost', 'race_giant',
  'race_aquatic', 'race_demon', 'race_machine', 'race_fairy', 'race_dragon', 'race_aberration', 'race_divine_beast', 'proc_poison', 'proc_burn', 'proc_bleed', 'proc_bind',
  'proc_blind', 'proc_toxic', 'proc_weaken', 'proc_fear', 'proc_silence', 'proc_seal', 'proc_sleep', 'proc_freeze', 'proc_paralysis', 'proc_stun', 'proc_confusion',
  'proc_charm', 'proc_taunt', 'proc_curse', 'proc_doom', 'pursuit_dot', 'pursuit_lock', 'pursuit_limit', 'pursuit_weak', 'status_rate', 'dot_power', 'atk_normal',
  'atk_weapon_skill', 'atk_magic', 'atk_weak', 'atk_def_pierce', 'atk_res_pierce', 'atk_crit', 'support_heal', 'support_buff', 'support_shield', 'support_mp', 'atk_hit',
]);
const columns = 11;
const rows = STONE_ICON_IDS.length / columns;

export function magicStoneIcon(definition) {
  const id = definition?.effectId;
  const index = STONE_ICON_IDS.indexOf(id);
  if (index < 0) return spriteIcon('equipment-magic-stone');
  const x = (index % columns) * 100 / (columns - 1);
  const y = Math.floor(index / columns) * 100 / (rows - 1);
  return el('span', {
    class: 'stone-crystal', 'aria-hidden': 'true', 'data-stone-effect': id,
    style: 'background-position:' + x + '% ' + y + '%',
  });
}
