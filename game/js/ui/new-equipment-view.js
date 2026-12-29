import { resistancePanel } from './gear-resistances.js?v=ally-grades-1';
import { magicMaterialLabel,revealedUniqueMaterialSites } from './magic-material-disclosure.js';
import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { fixedGearView,fixedInventoryForSlot,compareFixedEquipment,previewRemoval } from './fixed-equipment-bridge.js?v=ally-grades-1';
import { createTownStoneBridge,readTownStoneView } from './magic-stone-bridge.js?v=magic-stone-b6-1';
import { magicStoneCatalog, MAGIC_STONE_SLOTS } from '../magic-stone-catalog.js';
import { validateMagicStoneLoadout,readMagicStoneState } from '../magic-stone-state.js';
import { quoteMagicStoneCraft } from '../magic-stone-transactions.js';
import { materialIcon,spriteIcon } from './item-icons.js?v=magic-stone-b6-1';
import { magicStoneContext } from '../magic-stone-town.js';
import { FIXED_EQUIPMENT_SCHEMA } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { fixedDisplayName, fixedHandsLabel } from './fixed-gear-card.js?v=equipment-names-magic-1';
import { gearTile } from './fixed-gear-dialog.js?v=equipment-names-magic-1';
const button=(label,onclick,disabled=false)=>el('button',{type:'button',onclick,disabled},label);
const quality=g=>fixedDisplayName(g.name)+' +'+g.quality+'（★'+g.star+(fixedHandsLabel(g)?'・'+fixedHandsLabel(g):'')+'）';
const note=text=>el('p',{class:'small muted'},text);
const row=(label,content)=>el('label',{},label,content);
const select=(options,value,change,label)=>el('select',{class:'select','aria-label':label,onchange:e=>change(e.target.value)},options.map(([id,text])=>el('option',{value:id,selected:String(id)===String(value)},text)));
function listPage(root,rows,state,drawRow,grid=false){
  const pages=Math.max(1,Math.ceil(rows.length/24));state.page=Math.min(Math.max(0,state.page??0),pages-1);
  const out=el('div',{class:grid?'fixed-ui-page fg-grid':'fixed-ui-page'},rows.slice(state.page*24,(state.page+1)*24).map(drawRow));
  return [note(rows.length+'件'),out,!grid||pages>1 ? el('div',{class:grid?'fg-pages':null},button('前へ',()=>{state.page--;root();},state.page===0),' '+(state.page+1)+' / '+pages+' ',button('次へ',()=>{state.page++;root();},state.page+1>=pages)) : null];
}
const gearPage=(draw,rows,state,drawRow)=>listPage(draw,rows,state,drawRow,true);
function comparisonTable({rows,resistances},title='装備後の変化') {
  if (!rows.length) return null;
  const changed = rows.filter(r => r.delta || r.limit);
  const unchanged = rows.filter(r => !r.delta && !r.limit);
  const table = items => el('div', {class:'fg-scroll'}, el('table', {class:'fg-compare'},
    el('thead', {}, el('tr', {}, ['能力','現在','変更後','差'].map(v=>el('th',{},v)))),
    el('tbody', {}, items.map(r=>el('tr',{},el('th',{scope:'row'},r.label),el('td',{},r.from),
      el('td',{class:r.tone},r.to,r.limit && el('small',{class:'fg-limit'},r.limit)),el('td',{class:r.tone},r.delta))))));
  return [el('h4',{},title), changed.length ? table(changed) : note('基本能力の変化はありません。'),
    resistancePanel(resistances),
    unchanged.length > 0 && el('details',{},el('summary',{},'変化しない能力を見る'),table(unchanged))];
}
const pendingSessions=new WeakSet();
export async function confirmStoneOperation(session,data,type,fields,describe,refresh,onError=error=>alert(error.message),expectedQuoteToken=null){
  if(pendingSessions.has(session))return false;pendingSessions.add(session);
  const bridge=createTownStoneBridge(session,data);
  try{
    const v=await bridge.prepare(type,fields);
    if(expectedQuoteToken!==null&&v.quote?.quoteToken!==expectedQuoteToken)throw Error('見積内容が変わりました。画面を更新して確認し直してください。');
    const uids=v.change?.returnUids??[];
    const state=readTownStoneView(session,data);
    const names=state.members.flatMap(m=>m.slots).filter(s=>uids.includes(s.uid)).map(s=>s.definition?.name??s.uid);
    if(!v.canConfirm)throw Error('必要な素材またはゴールドが不足しています。');
    if(!confirm((typeof describe==='function'?describe(v.quote):describe)+(names.length?'\n所持品へ戻す魔石：'+names.join('、'):''))){bridge.cancel();return false;}
    await bridge.confirm(v,uids);
    refresh();
    return true;
  }catch(error){onError(error);return false;}finally{pendingSessions.delete(session);}
}
export function fixedPicker({data,game,member,slot,state,readOnly,onEquip,onUnequip}){
  const root=el('section',{class:'panel'}), options=fixedInventoryForSlot(data,game,member.id,slot).entries;
  const draw=()=>{
    const entries=[...options].sort((a,b)=>b.star-a.star||b.quality-a.quality||a.uid-b.uid);
    const current=member.equip[slot]&&fixedGearView(data,member.equip[slot]);
    const candidate = g => gearTile(data,g,{inspect:()=>{
      const compare=compareFixedEquipment(data,game,member.id,slot,g.uid);
      return {
        extra:[
          compare.reason && el('p',{class:'error'},compare.reason),
          slot==='offhand' && g.slot==='weapon' && note('サブ武器の速度・命中率・会心率の補正は加算されません。'),
          comparisonTable(compare),
          ...compare.gearReturns.map(r=>note('取り外す装備：'+quality(r))),
          ...compare.stoneReturns.map(r=>note('返却する魔石：'+r.name)),
        ],
        action:{label:'装備する',disabled:readOnly||!compare.candidate.available,run:()=>onEquip(g.uid)},
      };
    }});
    render(root,el('h3',{},'装備変更'),
      current ? [note('装備中'),gearTile(data,current,{current:true,inspect:()=>({
        extra:comparisonTable(previewRemoval(data,game,member.id,slot),'外した場合の変化'),
        action:{label:'装備を外す',disabled:readOnly,run:onUnequip},
      })})] : note('未装備'),
      ...gearPage(draw,entries,state,candidate));
  };draw();return root;
}
export function fixedStorageView(data,game,state,onProtect){
  const root=el('section',{class:'panel'});
  const draw=()=>{const gear=game.storage.gear.map(g=>fixedGearView(data,g)).sort((a,b)=>b.star-a.star||b.quality-a.quality);
    const materials=Object.entries(game.storage.materials??{}).filter(([,n])=>n>0);
    const retired=materials.filter(([id])=>!data.materials.has(id)&&/^(ms_imprint_|ms_unique_)/.test(id));
    const stones=new Map();
    for(const item of readMagicStoneState(game).instances.filter(stone=>stone.ownerMemberId===null)){
      const label=magicStoneCatalog.item(item.itemId)?.name??'未対応の魔石（装着不可）';
      stones.set(label,(stones.get(label)??0)+1);
    }
    render(root,
      ...gearPage(draw,gear,state,g=>gearTile(data,g,{inspect:()=>({
        action:onProtect && {label:g.locked?'保護解除':'保護する',run:()=>onProtect(g.uid,!g.locked)},
      })})),
      el('h3',{},'素材'),materials.filter(([id])=>!retired.some(([old])=>old===id)).map(([id,n])=>el('div',{class:'ms-owned-row'},materialIcon(data.materials.get(id),id),note((data.materials.get(id)?.name??'未対応の素材')+' ×'+n))),
      retired.length?el('div',{class:'ms-owned-row'},spriteIcon('material'),note('旧素材（新レシピ対象外・売却不可） '+retired.length+'種 ／ 合計 '+retired.reduce((sum,[,n])=>sum+n,0)+'個。所持数は保持しています。')):null,
      el('h3',{},'所持魔石'),[...stones].map(([name,n])=>el('div',{class:'ms-owned-row'},spriteIcon('equipment-magic-stone'),note(name+' ×'+n))),
      el('h3',{},'道具'),Object.entries(game.items??{}).filter(([,n])=>n>0).map(([id,n])=>note((data.items.get(id)?.name??id)+' ×'+n)));};
  draw();return root;
}
export function fixedCatalogView(data,game,state){
  const root=el('section',{class:'panel'}), known=new Set([...(game.catalog?.gear??[]),...game.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>g.id))]);
  const draw=()=>{const all=data.fixedEquipmentCatalog.models.filter(g=>g.star===Number(state.star??1));
    render(root,row('★',select(Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)]),state.star??1,v=>{state.star=v;state.page=0;draw();},'装備の★')),
      note(all.filter(g=>known.has(g.id)).length+' / '+all.length+' 入手済み'),
      ...gearPage(draw,all,state,g=>{
        if(!known.has(g.id))return el('span',{class:'fg-unknown'},'未入手');
        const version=quality=>fixedGearView(data,{id:g.id,uid:1,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
        return gearTile(data,version(0),{catalog:true,inspect:()=>({versions:[0,1,2,3].map(version)})});
      }));};
  draw();return root;
}
function materialRow(data,game,id,text) {
  const label=magicMaterialLabel(data,game,id);
  return el('li',{class:'ms-material-row'},materialIcon(data.materials.get(id),id),
    el('div',{},el('strong',{},label),el('span',{},text),
      revealedUniqueMaterialSites(data,game,id).map(site=>el('small',{},site.name+'・'+site.enemyName))));
}
function craftQuotePanel(data,game,quote) {
  return [note('制作可能数：'+quote.maxCraftable+'個（他の素材・Gも含む）'),
    note('必要G '+quote.gold.toLocaleString('ja-JP')+' ／ 所持G '+quote.goldOwned.toLocaleString('ja-JP')+' ／ 不足G '+Math.max(0,quote.gold-quote.goldOwned).toLocaleString('ja-JP')),
    el('h5',{},'必要素材'),el('ul',{class:'ms-material-list'},quote.materials.map(m=>materialRow(data,game,m.id,
      '必要 '+m.qty+' ／ 所持 '+m.owned+(m.ownedActual!==undefined&&m.ownedActual!==m.owned?'相当（現物 '+m.ownedActual+'）':'')+' ／ 不足 '+m.missing))),
    el('h5',{},'実際に消費する素材'),el('ul',{class:'ms-material-list'},quote.payments.map(m=>materialRow(data,game,m.id,'消費 '+m.qty+' ／ 所持 '+m.owned+' ／ 不足 '+m.missing))),
    quote.conversion&&note('下位原石を必要な分だけ優先使用します（3下級→1中級、5中級→1上級。無料）。')];
}
function craftRecipeDetails(data,session,context,item,recipe,stock,refresh) {
  const panel=el('div',{class:'ms-recipe-detail'});
  const quantity=el('input',{type:'number',min:1,max:1000,value:1,step:1,inputmode:'numeric','aria-label':'制作数',oninput:draw});
  const route=select(recipe.options.map((_,i)=>[i,i===0?'主材料':'代替材料 '+i]),0,draw,'制作経路');
  const body=el('div',{class:'ms-quote'});
  function draw(){
    const qty=Number(quantity.value),recipeIndex=Number(route.value);
    if(!Number.isInteger(qty)||qty<1||qty>1000){render(body,note('制作数は1〜1000個で指定してください。'));return;}
    try {
      const quote=quoteMagicStoneCraft(session.game,context,{itemId:item.itemId,recipeIndex,qty});
      render(body,craftQuotePanel(data,session.game,quote),button('制作する',()=>
        confirmStoneOperation(session,data,'craft',{itemId:item.itemId,recipeIndex,qty},q=>
          item.name+'を'+qty+'個制作しますか？\n必要G：'+q.gold+'\n'+q.payments.map(m=>magicMaterialLabel(data,session.game,m.id)+' ×'+m.qty).join('\n'),refresh,undefined,quote.quoteToken),
        !stock.editable||!quote.affordable));
    } catch(error){render(body,el('p',{class:'error'},error.message));}
  }
  panel.append(row('制作経路',route),row('制作数',quantity),body);draw();return panel;
}
function equipReason(member,actual,stone,free) {
  if(free===undefined)return '装着枠が空いていません。';
  if(member.hasUnknown)return '不明な魔石を先に解除してください。';
  if(!stone.definition)return '不明な魔石は装着できません。';
  if(stone.ownerMemberId===member.memberId)return 'すでに装着中です。';
  try {
    validateMagicStoneLoadout([...member.slots,{...stone,ownerMemberId:member.memberId,slotIndex:free}],{
      level:actual.lv,group:member.weaponGroup,
    });
    return '';
  } catch(error){return error.message;}
}
export function magicStoneView(data,session,state,{catalogOnly=false,refresh=()=>{}}={}){
  const root=el('section',{class:'panel','aria-label':catalogOnly?'魔石図鑑':'魔石'});
  const draw=()=>{
    const context=magicStoneContext(data,session.game),stock=readTownStoneView(session,data);
    const member=stock.members.find(m=>m.memberId===(state.member??stock.members[0]?.memberId))??stock.members[0];
    state.member=member?.memberId;const actual=session.game.party.find(m=>m.id===state.member);
    const command=(type,fields,label)=>confirmStoneOperation(session,data,type,fields,label,refresh);
    // 制作・装着は進行★や種族遭遇に依存しない。固有素材の未確認情報だけ表示側で隠す。
    const items=magicStoneCatalog.listItems().filter(i=>(!state.group||i.group===state.group)&&(!state.rank||i.rank===state.rank));
    const recipeSection=i=>{
      const recipe=context.recipes?.get(i.itemId),details=el('details',{class:'ms-recipe'},el('summary',{},
        spriteIcon('equipment-magic-stone'),el('span',{},i.name+' ／ '+i.value+' '+i.unit)),note('消費容量 '+i.cost),
        !catalogOnly&&i.cost>member.capacity&&note('制作可能でも、'+actual.name+'の現在の最大容量では装着できません。'),
        !catalogOnly&&i.cost<=member.capacity&&i.cost+member.usedKnownCapacity>member.capacity&&note('装着には現在の魔石の解除が必要です。'),
        i.exclusive==='proc'&&note('正答した通常攻撃・対象の直接攻撃で追加付与。主対象に1行動1回まで。表示は耐性・ボス補正前。'+
          ({taunt:'単体攻撃を自分に引き付ける。',curse:'HP回復を防ぐ。',doom:'3巡で戦闘不能。ボスには無効。'}[i.target]??'')));
      let opened=false;
      details.addEventListener('toggle',()=>{
        if(!details.open||opened)return;
        opened=true;
        if(!recipe){details.append(note('制作レシピ未登録'));return;}
        if(catalogOnly){
          details.append(note('制作費 '+recipe.gold.toLocaleString('ja-JP')+' G'),...recipe.options.map((option,index)=>
            el('div',{},el('h5',{},index===0?'主材料':'代替材料 '+index),
              el('ul',{class:'ms-material-list'},option.map(m=>materialRow(data,session.game,m.id,'必要 '+m.qty))))));
        }else details.append(craftRecipeDetails(data,session,context,i,recipe,stock,refresh));
      });
      return details;
    };
    const free=member&&Array.from({length:MAGIC_STONE_SLOTS},(_,i)=>i).find(i=>!member.slots.some(s=>s.slotIndex===i));
    const stoneRow=(s,from=null)=>{
      const reason=equipReason(member,actual,s,free), label=from?(s.definition?.name??'不明な魔石')+'を移動':'装着する';
      return el('div',{class:'ms-owned-row'},spriteIcon('equipment-magic-stone'),el('div',{},note(s.definition?.name??'不明な魔石'),
        note('消費容量 '+(s.definition?.cost??'不明')),reason&&note(reason),
        button(label,()=>command(from?'transfer':'equip',from?{uid:s.uid,from:from.memberId,to:state.member,slotIndex:free}:{uid:s.uid,memberId:state.member,slotIndex:free},actual.name+'に装着しますか？'),!stock.editable||!!reason)));
    };
    render(root,el('h3',{},catalogOnly?'魔石図鑑':'魔石制作・装着'),
      !catalogOnly?[
        row('仲間',select(session.game.party.map(m=>[m.id,m.name]),state.member,v=>{state.member=v;draw();},'魔石の装着先')),
        note(actual?.name+' ／ 使用容量 '+member.usedKnownCapacity+' / '+member.capacity),
        member.nextCapacityLevel!==null&&note('次の容量増加：Lv'+member.nextCapacityLevel),
        member.usedKnownCapacity>member.capacity&&el('p',{class:'error'},'容量を超えています。魔石を解除してください。'),
        note('制作条件と装着条件は別です。容量・主武器・重複条件を満たさない魔石でも制作できます。'),
        el('details',{class:'ms-recipe-help'},el('summary',{},'魔石の集め方・装着容量'),
          note('原石は踏破・賞金首の報酬、刻印石は戦闘・踏破、固有素材と触媒は対応する敵の討伐から入手します。判明した入手先は素材図鑑・ギルドで確認できます。'),
          note('下位原石は制作時に必要な分だけ自動変換します。下級3個→中級1個、中級5個→上級1個。'),
          note('本人のLv1・20・40・80・120で最大容量が1・2・3・4・5になります。下級は1、中級は2、上級は3容量を消費します。')),
        el('h4',{},'装着中'),member.slots.map(s=>el('div',{class:'ms-owned-row'},spriteIcon('equipment-magic-stone'),el('div',{},
          note(s.definition?.name??'不明な魔石'),note('消費容量 '+(s.definition?.cost??'不明')),
          button('解除する',()=>command('unequip',{uid:s.uid},'魔石を解除しますか？'),!stock.editable)))),
        el('h4',{},'所持魔石'),stock.inventory.map(s=>stoneRow(s)),
        stock.quarantined.length?note('未対応の魔石 '+stock.quarantined.length+'個（装着不可・所持数は保持）'):null,
        stock.members.filter(m=>m!==member).flatMap(m=>m.slots.map(s=>stoneRow(s,m)))
      ]:null,
      row('武器系統',select([['','すべて'],['all','共通'],...Object.entries(magicStoneCatalog.master.group_map).map(([id,g])=>[id,g.name])],state.group??'',v=>{state.group=v;state.page=0;draw();},'武器系統')),
      row('等級',select([['','すべて'],['low','下級'],['mid','中級'],['high','上級']],state.rank??'',v=>{state.rank=v;state.page=0;draw();},'魔石の等級')),
      ...listPage(draw,items,state,recipeSection));
  };draw();return root;
}

import { sellGear, sellPrice } from '../town.js?v=perf-step8-1';
import { bulkSellQuote, bulkSellTargets, sellGearMany } from '../bulk-gear-selling.js?v=perf-step8-1';
export function fixedDisposalView(data,game,state,act){
  const root=el('section',{class:'panel'});
  const draw=()=>{
    const filter={stars:state.star?[Number(state.star)]:Array.from({length:12},(_,i)=>i+1),qualities:state.quality!==undefined&&state.quality!==''?[Number(state.quality)]:[0,1,2,3]};
    const targets=bulkSellTargets(data,game,filter);
    const quote=bulkSellQuote(data,targets);
    const summary=quote.total+' G';
    render(root,el('h3',{},'装備売却'),note('武器・防具などを売却できます。装備中・保護中は対象外です。'),
      row('★',select([['','すべて'],...Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)])],state.star??'',v=>{state.star=v;state.page=0;draw();},'処分対象★')),
      row('品質',select([['','すべて'],...[0,1,2,3].map(i=>[i,'+'+i])],state.quality??'',v=>{state.quality=v;state.page=0;draw();},'処分対象品質')),
      button('選択条件で一括売却（'+targets.length+'個）',()=>{
        if(!confirm(targets.length+'個を売却しますか？\n'+summary))return;
        act(g=>'売却：'+sellGearMany(data,g,filter,quote).total+' G');
      },targets.length===0),
      ...gearPage(draw,targets,state,g=>{
        const v=fixedGearView(data,g);
        return gearTile(data,v,{inspect:()=>{
          const q=sellPrice(data,g)+' G';
          return {
            extra:el('p',{},'売却額：',q),
            action:{label:'売却',destructive:true,
              confirm:()=>confirm(quality(v)+'を売却しますか？\n'+q),
              run:()=>act(draft=>'売却：'+sellGear(data,draft,g.uid)+' G')},
          };
        }});
      }));
  };draw();return root;
}
