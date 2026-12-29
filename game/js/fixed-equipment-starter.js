import { FIXED_EQUIPMENT_SCHEMA, mintFixedEquipmentBatch } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedEquipmentRun, assertFixedParty } from './fixed-equipment-acquisition.js';
import { equipmentWeight } from './equipment-weight.js?v=gear12-1';
import { maxHp,maxMp } from './character.js?v=perf-step8-1';

// Explicit new-game-only staging. A3 assumed one main weapon and one body plus
// ordinary shield for one-handed starters, not a full set. Knight uses spear.
export function issueFixedStartingEquipment(data,game) {
  if(fixedEquipmentRun(game)||game.party.some(m=>m.lv!==1)||game.storage.gear.length)
    throw Error('固定装備の初期配布は新規作成時のみです。');
  const catalog=data.fixedEquipmentCatalog;
  if(catalog?.schema!==FIXED_EQUIPMENT_SCHEMA||!data.fixedEquipmentHpMp)throw Error('固定装備のマスターが未読込です。');
  const plans=game.party.map(m=>{
    const job=data.jobsById.get(m.job);
    if(job?.tier!=='base')throw Error('初期ジョブのみ選択できます。');
    const kind=m.job==='knight'?'spear':job.startWeapon;
    const weapon=catalog.atStar(1).filter(r=>r.category==='weapon'&&r.subtype===kind).sort((a,b)=>a.fixed.hands-b.fixed.hands)[0];
    const body=catalog.get(job.startArmorWeight+'_body_s1');
    if(!weapon||!body)throw Error('固定初期装備が不正です：'+m.job);
    const slots={weapon,body};
    if(weapon.fixed.hands===1)slots.offhand=catalog.get('shield_s1');
    const equip=Object.fromEntries(Object.entries(slots).map(([slot,r],i)=>[slot,{id:r.id,quality:0,uid:i+1,equipmentSchema:FIXED_EQUIPMENT_SCHEMA}]));
    const preview={...m,equipmentSchema:FIXED_EQUIPMENT_SCHEMA,equip};
    const weight=equipmentWeight(data,preview);
    if(!weight?.ok)throw Error('固定初期装備の重量が不正です：'+m.job);
    return {m,slots};
  });
  const minted=mintFixedEquipmentBatch(catalog,game,plans.flatMap(({slots})=>Object.values(slots).map(r=>({id:r.id,quality:0}))));
  let index=0;
  for(const {m,slots} of plans){
    m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;
    m.equip=Object.fromEntries(Object.keys(m.equip).map(s=>[s,null]));
    for(const slot of Object.keys(slots))m.equip[slot]=minted[index++];
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  game.fixedEquipmentSchema=FIXED_EQUIPMENT_SCHEMA;
  game.notices=['初期装備を身につけています。技能画面でAPを使って技能を修得し、戦いで新しい装備を集めましょう。'];
  assertFixedParty(data,game);
  return game;
}
