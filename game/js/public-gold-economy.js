// Current fixed-equipment / magic-stone public economy. Historical profiles retain their prices.
export const PUBLIC_GEAR_SALE_BY_STAR=Object.freeze([120,220,400,650,1000,1500,2200,3500,5000,7500,11000,16000]);
const exploration=Object.freeze([6000,12000,22000,46000,70000,110000,165000,250000,380000,620000,700000,1380000]);
export const PUBLIC_EXPLORATION_FEES=Object.freeze({monster:exploration,discovery:exploration});
export const PUBLIC_JEWEL_FEES=Object.freeze([1000,2000,3500,7500,12000,18000,27500,41000,64000,104000,117000,230000]);
export const PUBLIC_BOUNTY_FEES=Object.freeze([3000,6000,11000,23000,35000,55000,82500,125000,190000,310000,350000,690000]);
export const PUBLIC_STUDY_GOLD=Object.freeze([500,1000,1800,3800,5800,9000,14000,20000,32000,52000,60000,115000]);
export const PUBLIC_MAGIC_CRAFT_FEES=Object.freeze({low:5000,mid:50000,high:300000});
export const PUBLIC_IMPRINT_SALE=Object.freeze([300,400,500,650,800]);
export const PUBLIC_CORE_SALE=Object.freeze([500,2500,10000]);
export const PUBLIC_CATALYST_SALE=300;
export const PUBLIC_JEWEL_SALE=Object.freeze({ordinary:400,bounty:800});
const uniqueRoleMultiplier=Object.freeze({normal:2,strong:2.5,midboss:3,boss:4,bounty:5});
export function publicUniqueSale(row){
  const base=PUBLIC_GEAR_SALE_BY_STAR[row.minStar-1], multiplier=uniqueRoleMultiplier[row.role];
  if(!Number.isSafeInteger(base)||!multiplier)throw Error('固有素材の売価が未設定：'+row.id);
  return Math.round(base*multiplier/5)*5;
}
