import { magicMaterialLabel,revealedUniqueMaterialSites } from './magic-material-disclosure.js';
import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { fixedGearView,fixedInventoryForSlot,compareFixedEquipment } from './fixed-equipment-bridge.js';
import { createTownStoneBridge,readTownStoneView } from './magic-stone-bridge.js';
import { magicStoneCatalog } from '../magic-stone-catalog.js';
import { magicStoneContext } from '../magic-stone-town.js';
import { FIXED_EQUIPMENT_SCHEMA } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { fixedGearDetails, fixedGearHeading, fixedDisplayName } from './fixed-gear-card.js';
const button=(label,onclick,disabled=false)=>el('button',{type:'button',onclick,disabled},label);
const matchesGear=(g,query='')=>g.name.includes(query)||fixedDisplayName(g.name).includes(query)||g.typeLabel.includes(query);
const quality=g=>fixedDisplayName(g.name)+' +'+g.quality+'（★'+g.star+'）';
const note=text=>el('p',{class:'small muted'},text);
const row=(label,content)=>el('label',{},label,content);
const select=(options,value,change,label)=>el('select',{class:'select','aria-label':label,onchange:e=>change(e.target.value)},options.map(([id,text])=>el('option',{value:id,selected:String(id)===String(value)},text)));
function listPage(root,rows,state,drawRow){
  const pages=Math.max(1,Math.ceil(rows.length/24));state.page=Math.min(Math.max(0,state.page??0),pages-1);
  const out=el('div',{class:'fixed-ui-page'},rows.slice(state.page*24,(state.page+1)*24).map(drawRow));
  return [note(rows.length+'件'),out,el('div',{},button('前へ',()=>{state.page--;root();},state.page===0),' '+(state.page+1)+' / '+pages+' ',button('次へ',()=>{state.page++;root();},state.page+1>=pages))];
}
function comparisonTable(rows) {
  if (!rows.length) return null;
  const changed = rows.filter(r => r.delta);
  const table = items => el('div', {class:'fg-scroll'}, el('table', {class:'fg-compare'},
    el('thead', {}, el('tr', {}, ['能力','現在','変更後','差'].map(v=>el('th',{},v)))),
    el('tbody', {}, items.map(r=>el('tr',{},el('th',{scope:'row'},r.label),el('td',{},r.from),
      el('td',{},r.to),el('td',{class:r.tone},r.delta))))));
  return [el('h4',{},'装備後の変化'), changed.length ? table(changed) : note('数値の変化はありません。'),
    changed.length < rows.length && el('details',{},el('summary',{},'変化しない能力も見る'),table(rows.filter(r=>!r.delta)))];
}
const pendingSessions=new WeakSet();
export async function confirmStoneOperation(session,data,type,fields,describe,refresh,onError=error=>alert(error.message)){
  if(pendingSessions.has(session))return false;pendingSessions.add(session);
  const bridge=createTownStoneBridge(session,data);
  try{
    const v=await bridge.prepare(type,fields);
    const uids=v.change?.returnUids??[];
    const state=readTownStoneView(session,data);
    const names=state.members.flatMap(m=>m.slots).filter(s=>uids.includes(s.uid)).map(s=>s.definition?.name??s.uid);
    if(!v.canConfirm)throw Error('必要な素材またはゴールドが不足しています。');
    if(!confirm(describe+(names.length?'\n所持品へ戻す魔石：'+names.join('、'):''))){bridge.cancel();return false;}
    await bridge.confirm(v,uids);
    refresh();
    return true;
  }catch(error){onError(error);return false;}finally{pendingSessions.delete(session);}
}
export function fixedPicker({data,game,member,slot,state,readOnly,onEquip,onUnequip}){
  const root=el('section',{class:'panel'}), options=fixedInventoryForSlot(data,game,member.id,slot).entries;
  const draw=()=>{
    const entries=options.filter(g=>matchesGear(g,state.query)).sort((a,b)=>b.star-a.star||b.quality-a.quality||a.uid-b.uid);
    const current=member.equip[slot]&&fixedGearView(data,member.equip[slot]);
    const selected=options.find(g=>g.uid===state.uid);
    const compare=selected&&compareFixedEquipment(data,game,member.id,slot,selected.uid);
    render(root,el('h3',{},'装備変更'),current ? el('details',{class:'fg-entry'},el('summary',{},'装備中',fixedGearHeading(current)),
        fixedGearDetails(data,current,{heading:false})) : note('未装備'),
      row('検索',el('input',{type:'search',value:state.query??'',onchange:e=>{state.query=e.target.value;state.page=0;draw();}})),
      ...listPage(draw,entries,state,g=>el('button',{type:'button',class:'fg-option',
        'aria-pressed':String(g.uid===state.uid),onclick:()=>{state.uid=g.uid;draw();}},
        fixedGearHeading(g),!g.available && el('span',{class:'fg-down'},g.reason))),
      selected?el('section',{class:'panel'},fixedGearDetails(data,selected),
        compare.reason?el('p',{class:'error'},compare.reason):null,
        comparisonTable(compare.rows),
        ...compare.gearReturns.map(r=>note('取り外す装備：'+quality(r))),...compare.stoneReturns.map(r=>note('返却する魔石：'+r.name)),
        button('装備する',()=>onEquip(selected.uid),readOnly||!selected.available)):null,
      current?button('装備を外す',onUnequip,readOnly):null);
  };draw();return root;
}
export function fixedStorageView(data,game,state,onProtect){
  const root=el('section',{class:'panel'});
  const draw=()=>{const gear=game.storage.gear.map(g=>fixedGearView(data,g)).filter(g=>matchesGear(g,state.query)).sort((a,b)=>b.star-a.star||b.quality-a.quality);
    render(root,row('装備検索',el('input',{type:'search',value:state.query??'',onchange:e=>{state.query=e.target.value;state.page=0;draw();}})),
      ...listPage(draw,gear,state,g=>el('details',{class:'fg-entry'},el('summary',{},fixedGearHeading(g)),fixedGearDetails(data,g,{heading:false}),
        onProtect?button(g.locked?'保護解除':'保護する',()=>onProtect(g.uid,!g.locked)):null)),
      el('h3',{},'素材'),Object.entries(game.storage.materials??{}).filter(([,n])=>n>0).map(([id,n])=>note((data.materials.get(id)?.name??id)+' ×'+n)),
      el('h3',{},'道具'),Object.entries(game.items??{}).filter(([,n])=>n>0).map(([id,n])=>note((data.items.get(id)?.name??id)+' ×'+n)));};
  draw();return root;
}
export function fixedCatalogView(data,game,state){
  const root=el('section',{class:'panel'}), known=new Set([...(game.catalog?.gear??[]),...game.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>g.id))]);
  const draw=()=>{const all=data.fixedEquipmentCatalog.models.filter(g=>g.star===Number(state.star??1));
    render(root,row('★',select(Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)]),state.star??1,v=>{state.star=v;state.page=0;draw();},'装備の★')),
      note(all.filter(g=>known.has(g.id)).length+' / '+all.length+' 入手済み'),
      ...listPage(draw,all,state,g=>{
        if(!known.has(g.id))return note('未入手');
        const versions=[0,1,2,3].map(quality=>fixedGearView(data,{id:g.id,uid:1,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA}));
        return el('details',{class:'fg-entry'},el('summary',{},fixedGearHeading(versions[0],{catalog:true})),
          fixedGearDetails(data,versions[0],{heading:false,versions}));
      }));};
  draw();return root;
}
export function magicStoneView(data,session,state,{catalogOnly=false,refresh=()=>{}}={}){
  const root=el('section',{class:'panel','aria-label':catalogOnly?'魔石図鑑':'魔石'}); const context=magicStoneContext(data,session.game);
  const draw=()=>{
    const stock=readTownStoneView(session,data),member=stock.members.find(m=>m.memberId===(state.member??stock.members[0]?.memberId))??stock.members[0];
    state.member=member?.memberId;const actual=session.game.party.find(m=>m.id===state.member);
    const command=(type,fields,label)=>confirmStoneOperation(session,data,type,fields,label,refresh);
    const items=magicStoneCatalog.unlockedItems(stock.star,context.knownRaces)
      .filter(i=>(i.name.includes(state.query??''))&&(!state.group||i.group===state.group));
    const recipeSection=i=>{const recipe=context.recipes?.get(i.itemId);
      return el('details',{},el('summary',{},i.name+' ／ '+i.value+' '+i.unit),note('容量 '+i.cost+' ／ 解禁★'+i.unlockStar),
        i.exclusive==='proc'&&note('正答した通常攻撃・対象の直接攻撃で追加付与。主対象に1行動1回まで。表示は耐性・ボス補正前。'+
          ({taunt:'単体攻撃を自分に引き付ける。',curse:'HP回復を防ぐ。',doom:'3巡で戦闘不能。ボスには無効。'}[i.target]??'')),
        !catalogOnly&&(recipe?recipe.options.map((option,index)=>{
          const enough=session.game.gold>=recipe.gold&&option.every(m=>(session.game.storage.materials[m.id]??0)>=m.qty);
          return el('div',{class:'panel'},note(recipe.gold+' G'),option.map(m=>note(magicMaterialLabel(data,session.game,m.id)+' '+(session.game.storage.materials[m.id]??0)+' / '+m.qty+revealedUniqueMaterialSites(data,session.game,m.id).map(site=>' ／ '+site.name+'・'+site.enemyName).join(''))),
            button('制作する',()=>command('craft',{itemId:i.itemId,recipeIndex:index,qty:1},i.name+'を1個制作しますか？'),!stock.editable||!enough));
        }):note('制作レシピ未登録')));};
    const free=member&&[0,1,2,3].find(i=>!member.slots.some(s=>s.slotIndex===i));
    render(root,el('h3',{},catalogOnly?'魔石図鑑':'魔石制作・装着'),
      !catalogOnly?[
        row('仲間',select(session.game.party.map(m=>[m.id,m.name]),state.member,v=>{state.member=v;draw();},'魔石の装着先')),
        note(actual?.name+' ／ 使用容量 '+member.usedKnownCapacity+' / '+member.capacity),
        el('h4',{},'装着中'),member.slots.map(s=>el('div',{},note(s.definition?.name??'不明な魔石'),
          button('解除する',()=>command('unequip',{uid:s.uid},'魔石を解除しますか？'),!stock.editable))),
        el('h4',{},'所持魔石'),stock.inventory.map(s=>el('div',{},note(s.definition.name+(s.definition.unlockStar>stock.star?'（★'+s.definition.unlockStar+'で装着可能）':'')),button('装着する',()=>command('equip',{uid:s.uid,memberId:state.member,slotIndex:free},actual.name+'に装着しますか？'),!stock.editable||s.definition.unlockStar>stock.star||free===undefined||(s.definition.group!=='all'&&s.definition.group!==member.weaponGroup)||member.usedKnownCapacity+s.definition.cost>member.capacity))),
        stock.members.filter(m=>m!==member).flatMap(m=>m.slots.map(s=>button((s.definition?.name??'不明な魔石')+'を移動',()=>command('transfer',{uid:s.uid,from:m.memberId,to:state.member,slotIndex:free},actual.name+'に移動しますか？'),!stock.editable||free===undefined)))
      ]:null,
      row('魔石検索',el('input',{type:'search',value:state.query??'',onchange:e=>{state.query=e.target.value;state.page=0;draw();}})),
      row('武器系統',select([['','すべて'],['all','共通'],...Object.entries(magicStoneCatalog.master.group_map).map(([id,g])=>[id,g.name])],state.group??'',v=>{state.group=v;state.page=0;draw();},'武器系統')),
      ...listPage(draw,items,state,recipeSection));
  };draw();return root;
}

import { sellGear, sellPrice } from '../town.js?v=perf-step8-1';
import { bulkSellQuote, bulkSellTargets, sellGearMany } from '../bulk-gear-selling.js?v=perf-step8-1';
import { dismantle, dismantleMany, bulkDismantleTargets, bulkDismantleYield, bulkDismantleText } from '../workshop.js?v=perf-step8-1';
export function fixedDisposalView(data,game,state,act,mode){
  const root=el('section',{class:'panel'}), destroying=mode==='dismantle';
  const draw=()=>{
    const filter={stars:state.star?[Number(state.star)]:Array.from({length:12},(_,i)=>i+1),qualities:state.quality!==undefined&&state.quality!==''?[Number(state.quality)]:[0,1,2,3]};
    const targets=destroying?bulkDismantleTargets(data,game,filter):bulkSellTargets(data,game,filter);
    const quote=destroying?bulkDismantleYield(data,targets):bulkSellQuote(data,targets);
    const summary=destroying?bulkDismantleText(quote,data):quote.total+' G';
    render(root,el('h3',{},destroying?'武器分解':'装備売却'),note('装備中・保護中は対象外。'+(destroying?'武器以外は道具屋で売却できます。':'')),
      row('★',select([['','すべて'],...Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)])],state.star??'',v=>{state.star=v;state.page=0;draw();},'処分対象★')),
      row('品質',select([['','すべて'],...[0,1,2,3].map(i=>[i,'+'+i])],state.quality??'',v=>{state.quality=v;state.page=0;draw();},'処分対象品質')),
      button('選択条件で一括'+(destroying?'分解':'売却')+'（'+targets.length+'個）',()=>{
        if(!confirm(targets.length+'個を処分しますか？\n'+summary))return;
        act(g=>destroying?dismantleMany(data,g,filter,{...quote,uids:targets.map(x=>x.uid)}):'売却：'+sellGearMany(data,g,filter,quote).total+' G');
      },targets.length===0),
      ...listPage(draw,targets,state,g=>{const v=fixedGearView(data,g);return el('div',{class:'fg-sale'},
          el('details',{class:'fg-entry'},el('summary',{},fixedGearHeading(v)),fixedGearDetails(data,v,{heading:false})),
          button(destroying?'分解':'売却',()=>{
        const q=destroying?bulkDismantleText(bulkDismantleYield(data,[g]),data):sellPrice(data,g)+' G';
        if(confirm(quality(v)+'を処分しますか？\n'+q))act(draft=>destroying?dismantle(data,draft,draft.storage.gear.find(x=>x.uid===g.uid)):'売却：'+sellGear(data,draft,g.uid)+' G');
      }));}));
  };draw();return root;
}
