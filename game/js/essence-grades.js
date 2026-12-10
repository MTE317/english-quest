// 公開ドロップの等級は地点★に対応。旧IDの意味は変えない。
export const essenceRefreshActive=data=>data.balance?.loot_refresh?.active===true && data.balance.loot_refresh.essenceRefresh?.enabled===true;
export const essenceGrade=star=>Math.max(1,Math.min(5,Math.ceil(star/2)));
export const essenceGradeId=(family,grade)=>`essence_v2_${family}_${grade}`;
export const essenceGradeNames=['Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ'];
export function installEssenceGrades(data) {
  if(!essenceRefreshActive(data))return;
  for(const family of data.essences.families) for(let grade=1;grade<=5;grade++){
    const id=essenceGradeId(family.id,grade);
    const def={id,name:`${family.name}のエッセンス${essenceGradeNames[grade-1]}`,rank:2*grade-1,kind:'essence',
      essenceStage:grade,essenceFamily:family.id,essenceGradeVersion:2,element:family.element??'',types:family.types??[]};
    data.materials.set(id,def);data.essenceDefs.set(id,def);
  }
}
export function refreshedEssenceWeight(data,def,material) {
  if(!essenceRefreshActive(data)||material?.kind!=='essence')return null;
  // 旧等級の下限★を新等級へ写す（旧IVは新V相当）。在庫IDは保持する。
  const grade=material.essenceGradeVersion===2?material.essenceStage:essenceGrade((material.essenceStage-1)*3+1);
  const delta=Math.max(-4,Math.min(4,grade-essenceGrade(def.star)));
  return data.balance.loot_refresh.essenceRefresh.weights[delta+4];
}
export function studyEssenceWeights(data,table) {
  if(!essenceRefreshActive(data))return table.essenceWeights;
  // 学習報酬の数量と旧等級合計確率は維持。旧II（★4〜6）を新II・IIIへ均等配分。
  const [a,b,c,d]=table.essenceWeights;
  return [a,b/2,b/2,c,d];
}
