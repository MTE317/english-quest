// 公開装備は全地点で同じ銘柄・★の性能表を使う。
export const INTRO_EQUIPMENT_V1=1;
export const introTrialActive=data=>data.introEquipmentTrial?.enabled===true;
export const introTrialRoute=(run,_id,star)=>run?.introEquipmentTrial===INTRO_EQUIPMENT_V1
  && star>=1 && star<=(run.introEquipmentTrialMaxStar??1);
export const introTrialRow=(data,id)=>data.introEquipmentTrial?.rows.get(id);
export const introArmor=(gear,def)=>gear?.introEquipmentTrial===INTRO_EQUIPMENT_V1&&def?.slot!=='weapon';

const weaponSpeed={dagger:[.15,.15],fist:[.1,.1],fan:[.1,.1],katana:[.05,0],staff:[0,-.05],tome:[-.05,-.05],
  whip:[.05,.05],axe:[-.1,-.15],hammer:[-.05,-.1],scythe:[-.05,-.05],greatsword:[-.15,-.15]};
const shieldSpeed={small_shield:0,shield:-.05,great_shield:-.1};

export function installIntroEquipmentTrial(data,packed,upper=[],cloth=null,upperEquipment=null){
  if(!packed)return;
  const configs=[packed,...upper.filter(x=>x?.enabled)];
  if(upperEquipment){
    if(!cloth?.enabled || !Array.isArray(cloth.items))throw Error("上位装備には装飾品の定義が必要です");
    const {tiers,decor}=installUpperEquipment(data,upperEquipment);
    configs.push(...tiers);
    cloth={...cloth,items:[...cloth.items,...decor]};
  }
  const rows=new Map();
  let maxStar=0;
  for(const config of configs){
    if(!config.enabled){if(config===packed&&upper.some(x=>x?.enabled))throw Error('★1の試遊を先に有効にしてください');continue;}
    const star=config.star??1;
    if(star!==maxStar+1||star>12)throw Error('装備試遊は★1から順番に有効にしてください');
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
  if(upperEquipment)installUpperHealingStaffMnd(data,upperEquipment,rows);
  if(packed.publicRelease && (maxStar!==packed.maxStar || cloth?.enabled!==true)) throw Error('公開装備の定義が揃っていません');
  if(maxStar>0)data.introEquipmentTrial={enabled:true,rows,maxStar,decor:cloth?.enabled===true,publicRelease:packed.publicRelease===true};
}

// 上位回復杖は制作レシピを持たないため、公開装備表自身で強化曲線を定義する。
function installUpperHealingStaffMnd(data,packed,rows){
  const profiles=data.healingStaffMnd ??= new Map();
  const expected=new Set(packed.items.filter(([,id,,,,kind,,,,fixed])=>
    kind==='staff' && fixed?.MND>0).map(([,id])=>id));
  for(const [star,id,values] of packed.healingStaffMnd??[]){
    const row=rows.get(id);
    if(!expected.delete(id)||profiles.has(id)||row?.star!==star||values?.length!==3
        ||values[0]!==row.fixed.MND||!values.every((v,i)=>Number.isSafeInteger(v)&&v>(values[i-1]??0)))
      throw Error('上位回復杖のMND強化設定が不正：'+id);
    profiles.set(id,values);
  }
  if(expected.size)throw Error('上位回復杖のMND強化設定が不足：'+[...expected].join(','));
}

// 地域マスターが追加する銘柄も同じ検証・性能表へ登録する。
export function registerIntroEquipmentRow(data,star,row){
  if(!data.introEquipmentTrial)return;
  const rows=new Map(data.introEquipmentTrial.rows);
  validateCohort(data,{version:INTRO_EQUIPMENT_V1,enabled:true,items:[row]},star,rows);
  data.introEquipmentTrial={...data.introEquipmentTrial,rows};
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

// 旧マスターには未公開の標準品がある。部位・種別だけを原型から継承し、
// 旧制作効果や非公開フラグを新しいドロップへ引き継がない。
function installUpperEquipment(data, packed) {
  const tiers = Array.from({length:5}, (_,i) => ({
    star:i+8, version:INTRO_EQUIPMENT_V1, enabled:true, items:[],
  }));
  const decor = [];
  const ids = new Set();
  for (const [star,id,name,template,slot,kind,weight,hands,base,fixed,element,brandWeight] of packed.items) {
    const armor = ['head','body','arm','cloak','accessory'].includes(slot);
    const definitions = armor ? data.armorEquipment.definitions : data.individualEquipment.definitions;
    const source = definitions.get(template);
    const existing = data.equipment.get(id);
    const type = source?.armorWeight ? source.armorWeight+':'+slot : source?.kind ?? slot;
    if (!tiers[star-8] || !name || !id || ids.has(id) || ![1,.5].includes(brandWeight)
        || source?.star!==star || source.slot!==slot || source.unique || kind!==type
        || (existing && (existing.unique || existing.star!==star || existing.slot!==slot
          || existing.kind!==source.kind || (existing.armorWeight??null)!==(source.armorWeight??null)))) {
      throw Error('上位装備の銘柄が不正：'+id);
    }
    ids.add(id);
    const def = {
      id,name,star,slot,kind:source.kind,armorWeight:source.armorWeight,itemLv:source.itemLv,
      source:'ドロップ',unique:false,commonBrandWeight:brandWeight,
      intrinsicEffects:fixed,addedElement:element,
      excludedCommonIds:[...Object.keys(fixed),...(element?['ELEMENT:'+element]:[])],
      ...(armor ? {
        armorCategory:source.armorCategory,armorStatus:'public',armorClassification:'generic',
        armorBaseStatsV1:Object.fromEntries(Object.entries(base).map(([k,v])=>[k.toUpperCase(),v])),
      } : {individualHands:hands??1,individualStatus:'public',individualDrop:true}),
    };
    definitions.set(id,def);
    data.equipment.set(id,def);
    if (slot==='cloak'||slot==='accessory') decor.push([id,star,slot,name,weight,base,fixed]);
    else tiers[star-8].items.push([id,slot,source.armorWeight??kind,weight,hands,base,fixed,element]);
  }
  for (const tier of tiers) {
    if (tier.items.length!==65 || decor.filter(([,star])=>star===tier.star).length!==19)
      throw Error('上位装備の銘柄数が不正：★'+tier.star);
  }
  return {tiers,decor};
}
