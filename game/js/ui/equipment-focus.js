import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { FOCUS_LABELS,focusSubtype,matchesDropFocus } from '../fixed-equipment-focus.js';
import { FIXED_CATEGORY_MULTIPLIERS,FIXED_PRECISE_MULTIPLIERS,FIXED_ARMOR_PART_MULTIPLIER } from '../fixed-equipment-drops.js?v=fixed-equipment-v1';

const categories={weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'アクセサリー'};
const parts={head:'頭',body:'胴',arm:'腕'};
const select=(label,current,values,change)=>el('select',{class:'select','aria-label':label,
  onchange:event=>change(event.target.value)},values.map(([value,name])=>el('option',{value,selected:value===current},name)));

// Both screens use the actual tier pool. Never expose individual undiscovered model names.
export function equipmentFocusView(data,star,state,onFilter){
  const rows=data.fixedEquipmentCatalog.atStar(star);
  const root=el('div',{class:onFilter?'equipment-focus':'ex-box equipment-focus'});
  const update=focus=>{
    state.equipmentFocus=focus;
    if(onFilter){state.page=0;onFilter();}
    else draw();
  };
  function draw(){
    if(state.equipmentFocus&&!rows.some(r=>matchesDropFocus(r,state.equipmentFocus)))state.equipmentFocus=null;
    const f=state.equipmentFocus,cat=f?.category??'';
    const main=select('装備の種類',cat,[['',onFilter?'全種類':'指定なし'],...Object.entries(categories)],
      category=>update(category?{mode:'category',category}:null));
    const targets=new Map();
    for(const row of rows){
      if(row.category!==cat)continue;
      const key=focusSubtype(row);
      const label=FOCUS_LABELS[key]??data.weaponTypes.get(key)?.name??key;
      targets.set(key,label);
      if(cat==='armor')targets.set(key+':'+row.slot,label+'・'+parts[row.slot]);
    }
    const detail=cat?select('装備の詳細',[f.subtype,f.slot].filter(Boolean).join(':'),
      [['',categories[cat]+'全般'],...targets],value=>{
        const [subtype,slot]=value.split(':');
        update(subtype?{mode:'precise',category:cat,subtype,...(slot?{slot}:{})}:{mode:'category',category:cat});
      }):null;
    const multiplier=!f?1:f.mode==='category'?FIXED_CATEGORY_MULTIPLIERS[cat]:
      f.slot?FIXED_ARMOR_PART_MULTIPLIER:FIXED_PRECISE_MULTIPLIERS[cat];
    render(root,el('strong',{},onFilter?'種類で絞り込む':'装備ドロップの絞り込み'),main,detail,
      !onFilter&&f?el('small',{class:'muted'},'対象の抽選の重み ×'+multiplier+' ・出発後は変更できません'):null);
  }
  draw();
  return root;
}
