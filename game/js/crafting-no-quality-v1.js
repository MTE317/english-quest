// STEP9-5: opt-in new-save profile. Keep the fixed gear instance schema's
// quality:0 compatibility slot, not quality tiers or strength variation.
// Existing public and earlier staged catalogs remain byte-for-byte unchanged.
import {CRAFTING_BASE_ROWS} from "./crafting-no-quality-v1-data.js";
export function installCraftingNoQualityV1(data){
  if(data.bossCraftingV1!==true||data.craftingRecipesV1!==true||data.craftingNoQualityV1)throw Error('品質廃止には制作・固有装備の検証環境が必要です。');
  const source=data.fixedEquipmentCatalog;
  if(source.size!==1499)throw Error('品質廃止の装備マスター件数が不正です。');
  const approved=new Map(CRAFTING_BASE_ROWS);
  if(approved.size!==1499||approved.size!==CRAFTING_BASE_ROWS.length)throw Error('固定基礎値の装備件数が不正です。');
  const models=Object.freeze(source.models.map(row=>{
    const base=approved.get(row.id),keys=Object.keys(row.qualityBase[0]).sort().join();
    if(!base||Object.keys(base).sort().join()!==keys||Object.values(base).some(v=>!Number.isSafeInteger(v)||v<0))throw Error('固定基礎値が不正です。');
    if(row.bossUnique&&JSON.stringify(Object.entries(base).sort())!==JSON.stringify(Object.entries(row.qualityBase[0]).sort()))throw Error('固有装備の基礎値が不一致です。');
    return Object.freeze({...row,qualityBase:Object.freeze([Object.freeze({...base})])});
  }));
  const byId=new Map(models.map(row=>[row.id,row]));
  const resolve=rows=>Object.freeze(rows.map(row=>byId.get(row.id)));
  data.fixedEquipmentCatalog=Object.freeze({...source,models,noQualityV1:true,get:id=>byId.get(id),atStar:star=>resolve(source.atStar(star)),series:id=>resolve(source.series(id))});
  data.craftingNoQualityV1=true;
  return data;
}
