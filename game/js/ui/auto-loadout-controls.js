import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { SLOTS,SLOT_LABEL,gearDef } from '../character.js?v=enemy-redesign-runtime-1';

export function autoLoadoutControls({data,session,memberId,disabled=false,onError=()=>{}}) {
  const current=session.game.party.find(m=>m.id===memberId);
  const checkbox=(label,checked,change)=>el('label',{class:'auto-loadout-lock'},
    el('input',{type:'checkbox',checked,disabled,onchange:event=>{
      const prior=!event.target.checked;
      try{change(event.target.checked);onError('');}
      catch(error){event.target.checked=prior;onError(error.message);}
    }}),el('span',{},label));
  const slots=SLOTS.map(slot=>checkbox(
    SLOT_LABEL[slot]+'：'+(current.equip[slot]?gearDef(data,current.equip[slot]).name:'未装備'),
    !!current.equipmentLocks?.[slot],
    locked=>session.transactTown(game=>{
      const m=game.party.find(p=>p.id===memberId);
      if(!m)throw Error('固定する仲間が見つかりません。');
      const locks={...(m.equipmentLocks??{})};
      if(locked)locks[slot]=true;else delete locks[slot];
      m.equipmentLocks=locks;
    })));
  const count=SLOTS.filter(slot=>current.equipmentLocks?.[slot]).length;
  const label=n=>n?'装備の固定（'+n+'枠）':'装備を固定する';
  const summary=el('summary',{},label(count));
  return el('details',{class:'auto-loadout-locks',
    onchange:event=>{
      const checked=event.currentTarget.querySelectorAll('input:checked').length;
      summary.textContent=label(checked);
    }},
    summary,el('div',{class:'auto-loadout-lock-grid'},slots));
}
