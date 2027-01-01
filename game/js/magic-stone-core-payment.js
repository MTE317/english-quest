// B-1: only raw magic-stone cores are convertible, only when a recipe pays
// for its own tier. No intermediate deposits, reverse conversion or leftovers.
export const MAGIC_CORE_IDS=Object.freeze(['ms_core_low','ms_core_mid','ms_core_high']);
export const MAGIC_CORE_CONVERSION=Object.freeze({lowPerMid:3,midPerHigh:3});
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
const asDisplay=n=>Number(n>MAX?MAX:n);
const min=(a,b)=>a<b?a:b;

export function ownedMaterial(storage,id){
  const n=Object.hasOwn(storage,id)?storage[id]:0;
  if(!Number.isSafeInteger(n)||n<0)throw new Error('素材の所持数が不正です。');
  return n;
}

/**
 * Quote target-equivalent availability and the exact direct bank debits.
 * Unaffordable quotes retain the missing target-tier quantity in payments.
 * Lower tiers are consumed only in complete conversion blocks, even if the
 * player could afford the recipe with its own tier alone.
 */
export function planMagicCorePayment(storage,targetId,required){
  const rank=MAGIC_CORE_IDS.indexOf(targetId);
  if(rank<0||!Number.isSafeInteger(required)||required<1)throw new Error('魔石原石の制作数量が不正です。');
  const ids=MAGIC_CORE_IDS.slice(0,rank+1);
  const holdings=ids.map(id=>ownedMaterial(storage,id));
  const [low,mid=0n,high=0n]=holdings.map(BigInt),need=BigInt(required);
  let debits,converted=0n,equivalent=low;
  if(rank===0){
    debits=[need];
  }else{
    const fromLow=low/BigInt(MAGIC_CORE_CONVERSION.lowPerMid);
    equivalent=fromLow+mid;
    if(rank===1){
      converted=min(need,fromLow);
      debits=[converted*BigInt(MAGIC_CORE_CONVERSION.lowPerMid),need-converted];
    }else{
      const rate=BigInt(MAGIC_CORE_CONVERSION.midPerHigh);
      converted=min(need,equivalent/rate);
      // Spend all complete low=>mid groups needed for the high conversion
      // before spending separately held mid cores.
      const midNeeded=converted*rate;
      const useLow=min(fromLow,midNeeded);
      debits=[useLow*BigInt(MAGIC_CORE_CONVERSION.lowPerMid),midNeeded-useLow,need-converted];
      equivalent=equivalent/rate+high;
    }
  }
  const payments=debits.map((n,i)=>({id:ids[i],qty:Number(n),owned:holdings[i],
    missing:Number(n>BigInt(holdings[i])?n-BigInt(holdings[i]):0n)})).filter(m=>m.qty>0);
  return {targetId,required,converted:Number(converted),equivalentOwned:asDisplay(equivalent),
    ownedActual:holdings[rank],payments,holdings:ids.map((id,i)=>({id,owned:holdings[i]}))};
}
