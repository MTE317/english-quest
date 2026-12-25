import { dungeonLootProfile, dungeonLootCategoryWeight, dungeonThemeLabel } from '../dungeon-loot-profile.js';
import { dropMintDefinition } from '../drop-refresh-lineup.js?v=gear12-1';
import { namedDropRate } from '../drop-refresh-named.js?v=gear12-1';
import {essenceRefreshActive} from '../essence-grades.js?v=essence-refresh-1';
import { rarityFirstActive } from '../rarity-first.js?v=ultimate-rarity-2';
import { el } from '../dom.js?v=skill-growth-2';
import { bossRushCommon, dropRefreshActive, dropRefreshNamed, dropRefreshPool, dropRefreshRole } from '../drop-refresh.js?v=alchemy-loot-1';
import { dropRefreshMaterialCandidates } from '../drop-refresh-materials.js?v=gear12-1';

const CATEGORY_LABELS = { weapon:'武器', armor:'防具', shield:'盾', cloak:'マント', accessory:'装飾品' };
const fmtRate = value => (Math.round(value * 1000) / 10) + '%';
const worldNodes = data => data.worldRoutes?.nodes ?? [];
const siteRank = (data,node) => data.dungeons.get(node.id)?.rank ?? node.rank;

export function dropRefreshSiteInfo(data, dungeonId) {
  const node = worldNodes(data).find(row => row.id === dungeonId);
  if (!dropRefreshActive(data) || !node || node.pending) return null;
  const star = siteRank(data,node);
  const pool = dropRefreshPool(data,star);
  const rush = rarityFirstActive(data) && bossRushCommon(data,node);
  const profile=dungeonLootProfile(data,dungeonId);
  const totals = new Map();
  for (const { category, weight } of pool) totals.set(category, (totals.get(category) ?? 0) + weight*dungeonLootCategoryWeight(profile,category));
  const sum = [...totals.values()].reduce((a,b) => a+b,0);
  return {
    star,
    ...(profile?{tendency:{category:profile.category?CATEGORY_LABELS[profile.category]:'特になし（共通比率）',primary:dungeonThemeLabel(data,profile.primary),secondary:dungeonThemeLabel(data,profile.secondary),chance:profile.affixChance}}:{}),
    ...(rush?{rush}:rarityFirstActive(data)?{ordinaryRange:data.balance.loot_refresh.rarityFirst.normalBattleWeights.map((w,i)=>w>0?i+2:null).filter(Boolean)}:{}),
    categories: [...totals].map(([key,value]) => ({ label:CATEGORY_LABELS[key], rate:value/sum })),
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
  return { role, equipmentChance, rewards, ...(essenceRefreshActive(data)?{battlePowder:true}:{}), ...(ordinary?{ordinary}:{}) };
}

export function dropRefreshMonsterDropText(data, info) {
  const displayMaterial = ({ id, min, max, chance }) => {
    const quantity = min===max ? (min > 1 ? '×'+min : '') : '×'+min+'〜'+max;
    return (data.materials.get(id)?.name ?? id) + quantity + '（' + fmtRate(chance) + '）';
  };
  const rates = info.role === 'normal' ? '（強敵個体は別）' : '';
  const lines = info.rewards.map(({star,materials,named,steal,bonusCommon,rareMinimum,commonFallback,extraNamed}) =>
    `★${star}：${materials.map(displayMaterial).join('・')} ／ `
    + (named.length ? (extraNamed?'別枠・敵1体あたりの固有装備 ':'固有装備 ') + named.map(({name,rate}) => name + '（' + fmtRate(rate) + '）').join('・') : '共通装備')
    + (rareMinimum ? '（レア以上）' : '') + (bonusCommon ? ' ＋ 共通装備1点' : '') + (commonFallback ? '（外れた場合は共通装備1点）' : '') + ' ／ 盗品候補：' + steal);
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

export function showSiteDropRates(info, data) {
  if (!info) return null;
  const powder=data&&essenceRefreshActive(data)?data.balance.loot_refresh.essenceRefresh.powder:null;
  const cfg=data&&(rarityFirstActive(data)?data.balance.loot_refresh.rarityFirst:data.balance.loot_refresh);
  return el('div',{class:'small muted'},
    info.tendency?el('p',{},el('strong',{},'出やすい装備：'+info.tendency.category), ' ／ ',
      el('strong',{},'付きやすい効果：'+info.tendency.primary+'（主）・'+info.tendency.secondary+'（副）'),
      '（共通装備の付与枠がある場合、最初の枠に'+fmtRate(info.tendency.chance)+'のテーマ抽選）'):null,
    el('p',{},`入手装備：★${info.star} ／ 共通装備の内訳（探索香なし）：`,
      info.categories.map(({label,rate})=>label+fmtRate(rate)).join('・'),
      info.ordinaryRange?.length?` ／ 通常戦：${info.ordinaryRange[0]}〜${info.ordinaryRange.at(-1)}点`:null),
    info.rush?el('p',{},`連戦の追加報酬は中ボス戦で共通装備${info.rush.midboss}点、ボス戦で${info.rush.boss}点。探索香が有効です。`):null,
    cfg&&info.ordinaryRange?.length?el('p',{},'ボス等の取り巻き：通常敵 '+fmtRate(cfg.equipmentChance.normal)+'・強敵 '+fmtRate(cfg.equipmentChance.strong)+'（敵別抽選）'):null,
    cfg&&data&&rarityFirstActive(data)?el('p',{},'中ボス：固有抽選外れで共通装備。ボス・賞金首：共通装備に固有装備を追加抽選。'):null,
    powder?el('p',{},'エンチャント粉（戦闘単位・最上位分類1回）：通常 '+powder.normal+'／強敵 '+powder.strong+'／中ボス '+powder.midboss+'／ボス '+powder.boss+'／賞金首 '+powder.bounty):null);
}
