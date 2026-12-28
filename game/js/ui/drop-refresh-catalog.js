import { materialAActive, materialASite, jewelId } from '../material-economy-a.js';
import { stoneV3Active, siteStoneSources, siteStoneProfile, enemyStoneProfile, STONE_V3 } from '../adventure-stones-v3.js';
import { affixV4Active, dungeonProfileV4, dungeonGearWeightV4, V4_THEME_NAMES } from '../affix-design-v4.js';
import { BOUNTY_NAMED_EPIC_RATE } from '../named-drop-balance.js?v=named-balance-1';
import { DUNGEON_LOOT_CATEGORIES, dungeonLootProfile, dungeonLootCategoryWeight, dungeonThemeLabel } from '../dungeon-loot-profile.js';
import { dropMintDefinition } from '../drop-refresh-lineup.js?v=gear12-1';
import { namedDropRate } from '../drop-refresh-named.js?v=gear12-1';
import {essenceRefreshActive} from '../essence-grades.js?v=essence-refresh-1';
import { rarityFirstActive } from '../rarity-first.js?v=ultimate-rarity-2';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { spriteIcon } from './item-icons.js?v=material-icons-a-1';
import { statusIconId } from './effect-icons.js?v=step9-debug-cleanup-1';
import { bossRushCommon, dropRefreshActive, dropRefreshNamed, dropRefreshPool, dropRefreshRole } from '../drop-refresh.js?v=step9-debug-cleanup-1';
import { dropRefreshMaterialCandidates } from '../drop-refresh-materials.js?v=step9-debug-cleanup-1';

const CATEGORY_LABELS = DUNGEON_LOOT_CATEGORIES;
const fmtRate = value => (Math.round(value * 1000) / 10) + '%';
const worldNodes = data => data.worldRoutes?.nodes ?? [];
const siteRank = (data,node) => data.dungeons.get(node.id)?.rank ?? node.rank;

export function dropRefreshSiteInfo(data, dungeonId) {
  const node = worldNodes(data).find(row => row.id === dungeonId);
  if (!dropRefreshActive(data) || !node || node.pending) return null;
  const star = siteRank(data,node);
  const pool = dropRefreshPool(data,star);
  const rush = rarityFirstActive(data) && bossRushCommon(data,node);
  const v4=affixV4Active(data);
  const profile=v4?dungeonProfileV4(dungeonId):dungeonLootProfile(data,dungeonId);
  const totals = new Map();
  for (const { category, weight } of pool) totals.set(category, (totals.get(category) ?? 0) + weight*(v4?dungeonGearWeightV4(profile,category):dungeonLootCategoryWeight(profile,category)));
  const sum = [...totals.values()].reduce((a,b) => a+b,0);
  return {
    dungeonId,
    star, floors:node.battles,
    ...(profile&&v4?{tendency:{v4:true,category:profile.category?CATEGORY_LABELS[profile.category]:'特になし（共通比率）',categoryKey:profile.category,primary:V4_THEME_NAMES[profile.theme],primaryKey:'family:'+profile.theme,chance:profile.affixChance}}:profile?{tendency:{category:profile.category?CATEGORY_LABELS[profile.category]:'特になし（共通比率）',
      categoryKey:profile.category, primary:dungeonThemeLabel(data,profile.primary), secondary:dungeonThemeLabel(data,profile.secondary),
      primaryKey:profile.primary, secondaryKey:profile.secondary, chance:profile.affixChance, primaryShare:profile.primaryShare}}:{}),
    ...(rush?{rush}:rarityFirstActive(data)&&node.sections?.length!==0?{ordinaryRange:data.balance.loot_refresh.rarityFirst.normalBattleWeights.map((w,i)=>w>0?i+2:null).filter(Boolean)}:{}),
    categories: [...totals].map(([key,value]) => ({ key, label:CATEGORY_LABELS[key], rate:value/sum })),
  };
}

function catalogRole(data,monster) {
  return dropRefreshRole(data, { monsterId: monster.id, boss: monster.isBoss, bounty: monster.role === 'bounty',
    rewardProfile: data.rewardProfiles?.[monster.id] });
}

function catalogNamedDrops(data,monster,star,role=catalogRole(data,monster)) {
  const source=['midboss','boss','bounty'].includes(role);
  const extra=rarityFirstActive(data) && data.extraNamedDrops?.get(monster.id+':'+star);
  const named = source ? dropRefreshNamed(data,monster.id,star) : extra ? [{def:extra.def,weight:1}] : [];
  return {source,extra,named};
}

/** Use only discovered locations in the global bestiary, otherwise show the purchased site's specifics. */
export function dropRefreshMonsterInfo(data, game, monster, dungeonId) {
  if (!dropRefreshActive(data)) return null;
  const visited = new Set([...(game.worldJourney?.seen ?? []), ...(game.worldJourney?.visited ?? [])]);
  const stars = [...new Set(worldNodes(data).filter(node => !node.pending
    && (dungeonId ? node.id === dungeonId : visited.has(node.key) || game.cleared?.[node.id] > 0)
    && (node.habitat ?? []).some(({id})=>id === monster.id)).map(node => siteRank(data,node)))].sort((a,b)=>a-b);
  if (dungeonId && !stars.length) return null;
  const role = catalogRole(data,monster);
  const ranked=rarityFirstActive(data);
  const equipmentChance = (ranked?data.balance.loot_refresh.rarityFirst:data.balance.loot_refresh).equipmentChance[role];
  const rewards = stars.map(star => {
    const {source,extra,named}=catalogNamedDrops(data,monster,star,role);
    const totalWeight = named.reduce((n,row)=>n+row.weight,0);
    // The ordinary-source slot is independent of the standard equipment roll.
    const rate = extra ? namedDropRate(extra.role,monster.id)
      : ranked && data.extraNamedDrops && source ? equipmentChance*namedDropRate(role,monster.id) : equipmentChance;
    return {
      star,
      rareMinimum:ranked&&named.length>0,
      ...(ranked&&role==='bounty'&&named.length?{bountyEpicRate:BOUNTY_NAMED_EPIC_RATE}:{}),
      bonusCommon:ranked&&named.length>0&&['boss','bounty'].includes(role),
      commonFallback:ranked&&role==='midboss'&&named.length>0&&rate<equipmentChance,
      extraNamed:Boolean(extra),
      materials: dropRefreshMaterialCandidates(data,monster.id,star,role),
      steal: role==='bounty' ? 'なし' : `魔素 ★${star}`,
      named: named.map(({def,weight})=>({ id:def.id, name:dropMintDefinition(data,def,data.dropRefreshRoleIdentityVersion).name, rate:rate*weight/totalWeight })),
    };
  });
  const ordinaryWeights=ranked&&['normal','strong'].includes(role)?data.balance.loot_refresh.rarityFirst.normalBattleWeights:null;
  const ordinary=ordinaryWeights?.map((w,i)=>w>0?i+2:null).filter(Boolean);
  return { role, equipmentChance, rewards, ...(essenceRefreshActive(data)&&!affixV4Active(data)?{battlePowder:true}:{}), ...(ordinary?{ordinary}:{}) };
}

export function dropRefreshMonsterDropText(data, info) {
  const displayMaterial = ({ id, min, max, chance }) => {
    const quantity = min===max ? (min > 1 ? '×'+min : '') : '×'+min+'〜'+max;
    return (data.materials.get(id)?.name ?? id) + quantity + '（' + fmtRate(chance) + '）';
  };
  const rates = info.role === 'normal' ? '（強敵個体は別）' : '';
  const lines = info.rewards.map(({star,materials,named,steal,bonusCommon,rareMinimum,commonFallback,extraNamed,bountyEpicRate}) =>
    `★${star}：${materials.map(displayMaterial).join('・')} ／ `
    + (named.length ? (extraNamed?'別枠・敵1体あたりの固有装備 ':'固有装備 ') + named.map(({name,rate}) => name + '（' + fmtRate(rate) + '）').join('・') : '共通装備')
    + (rareMinimum ? '（レア以上'+(bountyEpicRate?'・エピック以上'+fmtRate(bountyEpicRate):'')+'）' : '') + (bonusCommon ? ' ＋ 共通装備1点' : '') + (commonFallback ? '（外れた場合は共通装備1点）' : '') + ' ／ 盗品候補：' + steal);
  return [info.ordinary ? `通常戦：共通装備${info.ordinary[0]}〜${info.ordinary.at(-1)}点／ボス等の取り巻き：${fmtRate(info.equipmentChance)}` : `装備ドロップ：${fmtRate(info.equipmentChance)}${rates}`, ...lines,
    ...(info.battlePowder?['粉は戦闘単位で確定：通常1・強敵2・中ボス3・ボス/賞金首5（最も高い分類を1回）']:[]),
    ...(!lines.length ? ['魔素と装備の★は出現ダンジョンに対応します。'] : [])].join(' ／ ');
}

// 公開地点の抽選候補だけを数える。同じ装備が複数の地点で出ても図鑑は1枠。
export function equipmentCatalogRows(data, game) {
  const sites = new Map();
  for (const node of worldNodes(data)) {
    const star = siteRank(data,node);
    if (node.pending || !(star > 0)) continue;
    if (!sites.has(star)) sites.set(star, []);
    sites.get(star).push(node);
  }
  const collected = new Set(game.catalog?.gear ?? []);
  return [...sites].sort(([a],[b]) => a-b).map(([star,nodes]) => {
    const entries = new Map();
    function add(def, locations, monster) {
      const category = ['weapon','accessory'].includes(def.slot) ? def.slot : 'armor';
      if (!entries.has(def.id)) entries.set(def.id, {
        def, category, collected: collected.has(def.id), monster, locations: [],
      });
      entries.get(def.id).locations.push(...locations);
    }
    for (const {defs} of dropRefreshPool(data,star)) {
      for (const def of defs) add(def,nodes);
    }
    for (const node of nodes) {
      for (const {id} of node.habitat ?? []) {
        const monster = data.monsters.get(id);
        if (!monster) continue;
        for (const {def} of catalogNamedDrops(data,monster,star).named) add(def,[node],monster);
      }
    }
    return {star, entries:[...entries.values()]};
  }).filter(row => row.entries.length);
}

export function dropRefreshCollectionRows(data, game) {
  return equipmentCatalogRows(data,game).flatMap(({star,entries}) => {
    const common = entries.filter(row => !row.def.unique);
    return common.length ? [{star,total:common.length,collected:common.filter(row=>row.collected).length}] : [];
  });
}

const CATEGORY_SPRITES = {weapon:'sword',armor:'medium-body',shield:'shield',cloak:'cloak',accessory:'accessory'};
// Shared 32px pixel art for the dungeon detail and loot-catalog search cards.
const PHYSICAL_ELEMENTS = new Set(['slash','pierce','blunt']);
const MAGIC_ELEMENTS = new Set(['fire','ice','wind','earth','thunder','water','light','dark','none']);
const SPECIES_THEMES = new Set(['amorphous','beast','humanoid','bird','insect','spirit','plant','undead',
  'golem','ghost','giant','aquatic','demon','machine','fairy','dragon','aberration','divine_beast']);
const ROLE_ART = Object.freeze({heal:'skills/healing',speed:'effects/spd-up',
  defPierce:'loot-themes/role-defPierce',resPierce:'loot-themes/role-resPierce',magicCut:'loot-themes/role-magicCut'});

export function lootThemeArt(key) {
  const [kind,id] = String(key??'').split(':');
  if(kind==='family')return ({P:'skills/physical-slash',M:'skills/magic-fire',T:'effects/poison',R:'loot-themes/species-beast',D:'loot-themes/role-magicCut',H:'skills/healing'})[id]??'effects/job-special';
  if (kind === 'element' && PHYSICAL_ELEMENTS.has(id)) return 'skills/physical-'+id;
  if (kind === 'element' && MAGIC_ELEMENTS.has(id)) return 'skills/magic-'+id;
  if (kind === 'status' && statusIconId(id)) return 'effects/'+id;
  if (kind === 'species' && SPECIES_THEMES.has(id)) return 'loot-themes/species-'+id;
  if (kind === 'role' && Object.hasOwn(ROLE_ART,id)) return ROLE_ART[id];
  return 'effects/job-special';
}

function themeIcon(key,className='site-loot-theme-art') {
  return el('img', {class:className,
    src:new URL('../../art/'+lootThemeArt(key)+'.png',import.meta.url).href,
    width:32,height:32,alt:'','aria-hidden':'true',draggable:'false'});
}

export function lootThemeChip(key,label,priority) {
  return el('span', {class:'site-loot-theme-chip','data-theme':key},
    el('span', {class:'site-loot-theme-icon','data-theme':key}, themeIcon(key)),
    el('span', {class:'site-loot-theme-text'}, priority?el('small',{},priority):null, el('strong',{},label)));
}

export function lootCategoryIcon(key) { return spriteIcon(CATEGORY_SPRITES[key]); }

// Same actual-rate display in purchased habitat and the searchable loot catalog.
export function stoneSiteInfo(data,id){
  if(!stoneV3Active(data))return null;
  const p=siteStoneProfile(id),src=siteStoneSources(id);if(!p||!src)return null;
  return {p,src};
}
const MATERIAL_EQUIP_SPRITES = {
  light:'light-body', medium:'medium-body', heavy:'heavy-body',
  ring:'accessory', bracelet:'accessory', necklace:'accessory', charm:'accessory',
};
const IMPRINT_FAMILY_THEMES = {warrior:'family:P',spell:'family:M',curse:'family:T',guard:'family:D',bless:'family:H'};

function materialTendencyGroup(title,pairs,names,suffix,iconFor,materialSprite) {
  const total=pairs.reduce((sum,[,weight])=>sum+weight,0);
  const ordered=pairs.filter(([,weight])=>weight>0).sort((a,b)=>b[1]-a[1]);
  return el('section',{class:'site-material-group','aria-label':title+'の内訳'},
    el('h6',{},spriteIcon(materialSprite,'site-material-icon'),title),
    el('ul',{class:'site-material-list'},ordered.map(([key,weight])=>{
      const rate=weight/total, label=(names[key]??key)+suffix;
      return el('li',{class:'site-material-row'+(weight===ordered[0][1]?' is-primary':''),'data-material-family':key},
        iconFor(key),
        el('div',{class:'site-material-row-body'},
          el('div',{class:'site-material-row-heading'},el('span',{},label),el('strong',{},fmtRate(rate))),
          el('progress',{max:100,value:rate*100,'aria-label':label+'の内訳 '+fmtRate(rate)})));
    })));
}

function materialTendencyView(data,p,jewel=null,legacy=false) {
  return el('section',{class:'site-loot-affixes site-material-tendency','aria-label':'冒険素材のドロップ傾向'},
    el('h5',{},'冒険素材のドロップ傾向'),
    el('p',{class:'site-loot-caption small muted'},legacy?'割合は地点由来の素材候補の内訳です。':'割合は各素材種別の入手時の内訳です。'),
    el('div',{class:'site-material-grid'},
      materialTendencyGroup('装備魔石',p.equip,STONE_V3.equipNames,'の魔石',
        key=>spriteIcon(MATERIAL_EQUIP_SPRITES[key]??key,'site-material-icon'),'equipment-magic-stone'),
      materialTendencyGroup('刻印石',p.imprint,STONE_V3.imprintNames,'の刻印石',
        key=>themeIcon(IMPRINT_FAMILY_THEMES[key]??key.replace(/^race:/,'species:'),'site-material-art'),'imprint-stone')),
    el('div',{class:'site-material-extras'},
      jewel ? el('div',{class:'site-material-extra','data-material-id':jewel},
        spriteIcon('adventure-jewel','site-material-icon'),
        el('div',{},el('small',{},'地点の宝珠'),el('strong',{},data.materials.get(jewel)?.name??'宝珠'))) : null,
      el('div',{class:'site-material-extra'},
        spriteIcon('star-luck-crystal','site-material-icon'),
        el('div',{},el('small',{},'共通素材'),el('strong',{},'星運の魔晶石')))));
}

export function stoneProfileView(data,id,monster=false){
  if(!stoneV3Active(data))return null;
  if(materialAActive(data)){
    if(monster)return el('p',{class:'small muted'},'装備魔石・刻印石・宝珠は敵個別ではなく、ダンジョンごとの勝利時抽選です。');
    const p=materialASite(id);
    return p?materialTendencyView(data,p,jewelId(p.jewel)):null;
  }
  const p=monster?enemyStoneProfile(id):siteStoneProfile(id);
  if(!p)return null;
  if(!monster)return materialTendencyView(data,p,null,true);
  const fmt=(pairs,names)=>pairs.map(([k,w])=>names[k]+' '+fmtRate(w)).join(' ／ ');
  return el('div',{class:'site-loot-affixes'},
    el('h5',{},'冒険素材（敵固有候補）'),
    el('p',{},'装備魔石：'+fmt(p.equip,STONE_V3.equipNames)),
    el('p',{},'刻印石：'+fmt(p.imprint,STONE_V3.imprintNames)),
    el('p',{class:'small muted'},'戦闘当選後の敵固有素材候補の内訳。実際の敵・地点抽選と等級抽選は別。'));
}
export function showSiteDropRates(info, data) {
  if (!info) return null;
  const {tendency} = info;
  const ordinary = info.ordinaryRange?.length ? '通常戦 '+info.ordinaryRange[0]+'〜'+info.ordinaryRange.at(-1)+'点' : null;
  return el('section',{class:'site-loot-card','aria-label':'戦利品傾向'},
    el('div',{class:'site-loot-facts'},el('span',{class:'site-loot-star'},'★'+info.star),
      info.floors ? el('span',{},'全'+info.floors+'階') : null,
      ordinary ? el('span',{},ordinary) : info.rush ? el('span',{},'ボス連戦') : null),
    el('h5',{},'装備ドロップ傾向'),
    tendency ? el('p',{class:'site-loot-caption small muted'},'出やすい装備：'+tendency.category) : null,
    el('ul',{class:'site-loot-rates','aria-label':tendency?.v4?'共通装備の内訳（追加効果なし）':'共通装備の内訳（探索香なし）'},info.categories.map(({key,label,rate})=>{
      const favored = tendency?.categoryKey===key;
      return el('li',{class:'site-loot-rate'+(favored?' is-favored':''),'data-category':key},
        el('span',{class:'site-loot-rate-label'},lootCategoryIcon(key),el('span',{},label)),
        el('progress',{max:100,value:rate*100,'aria-label':label+' '+fmtRate(rate)}),
        el('strong',{class:'site-loot-rate-value'},fmtRate(rate)),
        favored ? el('span',{class:'site-loot-favored'},'優遇') : null);
    })),
    el('p',{class:'small muted site-loot-caption'},tendency?.v4?'共通装備の内訳（追加効果なし）':'共通装備の内訳（探索香なし）'),
    tendency ? el('div',{class:'site-loot-affixes'},
      el('h5',{},'エンチャント傾向'),
      el('div',{class:'site-loot-themes'},
        lootThemeChip(tendency.primaryKey,tendency.primary,tendency.v4?null:'主テーマ'),
        tendency.v4?null:lootThemeChip(tendency.secondaryKey,tendency.secondary,'副テーマ'))) : null,
    stoneProfileView(data,info.dungeonId));
}
