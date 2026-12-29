import { usesEquipmentWeight, weightLabel } from '../equipment-weight.js?v=gear12-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { equipmentEffectLine, equipmentJobList } from './equipment-effect-display.js?v=perf-step8-1';
import { gearDef, SLOT_LABEL, canEquip } from '../character.js?v=perf-step8-1';
import { weaponCategoryFeature } from '../individual-equipment.js?v=gear12-1';
import { equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';
import { equipmentEntries, equipmentPage, equipmentBaseRows, equipmentEffectRows, equipmentMetadata,
  equipmentProjection, rarityLabel } from '../equipment-picker-model.js?v=equipment-ui2-1';

const title = (data,gear) => gear ? gearDef(data,gear).name+(gear.enh ? ` +${gear.enh}`:'') : '未装備';
const icon = (data,gear) => gear ? equipmentIcon(gearDef(data,gear), data) ?? uiIcon('gear') : uiIcon('gear');
const amount = n => Number(n.toFixed(2));
export function equipmentEffectContent(data, row, hideLabel = false) {
  const fixed = row.group === '専用効果' || row.group === '固定相性';
  const prefix = fixed || row.group === '共通付与' ? '' : row.group + '：';
  const rating = row.rarity ? { id: row.rarity, label: rarityLabel(data, row.rarity) } : undefined;
  return equipmentEffectLine(row, { fixed, prefix, rating, hideLabel: hideLabel && !fixed });
}
function effectsList(data, rows) {
  return rows.length ? el('ul',{class:'equipment-effect-list'},rows.map(row=>el('li',{},equipmentEffectContent(data,row))))
    : el('p',{class:'small muted'},'付与効果なし');
}
function currentCard(data,member,gear,onUnequip,readOnly) {
  const rows=equipmentBaseRows(data,member,gear);
  return el('section',{class:'panel equipment-current','aria-label':'装備中の装備'},
    el('h3',{},'装備中'),el('div',{class:'equipment-gear-name'},icon(data,gear),el('strong',{},title(data,gear))),
    gear?[
      el('p',{class:'small'},equipmentMetadata(data,member,gear)),
      el('dl',{class:'equipment-base-facts'},rows.map(row=>el('div',{},el('dt',{},row.label),el('dd',{},row.value)))),
      effectsList(data, equipmentEffectRows(data,member,gear)),
      el('button',{type:'button',disabled:readOnly,onclick:onUnequip},'外して所持品へ'),
    ]:null);
}
function comparisonTable(rows,headings=['装備中','候補']) {
  return el('table',{class:'equipment-compare-table'},
    el('thead',{},el('tr',{},['項目',...headings].map(label=>el('th',{scope:'col'},label)))),
    el('tbody',{},rows.map(row=>el('tr',{},el('th',{scope:'row'},row.label),
      el('td',{},row.from),el('td',{class:row.tone||''},row.to,row.note?el('small',{class:'equipment-delta'},row.note):null)))));
}
function compareEffects(data,member,current,candidate) {
  const group = gear => {
    const map = new Map();
    for (const row of equipmentEffectRows(data,member,gear)) {
      if (!map.has(row.key)) map.set(row.key, []);
      map.get(row.key).push(row);
    }
    return map;
  };
  const left=group(current), right=group(candidate);
  const keys=[...new Set([...left.keys(),...right.keys()])];
  const cell=rows=>rows?rows.map(row=>equipmentEffectContent(data, row, true)):'なし';
  const total=rows=>rows?.reduce((n,row)=>n+row.value,0)||0;
  return keys.length ? comparisonTable(keys.map(key=>{
    const a=left.get(key),b=right.get(key),row=(a||b)[0];
    return {label:row.label,from:cell(a),to:cell(b),
      note:!a?'追加':!b?'失う効果':total(a)!==total(b)?'効果量が変化':'',tone:total(b)>total(a)?'gain':total(b)<total(a)?'loss':''};
  })) : el('p',{class:'muted small'},'付与効果なし');
}

export function equipmentPicker({data,game,member,slot,state,onEquip,onUnequip,readOnly=false}) {
  const root=el('section',{class:'equipment-picker-content'});
  const current=member.equip[slot], entries=equipmentEntries(data,game,member,slot);
  const results=el('div',{class:'equipment-results'});
  const grid=el('div',{class:'shop-grid storage-grid equipment-items',role:'group','aria-label':'所持品の装備一覧',tabindex:'-1'});
  const summary=el('p',{class:'small muted','aria-live':'polite'});
  const nav=el('nav',{class:'equipment-pagination','aria-label':'装備のページ'});
  const controls=el('div',{class:'equipment-filters'});
  const message=el('p',{class:'error',role:'status'});

  function openComparison(entry,source) {
    const gear=entry.gear;
    state.selected=gear.uid;
    for (const button of grid.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button===source));
    const check=canEquip(data,member,slot,gear);
    const projection=check.ok?equipmentProjection(data,member,slot,gear):null;
    const left=new Map(equipmentBaseRows(data,member,current).map(row=>[row.id,row]));
    const right=new Map(equipmentBaseRows(data,member,gear).map(row=>[row.id,row]));
    const baseRows=[...new Set([...left.keys(),...right.keys()])].map(id=>{
      const a=left.get(id),b=right.get(id),delta=amount((b?.value||0)-(a?.value||0));
      return {label:(a||b).label,from:a?.value??'—',to:b?.value??'—',
        note:delta?`${delta>0?'+':''}${delta}`:'変化なし',tone:delta>0?'gain':delta<0?'loss':''};
    });
    const scroll={x:window.scrollX,y:window.scrollY}, oldOverflow=document.documentElement.style.overflow;
    let restored=false;
    function restore() {
      if(restored)return; restored=true;
      document.documentElement.style.overflow=oldOverflow;
      dialog.remove();
      const focus=source.isConnected?source:document.querySelector('.equipment-items');
      focus?.focus({preventScroll:true});
      window.scrollTo({left:scroll.x,top:scroll.y,behavior:'instant'});
    }
    const close=()=>dialog.close();
    const error=el('p',{class:'error',role:'alert'});
    const dialog=el('dialog',{class:'equipment-compare-dialog','aria-labelledby':'equipment-compare-title',onclose:restore},
      el('header',{class:'equipment-dialog-header'},el('h2',{id:'equipment-compare-title'},'装備の比較'),
        el('button',{type:'button',autofocus:true,'aria-label':'比較を閉じる',onclick:close},'閉じる')),
      el('div',{class:'equipment-dialog-body'},
        comparisonTable([{label:SLOT_LABEL[slot],from:el('div',{},icon(data,current),el('strong',{},title(data,current))),
          to:el('div',{},icon(data,gear),el('strong',{},title(data,gear)))},
          {label:'種類・品質',from:equipmentMetadata(data,member,current),to:equipmentMetadata(data,member,gear)}]),
        el('h3',{},'装備そのものの性能'),
        el('p',{class:'small muted'},usesEquipmentWeight(member)?'強化込みの値':'強化込み・適性を除いた値'),
        baseRows.length?comparisonTable(baseRows):el('p',{class:'muted'},'付与効果を比較してください。'),
        el('h3',{},'専用効果・エンチャント・相性'),compareEffects(data,member,current,gear),
        entry.def.slot==='weapon'?el('p',{class:'small'},'候補の武器特性：'+weaponCategoryFeature(data,data.weaponTypes.get(entry.def.kind),member)):null,
        data.balance?.loot_refresh?.active === true ? equipmentJobList(data,entry.def,member) : null,
        el('h3',{},`${member.name}が装備した場合`),
        check.weight ? el('p',{class:check.ok?'small':'equipment-warning'},
          `変更後の装備重量：${weightLabel(check.weight)}`) : null,
        projection?[
          el('p',{class:'small muted'},usesEquipmentWeight(member)?'セット中のスキルを含みます。敵の防御・弱点は含みません。':'適性・セット中のスキルを含む。攻撃などの基礎値は敵の防御・弱点を含みません。'),
          projection.offhandRemoved?el('section',{class:'equipment-warning'},
            el('p',{},`サブ装備「${title(data,member.equip.offhand)}」も所持品に戻ります。以下はサブが外れた状態での比較です。`),
            el('strong',{},'サブ装備から失う効果'),effectsList(data, equipmentEffectRows(data,member,member.equip.offhand))):null,
          projection.rows.length?comparisonTable(projection.rows.map(row=>{
            const delta=amount(row.to-row.from);
            return {label:row.label,from:row.from+row.unit,to:row.to+row.unit,
              note:`${delta>0?'+':''}${delta}${row.unit==='%'?'ポイント':''}`,tone:delta>0?'gain':'loss'};
          }),['変更前','変更後']):el('p',{},'能力値の変化なし'),
          projection.skills.map(skill=>el('p',{class:skill.to?'equipment-warning':'gain'},
            `${skill.name}：${skill.from?'使用・発動不可':'有効'} → ${skill.to?'使用・発動不可（'+skill.to+'）':'有効'}`,
            skill.shieldBonusChange ? el('span',{class:'equipment-delta'},
              skill.shieldBonusChange > 0 ? '盾による軽減効果が上がる' : '盾による軽減効果が下がる') : null)),
        ]:el('p',{class:'equipment-warning'},check.reason),
        error),
      el('footer',{class:'equipment-dialog-actions'},
        el('button',{type:'button',class:'primary',disabled:readOnly||!check.ok,onclick:()=>{
          try { onEquip(gear.uid); dialog.close(); restore(); }
          catch(e) { error.textContent=e.message; }
        }},'この装備に替える'),
        el('button',{type:'button',onclick:close},'閉じる')));
    // body内に置き、仲間画面の再描画でもclose処理を完了させる。
    document.body.append(dialog);
    dialog.showModal();
    document.documentElement.style.overflow='hidden';
  }
  function drawPage(focus=false) {
    const p=equipmentPage(entries,state); state.page=p.page;
    summary.textContent=p.total?`全${entries.length}件 ／ 該当${p.total}件 ／ ${p.start+1}〜${p.start+p.entries.length}件を表示`:
      entries.length?'条件に合う装備がありません。':'この枠の所持装備がありません。';
    render(grid,p.entries.map(entry=>{
      const base=equipmentBaseRows(data,member,entry.gear);
      const button=el('button',{type:'button',class:'shop-slot','data-rarity':entry.rarity,'data-gear-uid':entry.gear.uid,
        'aria-pressed':String(state.selected===entry.gear.uid),'aria-haspopup':'dialog',
        'aria-label':`${title(data,entry.gear)}、${rarityLabel(data,entry.rarity)}、★${entry.def.star}`,
        title:rarityLabel(data,entry.rarity),onclick:()=>openComparison(entry,button)},
        el('span',{class:'shop-item-icon','aria-hidden':'true'},icon(data,entry.gear)),
        el('span',{class:'shop-slot-name'},title(data,entry.gear)),
        el('span',{class:'shop-slot-count rarity-star'},`★${entry.def.star}`),
        el('span',{class:'shop-slot-count'},base.map(row=>`${row.label} ${row.value}`).join(' ／ ')||`付与効果 ${equipmentEffectRows(data,member,entry.gear).length}件`),
        !entry.check.ok?el('span',{class:'equipment-unavailable'},entry.check.reason):null);
      return button;
    }));
    render(nav,
      el('button',{type:'button',disabled:p.page===0,'data-equipment-page':'first',onclick:()=>{state.page=0;drawPage(true);}},'最初'),
      el('button',{type:'button',disabled:p.page===0,'data-equipment-page':'prev',onclick:()=>{state.page--;drawPage(true);}},'前へ'),
      el('span',{},`${p.page+1} / ${p.pages}`),
      el('button',{type:'button',disabled:p.page+1===p.pages,'data-equipment-page':'next',onclick:()=>{state.page++;drawPage(true);}},'次へ'),
      el('button',{type:'button',disabled:p.page+1===p.pages,'data-equipment-page':'last',onclick:()=>{state.page=p.pages-1;drawPage(true);}},'最後'));
    if(focus)grid.focus({preventScroll:true});
  }
  function selectFilter(key,label,options) {
    const select=el('select',{'aria-label':label,onchange:()=>{state[key]=select.value;state.page=0;drawPage();}},
      options.map(([value,name])=>el('option',{value,selected:value===(state[key]||'')},name)));
    return el('label',{},label,select);
  }
  const types=[...new Map(entries.map(e=>[e.subtype,e.typeName])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ja'));
  if (state.type && !types.some(([id])=>id===state.type)) {
    const label=data.weaponTypes.get(state.type)?.name ?? data.shieldTypes?.get(state.type)?.name
      ?? data.armorWeights.get(state.type)?.name ?? state.type;
    types.push([state.type,label]);
  }
  state.sort ||= 'type';
  const stars = [...new Set(entries.map(e=>e.def.star).filter(Number.isFinite))].sort((a,b)=>a-b);
  if (state.star && !stars.some(n=>String(n)===String(state.star))) stars.push(Number(state.star));
  function drawControls() {
    render(controls,
    el('label',{class:'equipment-search'},'名前検索',el('input',{type:'search',value:state.query??'',
      'aria-label':'装備の名前検索',placeholder:'名前の一部を入力',
      oninput:e=>{state.query=e.target.value;state.page=0;drawPage();}})),
    selectFilter('star','装備の★',[['','すべて'],...stars.sort((a,b)=>a-b).map(n=>[String(n),'★'+n])]),
    selectFilter('type',slot==='weapon'?'武器種類':'装備種類',[['','すべて'],...types]),
    ['weapon','offhand'].includes(slot)?selectFilter('hands','持ち方',[['','すべて'],['1','片手'],['2','両手']]):null,
    selectFilter('rarity','レアリティ',[['','すべて'],...data.rarityTable.map(r=>[r.id,r.name]),['unique',rarityLabel(data, 'unique')]]),
    selectFilter('sort','並び替え',[['type','種類順'],['rarity','レアリティ順'],['star','★順'],['recent','入手順（新しい順）']]),
    el('label',{class:'equipment-unavailable-toggle'},el('input',{type:'checkbox',checked:!!state.showUnavailable,
      onchange:event=>{state.showUnavailable=event.target.checked;state.page=0;drawPage();}}),'装備不可も表示'),
    el('button',{type:'button',class:'equipment-reset',
      onclick:()=>{
        for(const key of ['query','star','type','hands','rarity','showUnavailable','selected']) delete state[key];
        state.page=0;drawControls();drawPage();
        controls.querySelector?.('.equipment-reset')?.focus({preventScroll:true});
      }},'絞り込み解除'));
  }
  drawControls();
  render(results,summary,grid,nav);
  render(root,el('h2',{},`${SLOT_LABEL[slot]}の装備`),currentCard(data,member,current,()=>{
    try { onUnequip(); } catch(e) {message.textContent=e.message;}
  },readOnly),message,el('h3',{},'所持品の装備'),controls,results);
  drawPage();
  return root;
}
