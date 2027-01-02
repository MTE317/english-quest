import { roundDisplay } from '../ui-number-format.js';
import { compareResistances } from './gear-resistances.js?v=collection-xp-d-1';
// The fixed-generation catalog and character engine
// are the only authority. No migration, minting, persistence, or live mutation.
import { FIXED_EQUIPMENT_SCHEMA,isFixedEquipmentGear,fixedEquipmentPerformance } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { fixedLoadout } from '../fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { SLOTS,SLOT_LABEL,STAT_LABEL,canEquip,equipFromStorage,unequip,computeStats,equipmentAttackPreview,scytheSpellPower,slotAcceptsGear } from '../character.js?v=collection-xp-d-1';
import { equipmentWeight } from '../equipment-weight.js?v=gear12-1';
import { assertMagicStoneState,incompatibleMagicStoneUids,readMagicStoneState } from '../magic-stone-state.js';
import { magicStoneCatalog } from '../magic-stone-catalog.js';

const SUBTYPE={light:'軽装',medium:'中装',heavy:'重装',small_shield:'小盾',shield:'盾',great_shield:'大盾',cloak:'マント',ring:'指輪',bracelet:'腕輪',necklace:'首飾り',charm:'護符'};
const slotLabels={...SLOT_LABEL,shield:'盾',accessory:'アクセサリー'};
const requiredCatalog=data=>{
  if(data.fixedEquipmentCatalog?.schema!==FIXED_EQUIPMENT_SCHEMA)throw Error('新装備マスターがありません。');
  return data.fixedEquipmentCatalog;
};
const checkedUid=uid=>Number.isSafeInteger(uid)&&uid>0;
const typeLabel=(data,p)=>data.weaponTypes?.get(p.subtype)?.name??SUBTYPE[p.subtype]??p.subtype;
const getMember=(game,id)=>{
  const m=game.party.find(m=>m.id===id);
  if(!m||m.equipmentSchema!==FIXED_EQUIPMENT_SCHEMA)throw Error('新装備世代の仲間だけを比較できます。');
  return m;
};
function assertUniqueUids(game) {
  const seen=new Set();
  for(const gear of [...game.storage.gear,...game.party.flatMap(m=>Object.values(m.equip??{}))]){
    if(!gear)continue;
    if(!checkedUid(gear.uid)||seen.has(gear.uid))throw Error('装備の現物UIDが不正または重複しています。');
    seen.add(gear.uid);
  }
}
export function fixedGearView(data,gear) {
  if(!checkedUid(gear?.uid))throw Error('装備の現物UIDが不正です。');
  const p=fixedEquipmentPerformance(requiredCatalog(data),gear);
  return {
    // UI selection id is a physical UID, never model ID or quality.
    id:gear.uid,uid:gear.uid,modelId:p.id,name:p.name,star:p.star,quality:p.quality,
    slot:p.slot,slotLabel:slotLabels[p.slot]??p.slot,type:p.subtype,typeLabel:typeLabel(data,p),
    category:p.category,...(p.noQuality?{noQuality:true}:{}),...(p.bossUnique?{bossUnique:true}:{}),series:p.series,requiredLevel:p.requiredLevel,locked:gear.locked===true,
    base:{...p.base},fixed:structuredClone(p.fixed),specialLines:fixedSpecialLines(p.fixed.special??{}),
  };
}
export function fixedInventoryForSlot(data,game,memberId,slot) {
  requiredCatalog(data);assertUniqueUids(game);
  const member=getMember(game,memberId);fixedLoadout(data,member);
  if(!SLOTS.includes(slot))throw Error('装備枠が不正です。');
  const entries=[],quarantine=[];
  for(const gear of game.storage.gear){
    // Overlapping model IDs do not turn legacy gear into quality +0.
    if(!isFixedEquipmentGear(gear)){quarantine.push({uid:gear.uid,reason:'旧装備'});continue;}
    let view;
    try{view=fixedGearView(data,gear);}catch{quarantine.push({uid:gear.uid,reason:'未対応装備'});continue;}
    if(!slotAcceptsGear(slot,{slot:view.slot}))continue;
    const check=canEquip(data,member,slot,gear);
    entries.push({...view,available:check.ok,reason:check.reason});
  }
  return {entries,quarantine};
}

const round=n=>Math.round(n*100)/100;
function comparisonRow(label,from,to,{unit='',higher=true,neutral=false}={}){
  if(!Number.isFinite(from)||!Number.isFinite(to))throw Error('比較能力値を確認できません：'+label);
  const format=unit==='%' ? roundDisplay : round;
  const a=format(from),b=format(to),delta=format(b-a);
  return {label,from:a+unit,to:b+unit,delta:delta===0?'':(delta>0?'+':'')+delta+unit,
    tone:neutral||delta===0?'':((delta>0)===higher?'gain':'loss')};
}
const mapRows=(data,label,a,b,name,options={})=>[...new Set([...Object.keys(a),...Object.keys(b)])]
  .filter(key=>(a[key]??0)!==0||(b[key]??0)!==0)
  .map(key=>comparisonRow(label+name(data,key),a[key]??0,b[key]??0,options));
const statName=(d,key)=>STAT_LABEL[key]??key;
function memberSnapshot(data,member){
  const load=fixedLoadout(data,member),stats=computeStats(data,member);
  const attack=equipmentAttackPreview(data,member,stats);
  const weight=equipmentWeight(data,member);
  if(!weight||!Number.isFinite(weight.total)||!Number.isFinite(weight.cap))throw Error('新装備の重量上限を確認できません。');
  return {stats,weight,load,attack:{normal:attack.normal,subNormal:attack.subNormal,spell:attack.spell,heal:attack.heal,
    scytheSpell:scytheSpellPower(data,member)}};
}

export function fixedSpecialLines(s) {
  const lines=[];
  if(s.direct_damage_add_pct!=null)lines.push((s.hp_lte_pct!=null?'HP '+s.hp_lte_pct+'% 以下で':'')+'自分から直接攻撃したときのダメージ +'+s.direct_damage_add_pct+'%（合算上限35%）');
  if(s.incoming_direct_damage_pct!=null)lines.push('直接攻撃で受けるダメージ '+(s.incoming_direct_damage_pct>0?'+':'')+s.incoming_direct_damage_pct+'%');
  if(s.end_round_hp_pct!=null||s.end_round_mp_flat!=null){
    const values=[s.end_round_hp_pct!=null?'最大HPの'+s.end_round_hp_pct+'%':null,s.end_round_mp_flat!=null?'MP '+s.end_round_mp_flat:null].filter(Boolean);
    lines.push('ラウンド終了時 '+values.join('・')+' 回復（戦闘中最大'+s.max_round_pulses_per_battle+'回）');
  }
  if(s.lethal_survival_hp!=null)lines.push('致死ダメージ時 HP '+s.lethal_survival_hp+' で生存（1遠征・1人につき最大'+s.max_per_expedition_per_member+'回'+(s.exclude_instant_death?'、即死を除く':'')+'）');
  return lines;
}

/** Compare on a private copy using the actual equipment transaction. Returns
 * are expected results only; future UI confirm must revalidate and save via
 * the official combined equipment/stone transaction, not apply this copy. */
export function compareFixedEquipment(data,game,memberId,slot,uid){
  requiredCatalog(data);assertUniqueUids(game);assertMagicStoneState(game);
  const member=getMember(game,memberId);
  if(!SLOTS.includes(slot))throw Error('装備枠が不正です。');
  const gear=game.storage.gear.find(g=>g.uid===uid);
  if(!gear||!isFixedEquipmentGear(gear))throw Error('新装備の所持品にその現物がありません。');
  const candidate=fixedGearView(data,gear),current=member.equip[slot]?fixedGearView(data,member.equip[slot]):null;
  const before=memberSnapshot(data,structuredClone(member)),check=canEquip(data,member,slot,gear);
  const result={current,candidate:{...candidate,available:check.ok,reason:check.reason},reason:check.reason,rows:[],gearReturns:[],stoneReturns:[],
    currentSpecials:before.load.specials.flatMap(s=>fixedSpecialLines(s)),candidateSpecials:[]};
  if(!check.ok)return result;

  const copy=structuredClone(game),next=getMember(copy,memberId);
  equipFromStorage(data,copy,next,slot,uid);
  const after=memberSnapshot(data,next);
  const returned=Object.entries(member.equip).filter(([key,g])=>g&&next.equip[key]?.uid!==g.uid);
  result.gearReturns=returned.map(([key,g])=>({equipSlot:key,...fixedGearView(data,g)}));
  if(slot==='weapon'){
    const group=magicStoneCatalog.weaponGroup(candidate.type);
    result.stoneReturns=incompatibleMagicStoneUids(game,member.id,group).map(uid=>{
      const s=readMagicStoneState(game).instances.find(s=>s.uid===uid);
      return {uid,name:magicStoneCatalog.item(s.itemId)?.name??'未対応の魔石'};
    });
  }
  result.rows=statRows(data,before,after);
  result.resistances=compareResistances(data,game,member,next);
  result.candidateSpecials=after.load.specials.flatMap(s=>fixedSpecialLines(s));
  return result;
}

export function previewRemoval(data,game,memberId,slot) {
  const member=getMember(game,memberId);
  const copy=structuredClone(game), next=getMember(copy,memberId);
  const before=memberSnapshot(data,next);
  unequip(data,copy,next,slot);
  return {rows:statRows(data,before,memberSnapshot(data,next)),
    resistances:compareResistances(data,game,member,next)};
}

function statRows(data,before,after){
  const a=before.stats,b=after.stats;
  const caps=data.balance.battle_formulas;
  const rate=(key,label,cap)=>{
    const row=comparisonRow(label,a[key]*100,b[key]*100,{unit:'%'});
    if(b[key]>=cap)row.limit='上限到達';
    return row;
  };
  return [
    ...Object.keys(STAT_LABEL).filter(k=>Number.isFinite(a[k])&&Number.isFinite(b[k])).map(k=>comparisonRow(STAT_LABEL[k],a[k],b[k])),
    comparisonRow('主武器威力',a.attack,b.attack),comparisonRow('サブ武器威力',a.offhandAttack,b.offhandAttack),
    rate('crit','会心率',caps.crit_cap), rate('evasion','回避率',caps.evasion_cap),
    rate('statusResist','基礎状態耐性率',caps.status_resist_cap),
    comparisonRow('重量',before.weight.total,after.weight.total,{higher:false}),
    comparisonRow('重量上限',before.weight.cap,after.weight.cap,{neutral:true}),
    ...[['normal','通常攻撃参考値'],['subNormal','サブ攻撃参考値'],['spell','魔法参考値'],['heal','回復参考値'],['scytheSpell','鎌術専用術力']].filter(([k])=>Number.isFinite(before.attack[k])&&Number.isFinite(after.attack[k])).map(([k,l])=>comparisonRow(l,before.attack[k],after.attack[k])),
    comparisonRow('命中率補正',before.load.hit,after.load.hit,{unit:'%'}),
    ...mapRows(data,'能力ペナルティ：',before.load.penalty,after.load.penalty,statName,{unit:'%'}),
  ];
}
