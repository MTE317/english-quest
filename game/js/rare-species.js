import { rarityFirstActive } from './rarity-first.js?v=ultimate-rarity-2';

// 生息情報と図鑑には含めるが、通常編成の抽選プールには加えない。
// IDはセーブ用。行動や報酬は遭遇時の個体に保存する。
export const RARE_RATE = 0.08;
const definitions = [
  {"id":"rare_jewel","name":"宝晶スライム","icon":"💎","type":"amorphous","reward":"crystal","flee":43,"factor":0.25,"act":["heal",12],"eva":0,
    "weak":["blunt"],"strongWeak":["ice"],"resist":["slash","water"],"immune":[],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","freeze":"★","poison":"×"}},
  {"id":"rare_chest","name":"黄金ミミック","icon":"📦","type":"golem","reward":"equipment","flee":44,"factor":0.29,"act":["def",35],"eva":0,
    "weak":["blunt"],"strongWeak":["thunder"],"resist":["slash","pierce"],"immune":[],"statusAffinity":{"petrify":"×","doom":"×","bind":"△","stun":"★","bleed":"×"}},
  {"id":"rare_hare","name":"白銀の兎","icon":"🐇","type":"beast","reward":"ap","flee":45,"factor":0.25,"act":["eva",12],"eva":12,
    "weak":["ice","pierce"],"strongWeak":[],"resist":["wind"],"immune":[],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","sleep":"★","freeze":"×"}},
  {"id":"rare_pearl","name":"灯真珠クラゲ","icon":"🪼","type":"aquatic","reward":"crystal","flee":45,"factor":0.19,"act":["res",35],"eva":5,
    "weak":["pierce"],"strongWeak":["thunder"],"resist":["light"],"immune":["water"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","paralysis":"★","poison":"×"}},
  {"id":"rare_hermit","name":"沈船ヤドカリ","icon":"🦀","type":"aquatic","reward":"equipment","flee":45,"factor":0.24,"act":["swap",0],"eva":0,
    "weak":["thunder","blunt"],"strongWeak":[],"resist":["slash","pierce"],"immune":["water"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","stun":"★","bleed":"×"}},
  {"id":"rare_dolphin","name":"波跳びイルカ","icon":"🐬","type":"aquatic","reward":"ap","flee":46,"factor":0.09,"act":["spd",30],"eva":9,
    "weak":["thunder","pierce"],"strongWeak":[],"resist":["ice"],"immune":["water"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","sleep":"★","confusion":"×"}},
  {"id":"rare_ruby","name":"紅晶トカゲ","icon":"🦎","type":"dragon","reward":"crystal","flee":41,"factor":0.25,"act":["heal",18],"eva":5,
    "weak":["water"],"strongWeak":["ice"],"resist":["slash"],"immune":["fire"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","freeze":"★","burn":"×"}},
  {"id":"rare_eagle","name":"鎧喰いの大鷲","icon":"🦅","type":"bird","reward":"equipment","flee":44,"factor":0.19,"act":["eva",15],"eva":10,
    "weak":["ice","pierce"],"strongWeak":[],"resist":["earth","slash"],"immune":["wind"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","blind":"★","fear":"×"}},
  {"id":"rare_goat","name":"雷角カモシカ","icon":"🐐","type":"beast","reward":"ap","flee":48,"factor":0.19,"act":["spd",45],"eva":6,
    "weak":["ice"],"strongWeak":["earth"],"resist":["wind"],"immune":["thunder"],"statusAffinity":{"petrify":"×","doom":"×","bind":"△","stun":"★","paralysis":"×"}},
  {"id":"rare_core","name":"封印の浮遊核","icon":"🔮","type":"machine","reward":"crystal","flee":44,"factor":0.19,"act":["swap",0],"eva":8,
    "weak":["thunder","blunt"],"strongWeak":[],"resist":["light","dark"],"immune":["earth"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","silence":"★","sleep":"×"}},
  {"id":"rare_scrap","name":"遺物回収ゴーレム","icon":"🤖","type":"golem","reward":"equipment","flee":40,"factor":0.29,"act":["heal",10],"eva":0,
    "weak":["blunt"],"strongWeak":["thunder"],"resist":["slash","pierce"],"immune":["earth"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","stun":"★","poison":"×"}},
  {"id":"rare_bee","name":"時刻みの歯車蜂","icon":"🐝","type":"machine","reward":"ap","flee":46,"factor":0.13,"act":["eva",10],"eva":9,
    "weak":["ice","pierce"],"strongWeak":[],"resist":["slash"],"immune":["wind"],"statusAffinity":{"petrify":"×","doom":"×","bind":"〇","paralysis":"★","sleep":"×"}},
];

// 代表編成12組の通常個体の中央値から調整。追加地点のうち撃破率が極端だった2地点は実戦結果で補正。
const sites = new Map([
  // dungeon, [id, ★, HP, STR, MAG, DEF, RES, SPD, Lv]
  ['map1_well', ["rare_chest",1,235,18,12,19,8,45,1]],
  ['map1_hill', ["rare_hare",1,302,36,44,7,14,71,3]],
  ['map1_field', ["rare_jewel",1,304,9,16,15,9,47,2]],
  ['map2_old_catacombs', ["rare_chest",2,658,452,162,47,17,129,14]],
  ['map2_misty_marsh', ["rare_hare",2,1138,164,123,19,18,258,14]],
  ['map2_blue_crystal_cave', ["rare_jewel",2,700,194,503,41,43,227,16]],
  ['map3_wave_shore', ["rare_dolphin",3,1129,630,398,25,30,263,24]],
  ['map3_surfsong_cave', ["rare_hermit",3,1179,467,509,48,43,193,25]],
  ['map3_pearl_cove', ["rare_pearl",3,1299,630,872,29,58,228,25]],
  ['map3_drowned_quarter', ["rare_hermit",4,1442,389,392,51,42,222,32]],
  ['map3_moontide_altar', ["rare_pearl",4,1263,237,672,24,92,257,32]],
  ['map4_ash_foothills', ["rare_goat",4,1793,1153,501,45,66,424,36]],
  ['map4_cloudcrest_ridge', ["rare_goat",5,1662,1177,689,41,48,448,43]],
  ['map4_meltcrystal_cavern', ["rare_ruby",5,1189,649,866,67,76,343,43]],
  ['map4_thundercrest', ["rare_eagle",5,1274,1559,528,73,41,439,45]],
  ['map4_starfall_spring', ["rare_ruby",5,1128,949,982,67,87,369,44]],
  ['map4_firmament_altar', ["rare_eagle",6,1354,791,828,80,71,387,52]],
  ['map5_abandoned_foundry', ["rare_scrap",5,1070,1505,509,94,58,300,45]],
  ['map5_autonomous_district', ["rare_bee",5,1201,1433,645,66,58,630,46]],
  ['map5_central_elevator', ["rare_bee",6,1180,1095,493,59,49,566,53]],
  ['map5_corrosion_lab', ["rare_core",6,1302,628,1393,50,122,410,54]],
  ['map5_sector_zero', ["rare_core",7,2127,1274,1884,62,175,493,65]],
  // MAP6〜20: 同じ種の配置★別能力。
  ['map6_glacier_trail', ["rare_hare",4,2240,541,337,31,42,398,32]],
  ['map6_crystal_mine', ["rare_jewel",7,2010,1275,1254,111,129,452,64]],
  ['map7_spore_woods', ["rare_hare",4,2240,562,333,37,42,396,34]],
  ['map7_insect_nest', ["rare_bee",7,2185,1960,829,76,71,729,66]],
  ['map7_mycelium_maze', ["rare_jewel",10,8597,1870,2730,111,243,698,94]],
  ['map8_salt_plain', ["rare_jewel",2,502,187,157,27,36,151,14]],
  ['map8_salt_crypt', ["rare_chest",4,1268,607,513,58,57,259,34]],
  ['map9_drift_beach', ["rare_dolphin",3,717,650,326,35,30,318,24]],
  ['map9_pirate_haven', ["rare_hermit",7,1887,2363,832,134,70,455,64]],
  ['map9_dragon_reef', ["rare_pearl",8,6010,1577,1494,105,170,536,75]],
  ['map10_frozen_lake', ["rare_pearl",6,3691,684,1578,63,157,398,54]],
  ['map10_fairy_grove', ["rare_hare",9,6763,2332,1811,125,127,773,83]],
  ['map10_sword_palace', ["rare_chest",10,9545,4133,1545,234,118,595,96]],
  ['map11_pulsing_shell', ["rare_pearl",5,2567,640,610,54,90,354,43]],
  ['map11_tidal_tunnel', ["rare_dolphin",7,4147,1905,930,99,84,599,64]],
  ['map11_genesis_chamber', ["rare_core",10,7880,2268,2267,124,276,622,95]],
  ['map12_lightning_pass', ["rare_goat",7,2443,1952,987,107,84,614,66]],
  ['map12_dragon_peak', ["rare_eagle",10,4100,4184,1527,234,118,588,94]],
  ['map13_lost_ruins', ["rare_scrap",6,1504,1884,748,133,66,380,57]],
  ['map13_twin_clocktower', ["rare_bee",8,5404,2247,1152,118,94,702,74]],
  ['map14_silent_shelves', ["rare_chest",8,2629,1840,1763,137,114,509,74]],
  ['map14_radiant_gallery', ["rare_jewel",9,4658,1601,2364,115,217,565,86]],
  ['map14_forbidden_vault', ["rare_core",10,8064,1883,2822,128,244,630,95]],
  ['map15_earth_forge', ["rare_scrap",8,2816,2854,1042,187,90,468,75]],
  ['map15_crimson_kiln', ["rare_ruby",10,4327,1498,3527,111,276,645,94]],
  ['map16_inverted_mesa', ["rare_eagle",7,2132,2448,865,169,81,414,65]],
  ['map16_shadow_depths', ["rare_hare",9,3802,2304,1794,125,127,820,84]],
  ['map17_wild_plains', ["rare_goat",11,6002,3865,1887,183,142,913,104]],
  ['map17_frost_field', ["rare_hare",12,7249,2571,3374,159,210,1038,114]],
  ['map18_dead_wastes', ["rare_scrap",11,4862,4747,1809,261,140,649,105]],
  ['map18_demon_keep', ["rare_ruby",12,6107,2398,3669,168,327,795,116]],
  ['map19_immortal_camp', ["rare_scrap",12,6335,5259,1892,324,158,662,114]],
  ['map20_stardust_drift', ["rare_core",11,4975,1617,3876,136,317,671,104]],
  ['map20_dragon_expanses', ["rare_ruby",12,6126,2963,2772,189,285,776,116]],
]);

export const rareSpecies = definitions.map(species => ({
  ...species, isRare:true, types:[species.type],
  dungeons:[...sites].filter(([, [id]])=>id===species.id).map(([site])=>site),
}));

export function rareSpeciesEnabled(data) {
  return data.worldRoutes?.encounterRevision==='world-enemy-v4' && rarityFirstActive(data);
}

export function rareHabitatId(data, dungeonId) {
  return rareSpeciesEnabled(data) ? sites.get(dungeonId)?.[0] : undefined;
}

export function makeRare(dungeonId) {
  const row = sites.get(dungeonId);
  if (!row) return null;
  const [monsterId,star,hp,str,mag,def,res,spd,lv] = row;
  const species = rareSpecies.find(x=>x.id===monsterId);
  const {name,icon,type,weak,strongWeak,resist,immune,statusAffinity,act,eva,flee,factor,reward} = species;
  return {
    monsterId, name, icon, star, lv, actionCount:1, types:[type], hp, maxHp:hp, mp:25, maxMp:25,
    str,mag,def,res,spd, weak,strongWeak,resist,immune,statusAffinity, evasion:eva/100,
    gearGapStar:star>1 ? star : undefined, statuses:{}, statusHits:{}, buffs:{}, debuffs:{},
    controlGuardUntil:0, magicRate:0, boss:false, dropRefreshStealMaterial:null,
    rare:{reward,flee,factor,act,eva},
  };
}

export function rareDefeat(enemies) {
  return enemies.find(e=>e.rare && !e.fled && e.hp<=0);
}

// 通常編成と戦闘の乱数列は消費しない。同じ遭遇中の再抽選は防ぎ、現行の逃走精算時のみ枠を解除する。
export function addRareEncounter(run,enemies,roleOf,random) {
  if (run.rareVersion!==1 || !sites.has(run.dungeonId) || run.training || !enemies.length ||
      enemies.some(e=>e.rare || e.boss || e.bounty || roleOf(e)!=='normal')) return;
  const slot = [run.worldVisit,run.floor,run.battleIndex].join('/');
  if (run.rareSlot===slot) return;
  run.rareSlot=slot;
  if (random()>=RARE_RATE) return;
  const rare=makeRare(run.dungeonId);
  if (enemies.length===8) enemies.pop();
  enemies.push(rare);
}

export function delayOpeningEscape(b) {
  const index=b.queue.findIndex(t=>t.side==='enemy' && b.enemies[t.i].rare);
  if (index<0) return;
  let seen=0;
  const second=b.queue.findIndex(t=>t.side==='ally' && ++seen===2);
  if (second>=0 && index>second) return;
  const [turn]=b.queue.splice(index,1);
  b.queue.splice(second<0 ? b.queue.length : second,0,turn);
}

export function rareHit(e, damage, elements) {
  const has=el=>elements.includes(el);
  if (!e.breach) {
    switch (e.monsterId) {
      case 'rare_jewel': e.breach=has('ice') || !!e.statuses.freeze; break;
      case 'rare_chest': e.breach=has('blunt') || !!e.statuses.stun; break;
      case 'rare_hare': e.breach=!!e.statuses.sleep; break;
      case 'rare_pearl': e.breach=has('thunder') || !!e.statuses.paralysis; break;
      case 'rare_hermit': e.breach=has(e.def>=e.res ? 'blunt' : 'thunder'); break;
      case 'rare_ruby': e.breach=has('water') || has('ice'); break;
      case 'rare_eagle': e.breach=!!e.statuses.blind; break;
      case 'rare_goat': e.breach=has('ice') || !!e.statuses.stun; break;
      case 'rare_core': e.breach=(has('light') && !e.stayed) || !!e.statuses.silence; break;
      case 'rare_scrap': e.breach=has('thunder'); break;
      case 'rare_bee':
        e.breach=has('thunder') || !!e.statuses.paralysis;
        if (e.breach) e.evasion=0;
        break;
    }
  }
  if (!e.breach) return damage;
  if (e.monsterId==='rare_hermit') return Math.round(damage*1.25);
  if (e.monsterId==='rare_chest' && has('thunder')) return Math.round(damage*1.15);
  if (e.monsterId==='rare_core' && has('blunt')) return Math.round(damage*1.2);
  if (e.monsterId==='rare_goat' && has('earth')) return Math.round(damage*1.15);
  return damage;
}

export function rareTurn(e,roll) {
  const {flee,factor,act:[key,value],eva}=e.rare;
  if (e.monsterId==='rare_dolphin' && (e.debuffs.spd || Object.values(e.masterDebuffs??{}).some(m=>m.stat==='spd'))) e.breach=true;
  if (e.monsterId==='rare_eagle' && e.statuses.blind) e.breach=true;
  if (!e.statuses.bind && roll(flee/100*(e.breach ? factor : 1))) {
    e.fled=true;
    e.hp=0; // 添字を維持。撃破・精算では逃走を除外する。
    return '逃げ出した！';
  }
  e.stayed=(e.stayed??0)+1;
  if (e.breach) {
    switch (e.monsterId) {
      case 'rare_jewel': e.res=Math.round(e.res*.6); break;
      case 'rare_chest': e.def=Math.round(e.def*.6); break;
      case 'rare_hare': case 'rare_eagle': case 'rare_bee': e.evasion=0; break;
      case 'rare_pearl': e.res=Math.round(e.res*.5); break;
      case 'rare_dolphin': case 'rare_goat': e.spd=Math.round(e.spd*.65); break;
      case 'rare_core': e.res=Math.round(e.res*.7); break;
      case 'rare_scrap': e.def=Math.round(e.def*.7); break;
    }
    return '体勢を崩した！';
  }
  if (key==='heal') {
    if (e.statuses.curse) return '回復を封じられた！';
    e.hp=Math.min(e.maxHp,e.hp+Math.round(e.maxHp*value/100));
    return '傷を癒やした！';
  }
  if (key==='eva') {
    e.evasion=Math.min(.45,(eva+value)/100);
    return '身をひるがえした！';
  }
  if (key==='swap') {
    [e.def,e.res]=[e.res,e.def];
    return '守りを切り替えた！';
  }
  e.buffs[key]=[value/100,2];
  return key==='spd' ? '勢いをつけた！' : '守りを固めた！';
}
