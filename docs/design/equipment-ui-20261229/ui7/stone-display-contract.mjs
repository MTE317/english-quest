// UI2/3/4 design fixtures only. The B4 engine remains the authority for all
// real quotes, unlock evidence, transactions, combat and persistence.
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function stoneItems(spec) {
  const items=[];
  const effectIds=new Set(),itemIds=new Set();
  for(const effect of spec.effects){
    if(effectIds.has(effect.id)||typeof effect.id!=='string'||!integer(effect.unlock_star,1,12)||
      !Array.isArray(effect.values)||effect.values.length!==3||!effect.values.every(Number.isFinite))throw Error('魔石効果の定義が不正です');
    effectIds.add(effect.id);
    for(const group of (effect.group_specific?Object.keys(spec.group_map):['all'])) {
      for(const [index,rank] of spec.ranks.entries()){
        if(!integer(rank.cost,1,3)||!integer(rank.min_star,1,12)||!['low','mid','high'].includes(rank.id))throw Error('魔石等級が不正です');
        const id='gem_'+group+'_'+effect.id+'_'+rank.id;
        if(itemIds.has(id))throw Error('魔石品IDが重複しています');
        itemIds.add(id);
        const groupLabel=group==='all'?'共通':spec.group_map[group].name;
        const value=effect.values[index];
        const details=[effect.effect+' '+value+effect.unit];
        if(effect.fixed_physical)details.push('固定物理の変換 '+effect.fixed_physical[index]+'%');
        if(effect.fixed_magic_bonus)details.push('一致する固定魔法強化 '+effect.fixed_magic_bonus[index]+'%');
        if(effect.note)details.push(effect.note);
        items.push({id,effectId:effect.id,group,groupLabel,rank:rank.id,rankLabel:rank.name,
          name:rank.name+'・'+(group==='all'?'':groupLabel+'・')+effect.name+'の魔石',
          category:effect.category,cost:rank.cost,minStar:Math.max(effect.unlock_star,rank.min_star),
          exclusive:effect.exclusive??'',species:effect.exclusive==='race'?effect.target:null,
          special:effect.unlock_rule??'',value,unit:effect.unit,description:details.join(' ／ ')});
      }
    }
  }
  // Archived design previews still consume B4. Live projections use the 19-family update.
  const archived=effectIds.has('taunt');
  if(effectIds.size!==(archived?63:65)||items.length!==(archived?693:735)||
    ['proc_taunt','proc_curse','proc_doom'].some(id=>effectIds.has(id)===archived))throw Error('魔石カタログの件数が不正です');
  return items;
}
export function capacityAt(spec,progress) {
  if(!integer(progress,1,12))throw Error('攻略解放★が不正です');
  return spec.capacity.filter(row=>progress>=row.min_star).at(-1).capacity;
}
// A material's first drop band is NOT an extra unlock. Only actual progress
// and a caller's formally revealed species IDs may authorize the preview.
export function stoneUnlockReasons(item,{progress,knownSpecies}={}) {
  const reasons=[];
  if(!integer(progress,1,12)||progress<item.minStar)reasons.push('攻略到達★'+item.minStar+'で解禁');
  if(item.species&&!knownSpecies?.has(item.species))reasons.push('追加解禁条件を満たしていません（種族情報未確認）');
  return reasons;
}
export function stoneEquipReason(item,{spec,progress,knownSpecies,mainGroup,active=[],owned=0,readOnly=false}) {
  if(readOnly)return '現在は変更できません。';
  const reasons=stoneUnlockReasons(item,{progress,knownSpecies});
  if(reasons.length)return reasons.join(' ／ ');
  if(item.group!=='all'&&item.group!==mainGroup)return '主武器の系統が不適合';
  if(active.some(x=>x.effectId===item.effectId||(item.exclusive&&x.exclusive===item.exclusive)))return '同効果・排他分類を装着中';
  if(active.reduce((n,x)=>n+x.cost,0)+item.cost>capacityAt(spec,progress))return '容量不足';
  if(!Number.isSafeInteger(owned)||owned<=0)return '所持なし';
  return '';
}
export const incompatibleStones=(active,nextMainGroup)=>active.filter(s=>s.group!=='all'&&s.group!==nextMainGroup);
