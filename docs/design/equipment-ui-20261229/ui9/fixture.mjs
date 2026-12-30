// Opt-in synthetic game for the non-public UI9 preview only. No GameSession,
// no storage access and no migration of a real save.
import {createNewGame,defaultPartySpecs} from '../../../../game/js/game-state.js';
import {FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../../../../game/js/fixed-equipment.js';
import {WEIGHT_C} from '../../../../game/js/equipment-weight.js';
import {magicStoneCatalog} from '../../../../game/js/magic-stone-catalog.js';

export function createUi9Fixture(data){
  const models=data.fixedEquipmentCatalog.models,game=createNewGame(data,defaultPartySpecs(data));
  game.storage.gear=[];
  const make=(model,q=0)=>makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,model.id,q);
  const one=filter=>models.find(m=>m.star===1&&filter(m));
  for(const [i,m] of game.party.entries()){
    m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;m.equipmentWeightGeneration=WEIGHT_C;
    m.lv=110;m.hp=1;m.mp=0;
    m.equip={weapon:make(one(row=>row.subtype==='sword'&&row.fixed.hands===1)),offhand:null,head:null,body:null,arm:null,cloak:null,accessory1:null,accessory2:null};
    if(i===0)m.equip.offhand=make(one(row=>row.category==='shield'&&row.subtype==='small_shield'));
  }
  // All fixed models, each quality, with real unique UIDs. No actual drop claims.
  for(const model of models)for(const quality of [0,1,2,3]){
    const gear=make(model,quality);
    if(model.category==='weapon'&&quality===3)gear.locked=true;
    game.storage.gear.push(gear);
  }
  // Two valid owned instances for the main-weapon return preview.
  const ids=['gem_blade_elem_fire_low','gem_all_support_mp_low'];
  if(ids.some(id=>!magicStoneCatalog.item(id)))throw Error('試作魔石が見つかりません。');
  game.magicStoneV1.instances=ids.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:game.party[0].id,slotIndex:i}));
  game.magicStoneV1.nextUid=3;
  return game;
}
