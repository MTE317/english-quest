// Isolated opt-in: capture the generation at fresh start and mark every actual drop.
const routeIds=new Set(['map1_grassland','map1_well']);
export const INTRO_EQUIPMENT_V1=1;
export const introTrialActive=data=>data.introEquipmentTrial?.enabled===true;
export const introTrialRoute=(run,id,star)=>run?.introEquipmentTrial===INTRO_EQUIPMENT_V1
  && (star===1 ? routeIds.has(id) : star>=2 && star<=(run.introEquipmentTrialMaxStar??1));
export const introTrialRow=(data,id)=>data.introEquipmentTrial?.rows.get(id);
export const introArmor=(gear,def)=>gear?.introEquipmentTrial===INTRO_EQUIPMENT_V1&&def?.slot!=='weapon';

const weaponSpeed={dagger:[.15,.15],fist:[.1,.1],fan:[.1,.1],katana:[.05,0],staff:[0,-.05],tome:[-.05,-.05],
  whip:[.05,.05],axe:[-.1,-.15],hammer:[-.05,-.1],scythe:[-.05,-.05],greatsword:[-.15,-.15]};
const shieldSpeed={small_shield:0,shield:-.05,great_shield:-.1};

export function installIntroEquipmentTrial(data,packed,upper=[],cloth=null){
  if(!packed)return;
  const configs=[packed,...upper.filter(x=>x?.enabled)];
  const rows=new Map();
  let maxStar=0;
  for(const config of configs){
    if(!config.enabled){if(config===packed&&upper.some(x=>x?.enabled))throw Error('★1の試遊を先に有効にしてください');continue;}
    const star=config.star??1;
    if(star!==maxStar+1||star>7)throw Error('装備試遊は★1から順番に有効にしてください');
    validateCohort(data,config,star,rows);
    maxStar=star;
  }
  if(cloth?.enabled){
    if(!maxStar||cloth.version!==INTRO_EQUIPMENT_V1||!Array.isArray(cloth.items))throw Error('装飾装備試遊の定義が不正です');
    for(const [id,star,slot,name,weight,base,fixed] of cloth.items){
      const def=data.armorEquipment?.definitions.get(id)??data.individualEquipment?.definitions.get(id)??data.equipment.get(id);
      if(rows.has(id)||!['cloak','accessory'].includes(slot)||def?.slot!==slot||def.star!==star
        ||typeof name!=='string'||!name||weight!==0||!Object.keys(base).length||!Object.entries(base).every(([k,v])=>['str','dex','mag','res','spd','hp','mp'].includes(k)&&Number.isFinite(v)&&v>0)
        ||Object.entries(fixed).some(([id,v])=>!data.affixV2?.registry.get(id)?.supported||!Number.isFinite(v)))
        throw Error('装飾装備試遊の銘柄が不正：'+id);
      rows.set(id,{star,name,weight,hands:null,base,fixed,decor:true});
    }
  }
  if(packed.publicRelease && (maxStar!==7 || cloth?.enabled!==true)) throw Error('公開装備の定義が揃っていません');
  if(maxStar>0)data.introEquipmentTrial={enabled:true,rows,maxStar,decor:cloth?.enabled===true,publicRelease:packed.publicRelease===true};
}

function validateCohort(data,packed,star,rows){
  if(packed.version!==INTRO_EQUIPMENT_V1||typeof packed.enabled!=='boolean'||!Array.isArray(packed.items))
    throw Error('初期装備試遊の定義が不正です');
  // Disabled profiles do not cross-validate against historical master data.
  for(const [id,slot,category,weight,hands,base,fixed,addedElement] of packed.items){
    const def=data.armorEquipment?.definitions.get(id)??data.individualEquipment?.definitions.get(id)??data.equipment.get(id);
    const weapon=slot==='weapon',kind=['head','body','arm'].includes(slot)?def?.armorWeight:def?.kind;
    if(rows.has(id)||def?.slot!==slot||kind!==category||def?.star!==star||!Number.isInteger(weight)||weight<1
      ||(weapon?![1,2].includes(hands):hands!==null)
      ||!Object.keys(base).every(k=>(weapon?['weapon','spell','scytheSpell']:['def','res','hp','mp']).includes(k))
      ||!Object.values(base).every(x=>Number.isFinite(x)&&x>=0)
      ||(weapon&&!(base.weapon>0))||(!weapon&&!(base.def>0))
      ||Object.entries(fixed).some(([id,v])=>!data.affixV2?.registry.get(id)?.supported||!Number.isFinite(v))
      ||(addedElement&&(!weapon||!data.elements.has(addedElement))))throw Error('初期装備試遊の銘柄が不正：'+id);
    rows.set(id,{star,weight,hands,base,fixed,addedElement,spd:weapon?weaponSpeed[category]?.[hands-1]??0:shieldSpeed[category]});
  }
}

export function introTrialDefinition(def,row){
  if(!row)return def;
  const excludedCommonIds=[...new Set([...Object.keys(row.fixed),...(row.addedElement?['ELEMENT:'+row.addedElement]:[])])];
  return {...def,...(row.decor&&{name:row.name}),introEquipmentDefinition:row,intrinsicEffects:{...row.fixed},addedElement:row.addedElement,excludedCommonIds};
}
