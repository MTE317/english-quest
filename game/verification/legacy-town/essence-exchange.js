import { materialCleanupActive } from "../../js/material-cleanup.js";
import {essenceRefreshActive} from '../../js/essence-grades.js?v=essence-refresh-1';
export const essenceExchangeCost=data=>materialCleanupActive(data)?null:essenceRefreshActive(data)?3:data.essences?.exchangeCost;
export function canExchangeEssence(data,source,target){
  if(materialCleanupActive(data)||!source||!target||source.id===target.id)return false;
  if(!essenceRefreshActive(data))return source.essenceStage===target.essenceStage;
  if(source.essenceGradeVersion!==target.essenceGradeVersion)return false;
  return source.essenceStage===target.essenceStage ||
    (source.essenceGradeVersion===2 && source.essenceFamily===target.essenceFamily && target.essenceStage===source.essenceStage+1);
}
export function essenceExchangeLimit(data, game, sourceId) {
  const owned = game.storage.materials[sourceId];
  const cost = essenceExchangeCost(data);
  if (!Number.isSafeInteger(cost) || cost < 2 || !Number.isSafeInteger(owned) || owned < 1) return 0;
  return Math.floor(owned / cost);
}

export function exchangeEssences(data, game, { sourceId, targetId, count }) {
  const source = data.essenceDefs?.get(sourceId);
  const target = data.essenceDefs?.get(targetId);
  if (!canExchangeEssence(data,source,target)) {
    throw new Error('同じ段階の別のエッセンス、または同系統の1段上を選んでください。');
  }
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('交換個数が不正です。');
  if (count > essenceExchangeLimit(data, game, sourceId)) throw new Error('交換元のエッセンスが足りません。');

  const stock = game.storage.materials;
  const targetOwned = stock[targetId] ?? 0;
  if (!Number.isSafeInteger(targetOwned) || targetOwned < 0 || !Number.isSafeInteger(targetOwned + count)) {
    throw new Error('交換先の所持数を更新できません。');
  }
  const spent = count * essenceExchangeCost(data);
  stock[sourceId] -= spent;
  if (stock[sourceId] === 0) delete stock[sourceId];
  stock[targetId] = targetOwned + count;
  return `${source.name}×${spent}を${target.name}×${count}に交換した。`;
}

// 同等級・新IDの別系統を任意に混ぜて3対1。旧単系統交換は維持。
export function exchangeMixedEssences(data,game,{sources,targetId,count=1}){
 if(!essenceRefreshActive(data)||!Number.isSafeInteger(count)||count<1)throw Error('交換条件が不正です');
 const target=data.essenceDefs.get(targetId),stock=game.storage.materials;
 if(target?.essenceGradeVersion!==2||!Array.isArray(sources))throw Error('交換先が不正です');
 const payment=new Map();
 for(const row of sources){
  const mat=data.essenceDefs.get(row.id);
  if(row.id===targetId||mat?.essenceGradeVersion!==2||mat.essenceStage!==target.essenceStage||!Number.isSafeInteger(row.count)||row.count<1)throw Error('同等級の別系統を選択してください');
  payment.set(row.id,(payment.get(row.id)??0)+row.count);
 }
 if([...payment.values()].reduce((a,b)=>a+b,0)!==3*count||[...payment].some(([id,n])=>(stock[id]??0)<n))throw Error('交換元の素材が足りません');
 const owned=stock[targetId]??0;
 if(!Number.isSafeInteger(owned)||owned<0||!Number.isSafeInteger(owned+count))throw Error('交換先の所持数が不正です');
 for(const [id,n] of payment){stock[id]-=n;if(!stock[id])delete stock[id];}
 stock[targetId]=owned+count;
 return target.name+'×'+count+'に交換した。';
}
