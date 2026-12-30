import {loadGameData} from '../../../../game/js/gamedata.js';
import {el,render} from '../../../../game/js/dom.js';
import {SLOTS,SLOT_LABEL} from '../../../../game/js/character.js';
import {weaponIcon} from '../../../../game/js/ui/weapon-icons.js';
import {armorIcon} from '../../../../game/js/ui/equipment-icons.js';
import {qualityEquipmentView,qualityComparisonView} from '../ui2/equipment-quality-view.mjs';
import {fixedGearView,fixedInventoryForSlot,compareFixedEquipment,fixedSpecialLines} from './fixed-equipment-bridge.mjs';
import {createUi9Fixture} from './fixture.mjs';

const controls=document.querySelector('#controls'),view=document.querySelector('#view'),message=document.querySelector('#message');
try{
  const data=await loadGameData({includeFixedEquipmentCatalog:true}),game=createUi9Fixture(data);
  let memberId=game.party[0].id,slot='weapon',state={};
  const icon=item=>item.category==='weapon'?weaponIcon(item.type,item.fixed.hands):armorIcon(item.slot,item.type,item.type);
  const lines=(title,items)=>items.length?el('section',{class:'panel ui9-details'},el('h3',{},title),el('ul',{},items.map(t=>el('li',{},t)))):null;
  const labelFor=(item)=>item.name+' ★'+item.star+' +'+item.quality+(item.locked?'（保護中）':'');
  function draw(){
    message.textContent='';
    const member=game.party.find(m=>m.id===memberId);
    render(controls,el('div',{class:'panel ui9-targets'},
      el('label',{},'仲間',el('select',{'aria-label':'仲間',onchange:e=>{memberId=e.target.value;state={};draw();}},game.party.map(m=>el('option',{value:m.id,selected:m.id===memberId},m.name+' ／ '+(data.jobsById.get(m.job)?.name??m.job))))),
      el('label',{},'比較する枠',el('select',{'aria-label':'比較する枠',onchange:e=>{slot=e.target.value;state={};draw();}},SLOTS.map(s=>el('option',{value:s,selected:s===slot},SLOT_LABEL[s])))),
      el('label',{},'検証レベル',el('select',{'aria-label':'検証レベル',onchange:e=>{member.lv=Number(e.target.value);state={};draw();}},[1,10,50,110].map(lv=>el('option',{value:lv,selected:member.lv===lv},'Lv'+lv)))),
      el('p',{class:'small muted'},'装備中：'+(member.equip[slot]?labelFor(fixedGearView(data,member.equip[slot])):'未装備'))));
    const {entries,quarantine}=fixedInventoryForSlot(data,game,memberId,slot),comparison=el('div',{class:'ui9-compare','aria-live':'polite'});
    const select=uid=>{
      try{
        const p=compareFixedEquipment(data,game,memberId,slot,uid);
        const c=p.candidate;
        const native=c.fixed.native_element?.split('|').map(id=>data.elements.get(id)?.name??id).join('／');
        const intrinsic=[ c.fixed.series_name,'重量 '+c.fixed.weight,
          ...(c.fixed.hands?['持ち方 '+c.fixed.hands+'手','固有属性 '+native]:[]),
          ...Object.entries(c.base).map(([key,value])=>({weapon:'武器威力',spell:'術力',scytheSpell:'鎌術専用術力'}[key]??key.toUpperCase())+' '+value),
          ...fixedSpecialLines(c.fixed.special??{}) ].filter(Boolean);
        render(comparison,lines('候補の固定性能',intrinsic),
          qualityComparisonView({current:p.current,candidate:c,rows:p.rows,returns:p.stoneReturns,reason:p.reason,readOnly:true}),
          lines('交換時に所持品へ戻る装備',p.gearReturns.map(g=>SLOT_LABEL[g.equipSlot]+'：'+labelFor(g))),
          lines('現在の特殊効果',p.currentSpecials),lines('交換後の特殊効果',p.candidateSpecials),
          p.rows.length?el('p',{class:'small muted'},'攻撃・魔法・回復は対象や乱数を含まない参考値です。魔石の戦闘効果は含みません。'):null);
      }catch(e){message.textContent=e.message;render(comparison);}
    };
    render(view,quarantine.length?el('p',{class:'small muted'},'比較対象外 '+quarantine.length+'個'):null,
      qualityEquipmentView({entries,state,icon,onSelect:select}),comparison);
  }
  draw();
}catch(e){message.textContent=e.message;}
