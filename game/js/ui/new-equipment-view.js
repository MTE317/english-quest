import { targetMaterialRequirements } from '../crafting-recipes-v1.js';
import { equipmentFocusView } from './equipment-focus.js';
import { matchesDropFocus } from '../fixed-equipment-focus.js';
import { stoneEffectText } from './stone-effect-text.js';
import { magicStoneIcon } from './magic-stone-icon.js';
import { resistancePanel } from './gear-resistances.js?v=collection-xp-d-1';
import { magicMaterialPresentation } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { fixedGearView,fixedInventoryForSlot,compareFixedEquipment,previewRemoval } from './fixed-equipment-bridge.js?v=collection-xp-d-1';
import { createTownStoneBridge,readTownStoneView } from './magic-stone-bridge.js?v=collection-xp-d-1';
import { magicStoneCatalog } from '../magic-stone-catalog.js';
import { stoneOwnershipRows, ownershipText, ownerText } from './stone-inventory-model.js';
import { itemIcon,materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { magicStoneContext } from '../magic-stone-town.js?v=collection-xp-d-1';
import { magicStoneRecipeUnlocked } from '../magic-stone-unlocks.js';
import { FIXED_EQUIPMENT_SCHEMA } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { fixedDisplayName, fixedHandsLabel } from './fixed-gear-card.js?v=equipment-names-magic-1';
import { gearTile } from './fixed-gear-dialog.js?v=equipment-names-magic-1';
import { storagePage } from '../storage-list.js?v=equipment-ui2-1';
const button=(label,onclick,disabled=false)=>el('button',{type:'button',onclick,disabled},label);
const quality=g=>fixedDisplayName(g.name)+(g.noQuality||g.bossUnique?'':' +'+g.quality)+'（★'+g.star+(fixedHandsLabel(g)?'・'+fixedHandsLabel(g):'')+'）';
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
export async function confirmStoneOperation(session,data,type,fields,describe,refresh,onError=error=>alert(error.message),expectedQuoteToken=null,ask=confirm){
  if(pendingSessions.has(session))return false;pendingSessions.add(session);
  const bridge=createTownStoneBridge(session,data);
  try{
    const v=await bridge.prepare(type,fields);
    if(expectedQuoteToken!==null&&v.quote?.quoteToken!==expectedQuoteToken)throw Error('見積内容が変わりました。画面を更新して確認し直してください。');
    const uids=v.change?.returnUids??[];
    const state=readTownStoneView(session,data);
    const names=state.members.flatMap(m=>m.slots).filter(s=>uids.includes(s.uid)).map(s=>s.definition?.name??s.uid);
    if(!v.canConfirm)throw Error('必要な素材またはゴールドが不足しています。');
    if(!await ask((typeof describe==='function'?describe(v.quote):describe)+(names.length?'\n所持品へ戻す魔石：'+names.join('、'):''))){bridge.cancel();return false;}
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
const inventoryTabs = [['gear','武具'],['materials','素材'],['items','道具']];
const materialCategories = [['','すべて'],['core','原石'],['imprint','刻印石'],['unique','固有素材'],['other','その他']];
const craftingMaterialCategories=[...materialCategories.slice(0,-1),['craft-common','通常素材'],['craft-rare','レア素材'],['legend','レジェンド素材'],['other','その他']];
const materialCategoryOptions=data=>data.craftingNoQualityV1===true?craftingMaterialCategories:materialCategories;
const itemCategories = [['','すべて'],['consumable','消耗品'],['jewel','宝珠']];
const gearCategories = [['','全装備'],['weapon','武器'],['armor','防具'],['accessory','装飾品'],['stone','魔石']];

function materialCategory(id,data) {
  if(data.craftingNoQualityV1===true){
    if(id.startsWith('craft_common_'))return 'craft-common';
    if(id.startsWith('craft_rare_'))return 'craft-rare';
    if(data.legendSource?.(id))return 'legend';
  }
  if (id.startsWith('ms_core_')) return 'core';
  if (/^(ms_imprint_|imprint_stone_)/.test(id)) return 'imprint';
  if (id.startsWith('ms_unique_')) return 'unique';
  return 'other';
}

// Display-only projection. Jewels live in storage.materials but belong to the
// tools tab; all owned magic stones belong to the equipment tab.
export function fixedStockRows(data,game) {
  const materials=[],items=[],stones=[];
  const materialStock=game.storage.materials??{};
  const target=targetMaterialRequirements(data,game);
  const addMaterial=(id,def)=>{
    const count=materialStock[id];
    if (!(count>0)) return;
    if (!def) throw Error('現行マスターにない素材です。セーブ管理から初期化してください。');
    const jewel=id.startsWith('adventure_jewel_');
    const category=jewel?'jewel':materialCategory(id,data);
    const label=materialCategoryOptions(data).find(([key])=>key===category)?.[1]??'素材';
    const description=def?.description??(def?(category==='other'?'素材':label+'・魔石制作に使用'):'未対応の素材');
    (jewel?items:materials).push({id:'material:'+id,name:def?.name??'未対応の素材',count,category,
      icon:()=>materialIcon(def,id),description:jewel?(def?.description??'冒険追加効果に使用'):description,...((target[id]||data.craftingNoQualityV1===true&&['unique','legend'].includes(category))?{extra:[target[id]&&'制作目標：'+target[id]+'個必要',data.craftingNoQualityV1===true&&category==='unique'&&data.equipmentCraftMaterialIdsV1?.has(id)&&'装備・魔石制作で共有',data.craftingNoQualityV1===true&&category==='legend'&&'売却・戦利品探索の支払い対象外'].filter(Boolean)}:{})});
  };
  // Stable master order rather than the order in which items were collected.
  for (const [id,def] of data.materials) addMaterial(id,def);
  for (const id of Object.keys(materialStock).filter(id=>!data.materials.has(id)).sort()) addMaterial(id,null);
  const categories=new Map(materialCategoryOptions(data).map(([key],index)=>[key,index]));
  materials.sort((a,b)=>categories.get(a.category)-categories.get(b.category));
  const toolStock=game.items??{};
  const consumables=[];
  const addItem=(id,def)=>{
    const count=toolStock[id];
    if (count>0) consumables.push({id:'item:'+id,name:def?.name??id,count,category:'consumable',
      icon:()=>itemIcon(def),description:def?.description??'未対応の道具'});
  };
  for (const [id,def] of data.items) addItem(id,def);
  for (const id of Object.keys(toolStock).filter(id=>!data.items.has(id)).sort()) addItem(id,null);
  for(const row of stoneOwnershipRows(game).sort((a,b)=>a.key.localeCompare(b.key))){
    const def=row.x,id=row.key;
    const effects=def?stoneEffectText(def):['未対応の魔石（装着不可）'];
    stones.push({id:'stone:'+id,name:def?.name??'未対応の魔石',count:row.count,category:'stone',icon:()=>magicStoneIcon(def),
      description:effects[0],extra:[def&&'消費容量 '+def.cost,effects[1],ownershipText(row),
        row.equipped.length&&'装着中：'+ownerText(row)].filter(Boolean)});
  }
  return {materials,items:[...consumables,...items],stones};
}

function stockGrid(rows,state,draw) {
  const page=storagePage(rows,state.page??0);
  state.page=page.page;
  if (!page.entries.length) {
    delete state.selected;
    return note('この種類の所持品はありません。');
  }
  const detail=el('section',{class:'shop-detail inventory-detail','aria-label':'所持品の詳細','aria-live':'polite'});
  const tiles=new Map();
  function choose(entry) {
    tiles.get(state.selected)?.setAttribute('aria-pressed','false');
    state.selected=entry.id;
    tiles.get(entry.id)?.setAttribute('aria-pressed','true');
    render(detail,el('header',{},el('span',{class:'shop-item-icon'},entry.icon()),el('h2',{},entry.name)),
      el('p',{class:'shop-description'},entry.description),
      (entry.extra??[]).map(text=>note(text)),el('p',{},'所持数：'+entry.count+'個'));
  }
  const grid=el('div',{class:'inventory-icon-grid shop-grid',role:'group','aria-label':'所持品一覧'},
    page.entries.map(entry=>{
      const tile=el('button',{type:'button',class:'shop-slot inventory-icon-tile','aria-label':entry.name+'、所持'+entry.count+'個',
        'aria-pressed':'false','data-stock-id':entry.id,title:entry.name,onclick:()=>choose(entry)},
        el('span',{class:'shop-item-icon'},entry.icon()),el('span',{class:'inventory-quantity'},'×'+entry.count));
      tiles.set(entry.id,tile);return tile;
    }));
  choose(page.entries.find(entry=>entry.id===state.selected)??page.entries[0]);
  const move=step=>{state.page+=step;delete state.selected;draw();};
  return [note(rows.length+'種類'),grid,detail,page.pages>1&&el('nav',{class:'storage-pagination','aria-label':'所持品ページ'},
    button('前へ',()=>move(-1),page.page===0),el('span',{},(page.page+1)+' / '+page.pages),button('次へ',()=>move(1),page.page+1>=page.pages))];
}

export function fixedStorageView(data,game,state,onProtect){
  const root=el('section',{class:'panel inventory-tabs-view','aria-label':'所持品'});
  state.inventoryViews??={};
  const stock=fixedStockRows(data,game);
  const gear=game.storage.gear.map(g=>fixedGearView(data,g)).sort((a,b)=>b.star-a.star||b.quality-a.quality||a.uid-b.uid);
  const draw=()=>{
    const tab=inventoryTabs.some(([id])=>id===state.inventoryTab)?state.inventoryTab:'gear';
    state.inventoryTab=tab;
    const view=state.inventoryViews[tab]??={};
    const entries=tab==='materials'?stock.materials:stock.items;
    const options=tab==='gear'?gearCategories:(tab==='materials'?materialCategoryOptions(data):itemCategories)
      .filter(([id])=>!['other','retired'].includes(id)||entries.some(entry=>entry.category===id));
    if (!options.some(([id])=>id===view.category)) view.category='';
    const tabs=el('div',{class:'district-switch storage-tabs',role:'group','aria-label':'所持品の種類'},
      inventoryTabs.map(([id,label])=>el('button',{type:'button','data-storage-tab':id,'aria-pressed':String(tab===id),
        onclick:()=>{state.inventoryTab=id;draw();root.querySelector?.('[data-storage-tab="'+id+'"]')?.focus({preventScroll:true});}},label)));
    const filter=el('div',{class:'inventory-filter',role:'group','aria-label':'分類'},
      options.map(([id,label])=>el('button',{type:'button','data-storage-category':id,'aria-pressed':String(view.category===id),
        onclick:()=>{view.category=id;view.page=0;delete view.selected;draw();root.querySelector?.('[data-storage-category="'+id+'"]')?.focus({preventScroll:true});}},label)));
    let body;
    if (tab==='gear' && view.category!=='stone') {
      const visibleGear=gear.filter(g=>!view.category||(view.category==='armor'? !['weapon','accessory'].includes(g.slot):g.slot===view.category));
      const gearBody=visibleGear.length?gearPage(draw,visibleGear,view,g=>gearTile(data,g,{inspect:()=>({
        action:onProtect&&{label:g.locked?'保護解除':'保護する',run:()=>onProtect(g.uid,!g.locked)},
      })})):note('この種類の所持品はありません。');
      // All equipment includes stones; keep its pagination independent of gear and the dedicated filter.
      body=view.category?gearBody:[
        el('h4',{},'武具'),gearBody,el('h4',{},'魔石'),stockGrid(stock.stones,view.allStones??={},draw)
      ];
    } else {
      const rows=tab==='gear'?stock.stones:entries.filter(entry=>!view.category||entry.category===view.category);
      body=stockGrid(rows,view,draw);
    }
    render(root,tabs,filter,body);
  };
  draw();return root;
}
export function fixedCatalogView(data,game,state){
  const root=el('section',{class:'panel'}), known=new Set(game.catalog?.gear??[]);
  const draw=()=>{
    const star=Number(state.star??1);
    const filter=equipmentFocusView(data,star,state,draw);
    const all=[...data.fixedEquipmentCatalog.atStar(star),...data.fixedEquipmentCatalog.models.filter(g=>g.bossUnique&&g.star===star&&known.has(g.id))].filter(g=>!state.equipmentFocus||matchesDropFocus(g,state.equipmentFocus));
    render(root,row('★',select(Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)]),state.star??1,v=>{state.star=v;state.page=0;draw();},'装備の★')),
      filter,note(all.filter(g=>known.has(g.id)).length+' / '+all.length+' 入手済み'),
      ...gearPage(draw,all,state,g=>{
        if(!known.has(g.id))return el('span',{class:'fg-unknown'},'未入手');
        const version=quality=>fixedGearView(data,{id:g.id,uid:1,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
        return gearTile(data,version(0),{catalog:true,inspect:()=>g.bossUnique||data.craftingNoQualityV1===true?{}:({versions:[0,1,2,3].map(version)})});
      }));};
  draw();return root;
}
function materialRow(data,game,id,text) {
  const {label,iconId,sites,regions=[]}=magicMaterialPresentation(data,game,id);
  return el('li',{class:'ms-material-row'},materialIcon(iconId),
    el('div',{},el('strong',{},label),el('span',{},text),
      regions.map(r=>el('small',{},'入手地域：'+r.name+(r.unlocked?'':'（未解放地域）'))),
      sites.map(site=>el('small',{},site.name+'・'+site.enemyName))));
}
export function magicStoneCatalogView(data,session,state){
  const root=el('section',{class:'panel','aria-label':'魔石図鑑'});
  const draw=()=>{
    const context=magicStoneContext(data,session.game);
    const items=magicStoneCatalog.listItems().filter(i=>(!state.group||i.group===state.group)&&(!state.rank||i.rank===state.rank)
      &&(!context.enforceRecipeProgress||magicStoneRecipeUnlocked(context,context.recipes?.get(i.itemId))));
    const recipeSection=i=>{
      const [description,extra]=stoneEffectText(i);
      const recipe=context.recipes?.get(i.itemId),details=el('details',{class:'ms-recipe'},el('summary',{},
        magicStoneIcon(i),el('span',{},i.name+' ／ '+i.value+' '+i.unit)),note('消費容量 '+i.cost),
        note(description),extra&&note(extra));
      let opened=false;
      details.addEventListener('toggle',()=>{
        if(!details.open||opened)return;
        opened=true;
        if(!recipe){details.append(note('制作レシピ未登録'));return;}
        details.append(note('制作費 '+recipe.gold.toLocaleString('ja-JP')+' G'),...recipe.options.map((option,index)=>
            el('div',{},el('h5',{},index===0?'主材料':'代替材料 '+index),
              el('ul',{class:'ms-material-list'},option.map(m=>materialRow(data,session.game,m.id,'必要 '+m.qty))))));
      });
      return details;
    };
    render(root,el('h3',{},'魔石図鑑'),
      row('武器系統',select([['','すべて'],['all','共通'],...Object.entries(magicStoneCatalog.master.group_map).map(([id,g])=>[id,g.name])],state.group??'',v=>{state.group=v;state.page=0;draw();},'武器系統')),
      row('等級',select([['','すべて'],['low','下級'],['mid','中級'],['high','上級']],state.rank??'',v=>{state.rank=v;state.page=0;draw();},'魔石の等級')),
      ...listPage(draw,items,state,recipeSection));
  };draw();return root;
}

import { sellGear, sellPrice } from '../town.js?v=collection-xp-d-1';
import { bulkSellQuote, bulkSellTargets, sellGearMany } from '../bulk-gear-selling.js?v=collection-xp-d-1';
export function fixedDisposalView(data,game,state,act){
  const root=el('section',{class:'panel'});
  const draw=()=>{
    const filter={stars:state.star?[Number(state.star)]:Array.from({length:12},(_,i)=>i+1),qualities:data.craftingNoQualityV1===true?[0]:state.quality!==undefined&&state.quality!==''?[Number(state.quality)]:[0,1,2,3]};
    const targets=bulkSellTargets(data,game,filter);
    const quote=bulkSellQuote(data,targets);
    const summary=quote.total+' G';
    render(root,el('h3',{},'装備売却'),note('武器・防具などを売却できます。装備中・保護中は対象外です。'),
      row('★',select([['','すべて'],...Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)])],state.star??'',v=>{state.star=v;state.page=0;draw();},'処分対象★')),
      data.craftingNoQualityV1!==true&&row('品質',select([['','すべて'],...[0,1,2,3].map(i=>[i,'+'+i])],state.quality??'',v=>{state.quality=v;state.page=0;draw();},'処分対象品質')),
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
