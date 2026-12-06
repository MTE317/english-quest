import { el } from '../dom.js?v=skill-growth-2';

// 専用画像がある敵だけ登録する。対象外・素材のない敵は今までの絵文字表示を保つ。
const sprites = new Map([
  ['slime', new URL('../../assets/enemies/slime.png?v=style-b-1', import.meta.url).href],
  ['nut_squirrel', new URL('../../assets/enemies/nut_squirrel.png?v=style-b-1', import.meta.url).href],
  ['pollen_bug', new URL('../../assets/enemies/pollen_bug.png?v=style-b-1', import.meta.url).href],
  ['snow_hare', new URL('../../assets/enemies/snow_hare.png?v=style-b-1', import.meta.url).href],
  ['cave_rat', new URL('../../assets/enemies/cave_rat.png?v=style-b-1', import.meta.url).href],
  ['cave_bat', new URL('../../assets/enemies/cave_bat.png?v=style-b-1', import.meta.url).href],
  ['m01_001', new URL('../../assets/enemies/m01_001.png?v=style-b-1', import.meta.url).href],
  ['poison_cap', new URL('../../assets/enemies/poison_cap.png?v=style-b-1', import.meta.url).href],
  ['prank_pixie', new URL('../../assets/enemies/prank_pixie.png?v=style-b-1', import.meta.url).href],
  ['mushroom_soldier', new URL('../../assets/enemies/mushroom_soldier.png?v=style-b-1', import.meta.url).href],
  ['glowmoss_sprite', new URL('../../assets/enemies/glowmoss_sprite.png?v=style-b-1', import.meta.url).href],
  ['wolf_pup', new URL('../../assets/enemies/wolf_pup.png', import.meta.url).href],
  ['goblin', new URL('../../assets/enemies/goblin.png', import.meta.url).href],
  ['m01_002', new URL('../../assets/enemies/m01_002.png', import.meta.url).href],
  ['skeleton', new URL('../../assets/enemies/skeleton.png', import.meta.url).href],
  ['fort_bandit', new URL('../../assets/enemies/fort_bandit.png', import.meta.url).href],
  ['poison_spider', new URL('../../assets/enemies/poison_spider.png', import.meta.url).href],
  ['wandering_armor', new URL('../../assets/enemies/wandering_armor.png', import.meta.url).href],
  ['fire_lizard', new URL('../../assets/enemies/fire_lizard.png', import.meta.url).href],
  ['dark_crow', new URL('../../assets/enemies/dark_crow.png', import.meta.url).href],
  ['ice_ghost', new URL('../../assets/enemies/ice_ghost.png', import.meta.url).href],
  ['bog_zombie', new URL('../../assets/enemies/bog_zombie.png', import.meta.url).href],
  ['m01_006', new URL('../../assets/enemies/m01_006.png', import.meta.url).href],
  ['marsh_frog', new URL('../../assets/enemies/marsh_frog.png', import.meta.url).href],
  ['mud_slime', new URL('../../assets/enemies/mud_slime.png', import.meta.url).href],
  ['wisp_dragonfly', new URL('../../assets/enemies/wisp_dragonfly.png', import.meta.url).href],
  ['stone_statue', new URL('../../assets/enemies/stone_statue.png', import.meta.url).href],
  ['paper_golem', new URL('../../assets/enemies/paper_golem.png', import.meta.url).href],
  ['rock_troll', new URL('../../assets/enemies/rock_troll.png', import.meta.url).href],
  ['stone_giant', new URL('../../assets/enemies/stone_giant.png', import.meta.url).href],
  ['map1_castle_knight', new URL('../../assets/enemies/map1_castle_knight.png', import.meta.url).href],
  ['map1_castle_lord', new URL('../../assets/enemies/map1_castle_lord.png?v=map1-boss-art-1', import.meta.url).href],
  ['map1_castle_weaver', new URL('../../assets/enemies/map1_castle_weaver.png', import.meta.url).href],
  ['map1_castle_wraith', new URL('../../assets/enemies/map1_castle_wraith.png', import.meta.url).href],
  ['map1_valley_burrower', new URL('../../assets/enemies/map1_valley_burrower.png', import.meta.url).href],
  ['map1_valley_frog', new URL('../../assets/enemies/map1_valley_frog.png', import.meta.url).href],
  ['map1_valley_greymane', new URL('../../assets/enemies/map1_valley_greymane.png', import.meta.url).href],
  ['map1_valley_hawk', new URL('../../assets/enemies/map1_valley_hawk.png', import.meta.url).href],
  ['map1_valley_hornbeetle', new URL('../../assets/enemies/map1_valley_hornbeetle.png', import.meta.url).href],
  ['map1_valley_ironboar', new URL('../../assets/enemies/map1_valley_ironboar.png', import.meta.url).href],
  ['map1_valley_mossstag', new URL('../../assets/enemies/map1_valley_mossstag.png', import.meta.url).href],
  ['map1_valley_needlewing', new URL('../../assets/enemies/map1_valley_needlewing.png', import.meta.url).href],
  ['map1_valley_ridgecat', new URL('../../assets/enemies/map1_valley_ridgecat.png', import.meta.url).href],
  ['map1_valley_rockscorpion', new URL('../../assets/enemies/map1_valley_rockscorpion.png', import.meta.url).href],
  ['map1_valley_weaver', new URL('../../assets/enemies/map1_valley_weaver.png', import.meta.url).href],
  ['map1_valley_wisp', new URL('../../assets/enemies/map1_valley_wisp.png', import.meta.url).href],
  ['map1_well_keeper', new URL('../../assets/enemies/map1_well_keeper.png?v=map1-boss-art-1', import.meta.url).href],
  ['cursed_idol', new URL('../../assets/enemies/cursed_idol.png', import.meta.url).href],
  ['iron_worm', new URL('../../assets/enemies/iron_worm.png', import.meta.url).href],
  ['m04_007', new URL('../../assets/enemies/m04_007.png', import.meta.url).href],
  ['map1_aper', new URL('../../assets/enemies/map1_aper.png', import.meta.url).href],
  ['map1_bounty_almiraj', new URL('../../assets/enemies/map1_bounty_almiraj.png', import.meta.url).href],
  ['map1_bounty_grimgar', new URL('../../assets/enemies/map1_bounty_grimgar.png', import.meta.url).href],
  ['map1_bounty_oberon', new URL('../../assets/enemies/map1_bounty_oberon.png', import.meta.url).href],
  ['map1_carabus', new URL('../../assets/enemies/map1_carabus.png', import.meta.url).href],
  ['map1_castle_mordred', new URL('../../assets/enemies/map1_castle_mordred.png', import.meta.url).href],
  ['map1_florula', new URL('../../assets/enemies/map1_florula.png', import.meta.url).href],
  ['map1_kobold', new URL('../../assets/enemies/map1_kobold.png', import.meta.url).href],
  ['map1_lepus', new URL('../../assets/enemies/map1_lepus.png', import.meta.url).href],
  ['map1_malgin', new URL('../../assets/enemies/map1_malgin.png', import.meta.url).href],
  ['map1_nycter', new URL('../../assets/enemies/map1_nycter.png', import.meta.url).href],
  ['map1_phalena', new URL('../../assets/enemies/map1_phalena.png', import.meta.url).href],
  ['map1_rascal', new URL('../../assets/enemies/map1_rascal.png', import.meta.url).href],
  ['map1_vesti', new URL('../../assets/enemies/map1_vesti.png', import.meta.url).href],
  ['map2_bounty_morvan', new URL('../../assets/enemies/map2_bounty_morvan.png', import.meta.url).href],
  ['map2_bounty_gald', new URL('../../assets/enemies/map2_bounty_gald.png', import.meta.url).href],
  ['map2_bounty_aerok', new URL('../../assets/enemies/map2_bounty_aerok.png', import.meta.url).href],
  ['map2_bounty_naglas', new URL('../../assets/enemies/map2_bounty_naglas.png', import.meta.url).href],
  ['map2_catacombs_nox', new URL('../../assets/enemies/map2_catacombs_nox.png', import.meta.url).href],
  ['map2_catacombs_verm', new URL('../../assets/enemies/map2_catacombs_verm.png', import.meta.url).href],
  ['map2_gate_bulk', new URL('../../assets/enemies/map2_gate_bulk.png', import.meta.url).href],
  ['map2_gate_sylvan', new URL('../../assets/enemies/map2_gate_sylvan.png', import.meta.url).href],
  ['map2_pass_grondel', new URL('../../assets/enemies/map2_pass_grondel.png', import.meta.url).href],
  ['map2_trail_valstorm', new URL('../../assets/enemies/map2_trail_valstorm.png', import.meta.url).href],
  ['canyon_wolf', new URL('../../assets/enemies/canyon_wolf.png', import.meta.url).href],
  ['exp_moonlit_lake_2', new URL('../../assets/enemies/exp_moonlit_lake_2.png', import.meta.url).href],
  ['harpy', new URL('../../assets/enemies/harpy.png', import.meta.url).href],
  ['kamaitachi', new URL('../../assets/enemies/kamaitachi.png', import.meta.url).href],
  ['living_tome', new URL('../../assets/enemies/living_tome.png', import.meta.url).href],
  ['m02_001', new URL('../../assets/enemies/m02_001.png', import.meta.url).href],
  ['m03_001', new URL('../../assets/enemies/m03_001.png', import.meta.url).href],
  ['m03_002', new URL('../../assets/enemies/m03_002.png', import.meta.url).href],
  ['map2_reservoir_aquaguard', new URL('../../assets/enemies/map2_reservoir_aquaguard.png', import.meta.url).href],
  ['map2_reservoir_mirage_wraith', new URL('../../assets/enemies/map2_reservoir_mirage_wraith.png', import.meta.url).href],
  ['map2_reservoir_varnaga', new URL('../../assets/enemies/map2_reservoir_varnaga.png', import.meta.url).href],
  ['owl_sage', new URL('../../assets/enemies/owl_sage.png', import.meta.url).href],
  ['rogue_mage', new URL('../../assets/enemies/rogue_mage.png', import.meta.url).href],
  ['thunderbird', new URL('../../assets/enemies/thunderbird.png', import.meta.url).href],
  ['wind_spirit', new URL('../../assets/enemies/wind_spirit.png', import.meta.url).href],
]);
const byDungeon = new Map([
  ['region1_a', new Set(['slime', 'nut_squirrel', 'pollen_bug', 'snow_hare'])],
  ['region1_b', new Set(['slime', 'cave_rat', 'cave_bat', 'm01_001'])],
  ['region1_c', new Set(['slime', 'nut_squirrel', 'poison_cap', 'prank_pixie', 'mushroom_soldier', 'glowmoss_sprite'])],
  ['region1_d', new Set(['wolf_pup', 'goblin', 'm01_002', 'cave_rat'])],
  ['region1_e', new Set(['skeleton', 'fort_bandit', 'poison_spider', 'wandering_armor', 'fire_lizard', 'dark_crow', 'ice_ghost', 'bog_zombie'])],
  ['region1_f', new Set(['slime', 'nut_squirrel', 'prank_pixie', 'pollen_bug', 'snow_hare', 'mushroom_soldier', 'm01_006', 'marsh_frog', 'mud_slime', 'wisp_dragonfly'])],
  ['region1_g', new Set(['skeleton', 'fort_bandit', 'stone_statue', 'paper_golem', 'rock_troll', 'stone_giant'])],
]);

export function enemySpriteUrl(dungeonId, monsterId) {
  if (/^map[1-5]_/.test(dungeonId ?? '')) return sprites.get(monsterId);
  return byDungeon.get(dungeonId)?.has(monsterId) ? sprites.get(monsterId) : undefined;
}

const nativeSize = { map1_well_keeper: 64, map1_castle_mordred: 64, map1_castle_lord: 72,
  map2_catacombs_nox: 72, map2_catacombs_verm: 64, map2_gate_bulk: 64, map2_gate_sylvan: 72, map2_pass_grondel: 72, map2_trail_valstorm: 72 };

export function battleEnemyArt(dungeonId, enemy) {
  const icon = enemy.icon ?? '';
  const wrapper = el('span', { class: 'battle-enemy-icon', 'aria-hidden': 'true' });
  const src = enemySpriteUrl(dungeonId, enemy.monsterId);
  const size = nativeSize[enemy.monsterId] ?? 48;
  if (!src) wrapper.textContent = icon;
  else wrapper.append(el('img', {
    class: 'battle-enemy-sprite', alt: '', width: size, height: size, decoding: 'async',
    onerror: () => { wrapper.textContent = icon; }, src,
  }));
  return wrapper;
}
