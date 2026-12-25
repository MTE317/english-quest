import { alchemyApplies } from './alchemy-v2.js?v=alchemy-consolidated-1';
// 出発時に消費する探索香。属性よけ等の戦闘用の香とは別枠。
const effect = 'drop_refresh_incense';
const accessories = {ring:'指輪', bracelet:'腕輪', necklace:'首飾り', charm:'お守り'};
const weights = {heavy:'重装', medium:'中装', light:'軽装'};
const defaults = {
  weapon: [2,5], weaponType: [10,10], armor: [2,5], armorWeight: [5,10],
  shield: [5,10], cloak: [5,10], accessory: [3,5], accessoryType: [10,10],
};

export function installDropRefreshIncense(data) {
  if (data.balance?.loot_refresh?.active !== true) return data;
  const config = data.balance.loot_refresh.incense ?? {};
  const byGroup = config.rules ?? {};
  const templates = [
    ['weapon','weapon',null,'武器'], ...[...data.weaponTypes].map(([id,row]) => ['weaponType','weapon',id,row.name]),
    ['armor','armor',null,'防具'], ...Object.entries(weights).map(([id,name]) => ['armorWeight','armor',id,name]),
    ['shield','shield',null,'盾'], ['cloak','cloak',null,'マント'], ['accessory','accessory',null,'装飾品'],
    ...Object.entries(accessories).map(([id,name]) => ['accessoryType','accessory',id,name]),
  ];
  const stars = config.stars ?? 10;
  if (!Number.isSafeInteger(stars) || stars < 1 || stars > 12) throw new Error('探索香の★上限が不正です。');
  const recipes = [];
  for (let star = 1; star <= stars; star++) {
    const material = `mana_star_${star}`;
    if (!data.materials.has(material)) throw new Error(`探索香の素材がありません：${material}`);
    for (const [group,category,kind,label] of templates) {
      const rule = byGroup[group] ?? {};
      const [defaultMultiplier,defaultCost] = defaults[group];
      const multiplier = rule.multiplier ?? defaultMultiplier;
      const cost = rule.cost ?? defaultCost;
      const gold = rule.gold ?? 0;
      if (!(Number.isFinite(multiplier) && multiplier >= 1) || !Number.isSafeInteger(cost) || cost < 1
          || !Number.isSafeInteger(gold) || gold < 0) throw new Error(`探索香の設定が不正です：${group}`);
      const key = kind ?? category;
      const id = `drop_incense_${key}_${star}`;
      if (data.items.has(id)) throw new Error(`探索香のIDが重複しています：${id}`);
      const name = `${config.names?.[key] ?? label}の探索香 ★${star}`;
      data.items.set(id, {
        id, name, effect, target:'self', source:'調合', shopRank:Infinity,
        description:`次の遠征中、★${star}の${label}の抽選重みが${multiplier}倍。固有装備・ドロップ率・付与には影響しない。`,
        dropIncense:{ id, star, category, kind, multiplier, name },
      });
      recipes.push({ id:`rc_${id}`, result:id, materials:`${material}:${cost}`, qty:'1', gold, workshop_rank:1 });
    }
  }
  data.alchemyRecipes = [...(data.alchemyRecipes ?? []), ...recipes];
  return data;
}

export function dropIncenseChoices(data, game) {
  return Object.entries(game.items ?? {}).flatMap(([id,count]) => {
    const item = data.items.get(id);
    return count > 0 && item?.effect === effect ? [{ ...item.dropIncense, count }] : [];
  }).sort((a,b) => a.star-b.star || a.name.localeCompare(b.name,'ja'));
}

export function selectDropIncense(data, game, id) {
  if (!id) return null;
  const item = data.items.get(id);
  if (data.balance?.loot_refresh?.active !== true || item?.effect !== effect || !(game.items?.[id] > 0)) {
    throw new Error('使える探索香を持っていません。');
  }
  return { ...item.dropIncense };
}

export function applyDropIncense(game, run, selected) {
  if (!selected) return;
  if (run.dropIncense) throw new Error('探索香は1遠征につき1個までです。');
  game.items[selected.id] -= 1;
  if (!game.items[selected.id]) delete game.items[selected.id];
  run.dropIncense = selected;
}

/** 全種別の元の重みそれぞれに掛け、呼出元で全体を再正規化する。 */
export function dropIncenseWeight(run, star, category, subtype, armorWeight) {
  const selected = run?.dropIncense;
  if (!selected || !alchemyApplies(selected,star) || selected.category !== category) return 1;
  return !selected.kind || selected.kind === (category === 'armor' ? armorWeight ?? subtype?.split(':')[0] : subtype)
    ? selected.multiplier : 1;
}

export const dropIncenseLabel = run => run?.dropIncense ? `使用中：${run.dropIncense.name}` : '';
