// Single display projection of owned physical stones. Never change ownership here.
import { magicStoneCatalog as catalog } from '../magic-stone-catalog.js';
import { readMagicStoneState, validateMagicStoneLoadout } from '../magic-stone-state.js';

export function stoneOwnershipRows(game) {
  const rows=new Map(), names=new Map((game.party??[]).map(m=>[m.id,m.name]));
  for(const stone of readMagicStoneState(game).instances) {
    const row=rows.get(stone.itemId)??{key:stone.itemId,x:catalog.item(stone.itemId),count:0,loose:[],equipped:[]};
    const copy={...stone,definition:row.x,ownerName:names.get(stone.ownerMemberId)};
    (stone.ownerMemberId===null?row.loose:row.equipped).push(copy);
    row.count++;rows.set(stone.itemId,row);
  }
  return [...rows.values()];
}
export const ownershipText = row => '総所持 '+row.count+'個 ／ 未装着 '+row.loose.length+'個 ／ 装着中 '+row.equipped.length+'個';
export const ownerText = row => row.equipped.map(s=>s.ownerName??s.ownerMemberId).join('、');

function blocked(member,actual,stone,slotIndex,replaceUid) {
  if(slotIndex===undefined||slotIndex<0)return '装着枠が空いていません。装着中の魔石を選んで付け替えてください。';
  const retained=member.slots.filter(s=>s.uid!==replaceUid);
  if(retained.some(s=>!s.definition))return '不明な魔石を先に解除してください。';
  try {
    validateMagicStoneLoadout([...retained,{...stone,ownerMemberId:member.memberId,slotIndex}],
      {level:actual.lv,group:member.weaponGroup});
    return '';
  }catch(error){return error.message;}
}

// Each itemId has a single tile; physical instance identities remain selectable.
export function inventoryRows(stock,party,member,slotIndex,replaceUid=null) {
  const actual=party.find(m=>m.id===member.memberId);
  return stock.ownership.filter(r=>r.x).map(row=>{
    const self=row.equipped.filter(s=>s.ownerMemberId===member.memberId);
    const other=row.equipped.filter(s=>s.ownerMemberId!==member.memberId);
    const choices=[...row.loose.slice(0,1),...other];
    const reason=choices.length?blocked(member,actual,choices[0],slotIndex,replaceUid):'本人が装着中です。';
    return {...row,self,other,choices,reason,ok:!reason,status:reason?'装着不可':'装着可'};
  }).sort((a,b)=>Number(b.ok)-Number(a.ok)
    ||a.x.effectId.localeCompare(b.x.effectId)||a.x.group.localeCompare(b.x.group)||a.x.cost-b.x.cost);
}
export function filterInventoryRows(entries,state) {
  return entries.flatMap(row=>{
    if(state.rank&&row.x.rank!==state.rank)return [];
    if(state.group&&row.x.group!==state.group)return [];
    if(state.category&&catalog.effect(row.x.effectId).category!==state.category)return [];
    if(state.owner==='loose'&&!row.loose.length)return [];
    if(state.owner==='other'&&!row.other.length)return [];
    if(state.owner==='self'&&!row.self.length)return [];
    const choices=row.choices.filter(s=>state.owner==='loose'?s.ownerMemberId===null:
      state.owner==='other'?s.ownerMemberId!==null:state.owner==='self'?false:true);
    const reason=choices.length?row.reason:'本人が装着中です。';
    if(state.only&&reason)return [];
    return [{...row,choices,reason,ok:!reason,status:reason?'装着不可':'装着可'}];
  });
}
