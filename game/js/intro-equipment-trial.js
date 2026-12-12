// Isolated opt-in: capture the generation at fresh start and mark every actual drop.
const routeIds=new Set(['map1_grassland','map1_well']);
export const INTRO_EQUIPMENT_V1=1;
export const introTrialActive=data=>data.introEquipmentTrial?.enabled===true;
export const introTrialRoute=(run,id)=>run?.introEquipmentTrial===INTRO_EQUIPMENT_V1&&routeIds.has(id);
export const introTrialRow=(data,id)=>data.introEquipmentTrial?.rows.get(id);
export const introArmor=(gear,def)=>gear?.introEquipmentTrial===INTRO_EQUIPMENT_V1&&def?.slot!=='weapon';

const weaponSpeed={dagger:[.15,.15],fist:[.1,.1],fan:[.1,.1],katana:[.05,0],staff:[0,-.05],tome:[-.05,-.05],
  whip:[.05,.05],axe:[-.1,-.15],hammer:[-.05,-.1],scythe:[-.05,-.05],greatsword:[-.15,-.15]};
const shieldSpeed={small_shield:0,shield:-.05,great_shield:-.1};

export function installIntroEquipmentTrial(data,packed){
  if(!packed)return;
  if(packed.version!==INTRO_EQUIPMENT_V1||typeof packed.enabled!=='boolean'||!Array.isArray(packed.items))
    throw Error('初期装備試遊の定義が不正です');
  // The disabled preview must not require any catalog rows in released or historical profiles.
  if(!packed.enabled)return;
  const rows=new Map();
  for(const [id,slot,category,weight,hands,base,fixed,addedElement] of packed.items){
    const def=data.armorEquipment?.definitions.get(id)??data.individualEquipment?.definitions.get(id)??data.equipment.get(id);
    const weapon=slot==='weapon',kind=['head','body','arm'].includes(slot)?def?.armorWeight:def?.kind;
    if(rows.has(id)||def?.slot!==slot||kind!==category||def?.star!==1||!Number.isInteger(weight)||weight<1
      ||(weapon?![1,2].includes(hands):hands!==null)
      ||!Object.keys(base).every(k=>(weapon?['weapon','spell','scytheSpell']:['def','res','hp','mp']).includes(k))
      ||!Object.values(base).every(x=>Number.isFinite(x)&&x>=0)
      ||(weapon&&!(base.weapon>0))||(!weapon&&!(base.def>0))
      ||Object.entries(fixed).some(([id,v])=>!data.affixV2?.registry.get(id)?.supported||!Number.isFinite(v))
      ||(addedElement&&(!weapon||!data.elements.has(addedElement))))throw Error('初期装備試遊の銘柄が不正：'+id);
    rows.set(id,{weight,hands,base,fixed,addedElement,spd:weapon?weaponSpeed[category]?.[hands-1]??0:shieldSpeed[category]});
  }
  data.introEquipmentTrial={enabled:packed.enabled,rows};
}

export function introTrialDefinition(def,row){
  if(!row)return def;
  const excludedCommonIds=[...new Set([...Object.keys(row.fixed),...(row.addedElement?['ELEMENT:'+row.addedElement]:[])])];
  return {...def,introEquipmentDefinition:row,intrinsicEffects:{...row.fixed},addedElement:row.addedElement,excludedCommonIds};
}
