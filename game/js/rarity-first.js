// 新個体だけに適用する装備等級。設定を無効にしても取得済み個体は性能を保持する。
export const RARITY_FIRST = 1;
export const RARITY_FIRST_IDS = ['common','uncommon','rare','epic','legendary','artifact','origin'];
const QUALITY_CUTOFFS = [.35,.60,.78,.90,.97,.995];
export const rarityFirstGear = gear => gear?.dropRarityGeneration === RARITY_FIRST;
export const rarityFirstActive = data => data.balance?.loot_refresh?.rarityFirst?.enabled === true;
export function rarityFirstForRun(data, snapshot) {
  return snapshot?.worldVersion
    ? Boolean(data.balance?.loot_refresh?.rarityFirst) && snapshot.dropRarityGeneration === RARITY_FIRST
    : rarityFirstActive(data);
}
export const rarityFirstQuality = position => Number.isFinite(position) && position >= 0 && position <= 1
  ? RARITY_FIRST_IDS[QUALITY_CUTOFFS.filter(x=>position>=x).length] : undefined;

export function rarityFirstQualityRange(id) {
  const index = RARITY_FIRST_IDS.indexOf(id);
  if (index < 0) throw Error('エンチャント品質が不正です。');
  return [[0, ...QUALITY_CUTOFFS][index], [...QUALITY_CUTOFFS, 1][index]];
}

export function rarityFirstTier(rule,rng,minimum) {
  let upper=0;
  const roll=rng();
  const earned=rule.weights.findIndex(w=>roll<(upper+=w)/100);
  if(earned<0) throw Error('装備レアリティ抽選値が範囲外です。');
  const i=Math.max(earned,RARITY_FIRST_IDS.indexOf(minimum));
  return {rarity:RARITY_FIRST_IDS[i],slots:i,fill:rule.gapFill[i]};
}

export function ordinaryBattleGearCount(rule,rng) {
  let upper=0;
  const roll=rng();
  const bucket=rule.normalBattleWeights.findIndex(w=>roll<(upper+=w)/100);
  if(bucket<0)throw Error('通常戦の装備抽選値が範囲外です。');
  return bucket+2;
}

export const validRarityWeights = weights => Array.isArray(weights) && weights.length===7 &&
  weights.every(value=>Number.isFinite(value)&&value>=0) && weights.reduce((sum,value)=>sum+value,0)===100;

export function validateRarityFirst(rule) {
  if(!rule)return;
  if (typeof rule.enabled!=='boolean' || !validRarityWeights(rule.weights) ||
      (rule.ordinaryWeights !== undefined && !validRarityWeights(rule.ordinaryWeights)) ||
      !Array.isArray(rule.normalBattleWeights) || rule.normalBattleWeights.length!==3 ||
      !rule.normalBattleWeights.every(x=>Number.isFinite(x)&&x>=0) || rule.normalBattleWeights.reduce((n,x)=>n+x,0)!==100 ||
      !RARITY_FIRST_IDS.includes(rule.namedMinimum) ||
      !Array.isArray(rule.gapFill) || rule.gapFill.length!==7 || rule.gapFill[0]!==0 ||
      !rule.gapFill.every((x,i)=>Number.isFinite(x)&&x>=0&&(!i||x>=rule.gapFill[i-1])) ||
      !Number.isFinite(rule.starOneWeaponBase) || rule.starOneWeaponBase<=0 ||
      !Number.isFinite(rule.enhanceGapPerLevel) || rule.enhanceGapPerLevel<0 ||
      !['normal','strong','midboss','boss','bounty'].every(k=>Number.isFinite(rule.equipmentChance?.[k])&&rule.equipmentChance[k]>=0&&rule.equipmentChance[k]<=1))
    throw Error('装備レアリティ先決めの設定が不正です。');
}
