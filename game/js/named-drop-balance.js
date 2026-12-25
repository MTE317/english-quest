// Generation 3 expeditions mint the reviewed identities. Existing items and
// generation 1/2 expeditions continue to resolve against their original master.
import { NAMED_BALANCE_ROWS } from './named-drop-balance-data.js?v=named-balance-1';

export const NAMED_BALANCE_GENERATION = 1;
export const NAMED_BALANCE_EXPEDITION = 3;
export const BOUNTY_NAMED_RARITY_WEIGHTS = Object.freeze([0,0,55,30,10,4,1]);
export const BOUNTY_NAMED_EPIC_RATE = BOUNTY_NAMED_RARITY_WEIGHTS.slice(3).reduce((a,b)=>a+b,0)/100;
export const NAMED_BALANCE = new Map(NAMED_BALANCE_ROWS.map(([id,star,role,concept,fixed])=>
  [id,Object.freeze({star,role,concept,fixed:Object.freeze(fixed)})]));
export const namedBalanceActive = generation => generation === NAMED_BALANCE_EXPEDITION;
export const namedBalanceFor = def => def?.unique && NAMED_BALANCE.get(def.id);

// Apply after the intro/upper equipment profile, so the fixed values used in
// rolling/previewing and the values of the obtained instance are identical.
export function namedBalanceDefinition(def,generation) {
  const row=generation===NAMED_BALANCE_GENERATION && namedBalanceFor(def);
  if(!row)return def;
  const intrinsicEffects={...row.fixed};
  // Two existing healing weapons have an enhancement-based MND curve; retain
  // the value already resolved for the instance instead of replacing its curve.
  if(Object.hasOwn(intrinsicEffects,'MND') && def.intrinsicEffects?.MND!=null)
    intrinsicEffects.MND=def.intrinsicEffects.MND;
  const oldKeys=new Set(Object.keys(def.intrinsicEffects??{}));
  const excludedCommonIds=[...new Set([
    ...(def.excludedCommonIds??[]).filter(key=>!oldKeys.has(key)),
    ...Object.keys(intrinsicEffects),...(def.addedElement?['ELEMENT:'+def.addedElement]:[]),
  ])];
  return {...def,intrinsicEffects,excludedCommonIds,namedConcept:row.concept};
}
