import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { SLOTS,SLOT_LABEL,gearDef } from '../character.js?v=perf-step8-1';
import { equippedMagicStones } from '../magic-stone-state.js';
import { magicStoneCatalog } from '../magic-stone-catalog.js';
import { setMagicStoneLock } from '../recommendation-transaction.js?v=auto-loadout-1';

export const AUTO_LOADOUT_MODES = Object.freeze([
  ['equipment','装備のみ','装着中の魔石はそのまま、所持している装備を選びます。'],
  ['stones','魔石のみ','武器・防具はそのまま、所持している魔石を選びます。'],
  ['both','装備と魔石','固定したものを残し、装備と魔石を組み合わせます。'],
]);

export function autoLoadoutControls({data,session,memberId,mode,onMode,disabled=false,onError=()=>{}}) {
  const member=()=>session.game.party.find(m=>m.id===memberId);
  const current=member();
  const summary=el('p',{class:'small muted auto-loadout-help'},
    AUTO_LOADOUT_MODES.find(([id])=>id===mode)?.[2]??AUTO_LOADOUT_MODES[0][2]);
  const select=el('select',{class:'select','aria-label':'おまかせ装備の変更対象',disabled,
    onchange:event=>{
      const next=event.target.value;
      onMode(next);
      summary.textContent=AUTO_LOADOUT_MODES.find(([id])=>id===next)?.[2]??'';
    }},
    AUTO_LOADOUT_MODES.map(([id,label])=>el('option',{value:id,selected:id===mode},label)));
  // Each checkbox only changes the user's explicit lock preference. It does not equip
  // or detach anything. Read the current game in each handler after successful saves.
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
  const stones=equippedMagicStones(session.game,memberId).map(stone=>{
    const def=magicStoneCatalog.item(stone.itemId);
    return checkbox((stone.slotIndex+1)+'枠：'+(def?.name??'不明な魔石'),
      (current.magicStoneLocks??[]).includes(stone.uid),
      locked=>setMagicStoneLock(session,memberId,stone.uid,locked));
  });
  return el('div',{class:'auto-loadout-controls'},
    el('label',{class:'auto-loadout-mode'},'変更対象',select),summary,
    el('p',{class:'small muted'},'現在の持ち物から選びます。ほかの仲間の装備・魔石は使わず、費用もかかりません。'),
    el('details',{class:'auto-loadout-locks'},el('summary',{},'変更しない装備・魔石を固定'),
      el('p',{class:'small muted'},'固定した枠・魔石はおまかせ装備で変更しません。'),
      el('h4',{},'装備枠'),el('div',{class:'auto-loadout-lock-grid'},slots),
      el('h4',{},'装着中の魔石'),stones.length?el('div',{class:'auto-loadout-lock-grid'},stones):el('p',{class:'small muted'},'装着中の魔石はありません。')));
}
