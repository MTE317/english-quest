import { targetMaterialConflicts } from '../crafting-recipes-v1.js';
import { stoneEffectText } from './stone-effect-text.js';
export { stoneEffectText };
import { magicStoneIcon } from './magic-stone-icon.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { magicStoneCatalog as catalog, MAGIC_STONE_SLOTS } from '../magic-stone-catalog.js';
import { inventoryRows, filterInventoryRows, ownershipText, ownerText } from './stone-inventory-model.js';
export { inventoryRows };
import { magicStoneContext } from '../magic-stone-town.js?v=collection-xp-d-1';
import { quoteMagicStoneCraft } from '../magic-stone-transactions.js';
import { magicStoneRecipeUnlocked } from '../magic-stone-unlocks.js';
import { readTownStoneView } from './magic-stone-bridge.js?v=collection-xp-d-1';
import { magicMaterialLabel, magicMaterialPresentation } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { confirmStoneOperation } from './new-equipment-view.js?v=level-relative-playtest-5-star1-1';

const ranks = catalog.master.ranks;
const groups = { all:'共通', ...Object.fromEntries(Object.entries(catalog.master.group_map).map(([k,v])=>[k,v.name])) };
const effects = catalog.listEffects();
const rankName = x => ranks.find(r=>r.id===x.rank).name;
const effect = x => catalog.effect(x.effectId);
const note = text => el('small',{class:'muted'},text);
const btn = (text,onclick,disabled=false,attrs={}) => el('button',{type:'button',disabled,onclick,...attrs},text);
const fmt = n => n.toLocaleString('ja-JP');
const line = (...nodes) => el('div',{class:'stone-line'},nodes);
function select(label,options,current,change) {
  return el('select',{'aria-label':label,onchange:e=>change(e.target.value)},options.map(([value,text])=>
    el('option',{value,selected:String(value)===String(current)},text)));
}
function check(label,checked,change) {
  return el('label',{class:'stone-check'},el('input',{type:'checkbox',checked,onchange:e=>change(e.target.checked)}),label);
}

function overview(x) {
  const [main,sub]=stoneEffectText(x);
  return el('div',{class:'stone-overview'},magicStoneIcon(x),el('div',{},
    note(rankName(x)+'　'+groups[x.group]+'　消費容量 '+x.cost),
    el('h4',{},effect(x).name+'の魔石'),el('div',{},main),sub&&note(sub)));
}

// Same layout for recipes and actual inventory. Only the selected entry has a detail panel.
function grid(entries,state,draw,onPick) {
  const size=globalThis.matchMedia?.('(max-width: 760px)').matches?8:16;
  const pages=Math.ceil(entries.length/size);
  const index=entries.findIndex(v=>v.key===state.key);
  state.page=index>=0?Math.floor(index/size):Math.min(state.page??0,Math.max(0,pages-1));
  const rows=entries.slice(state.page*size,(state.page+1)*size);
  const selected=entries[index]??rows[0];
  state.key=selected?.key;
  const tiles=el('div',{class:'stone-grid',role:'group','aria-label':'魔石一覧'});
  function pick(row) {
    state.key=row.key;
    for(const tile of tiles.children)tile.setAttribute('aria-pressed',String(tile.dataset.key===row.key));
    onPick(row);
    // Bring the result above the fixed mobile navigation without hiding the grid.
    document.querySelector('.stone-detail .stone-overview')?.scrollIntoView({block:'nearest'});
  }
  for(const row of rows){
    const {x,count,status,ok}=row;
    const group=groups[x.group];
    const stockLabel=row.loose ? '未装着 '+row.loose.length : status;
    tiles.append(btn([
      el('span',{class:'stone-rank '+x.rank},rankName(x)[0]),magicStoneIcon(x),
      el('span',{class:'stone-count'},'×'+count),
      el('strong',{},effect(x).name),el('small',{class:'muted'},group),
      el('small',{class:ok?'stone-ok':'muted'},stockLabel),
      row.loose&&el('small',{class:ok?'stone-ok':'muted'},status)
    ],()=>pick(row),false,{class:'stone-tile'+(ok?'':' unavailable'),'data-key':row.key,
      'data-item':x.itemId,'aria-label':x.name+'、'+(row.loose?ownershipText(row):'総所持 '+count+'個')+'、'+status,
      'aria-pressed':String(row===selected)}));
  }
  function jump(n){state.key=null;state.page=n;draw();}
  const pager=pages>1&&el('div',{class:'stone-pager'},
    btn('‹',()=>jump(state.page-1),!state.page,{'aria-label':'前のページ'}),
    select('魔石のページ',Array.from({length:pages},(_,i)=>[i,(i+1)+' / '+pages]),state.page,v=>jump(Number(v))),
    btn('›',()=>jump(state.page+1),state.page===pages-1,{'aria-label':'次のページ'}));
  return {tiles,pager,selected};
}

export function recipeRows(game,context,state) {
  // Recipes are limited by returned expedition progress, never by weapon or capacity.
  const rows=[];
  for(const x of catalog.listItems()){
    if(state.rank&&x.rank!==state.rank)continue;
    if(state.group&&x.group!=='all'&&x.group!==state.group)continue;
    if(state.category&&effect(x).category!==state.category)continue;
    const recipe=context.recipes?.get(x.itemId);
    if(!magicStoneRecipeUnlocked(context,recipe))continue;
    const {maxCraftable}=quoteMagicStoneCraft(game,context,{itemId:x.itemId,recipeIndex:0,qty:1});
    const ok=maxCraftable>0;
    if(state.only&&!ok)continue;
    rows.push({x,key:x.itemId,maxCraftable,ok,status:ok?'制作可':game.gold<recipe.gold?'G不足':'素材不足'});
  }
  return rows;
}

function recipeDetail(data,session,context,entry,editable,refresh) {
  const {x}=entry, game=session.game;
  let qty=1;
  const body=el('div',{class:'stone-recipe'});
  function draw(){
    const fields={itemId:x.itemId,recipeIndex:0,qty};
    const q=quoteMagicStoneCraft(game,context,fields);
    const max=q.maxCraftable;
    const setQty=n=>{qty=n;draw();};
    const materials=q.materials.map(m=>{
      const {label,iconId,sites,regions=[]}=magicMaterialPresentation(data,game,m.id);
      return el('li',{},materialIcon(iconId),
        el('div',{class:'stone-material'},label,
          m.owned!==m.ownedActual&&note('換算後（現物 '+m.ownedActual+'）'),
          regions.map(r=>note('入手地域：'+r.name+(r.unlocked?'':'（未解放地域）'))),
          sites.map(s=>note(s.name+'・'+s.enemyName))),
        el('span',{class:m.missing?'error':'stone-ok'},m.missing?'あと'+m.missing+'　':'',m.owned+' / '+m.qty));
    });
    const conversion=q.conversion?.converted>0&&note('下位原石を優先して自動変換。消費する原石　'+
      q.payments.filter(p=>p.id.startsWith('ms_core_')).map(p=>magicMaterialLabel(data,game,p.id)+' ×'+p.qty).join('、'));
    function craft(){
      return confirmStoneOperation(session,data,'craft',fields,quote=>
        x.name+'を'+qty+'個制作しますか？\n必要G：'+fmt(quote.gold)+'\n'+
        quote.payments.map(m=>magicMaterialLabel(data,game,m.id)+' ×'+m.qty).join('\n')+
        (targetMaterialConflicts(data,session.game,Object.fromEntries(quote.payments.map(m=>[m.id,m.qty]))).length?'\n制作目標に必要な素材が不足します。このまま制作しますか？':''),
        ()=>refresh(x.itemId,qty),undefined,q.quoteToken);
    }
    render(body,
      el('div',{class:'stone-costs'},
        el('div',{},line(el('b',{},'必要素材'),note('所持 / 必要')),el('ul',{},materials),conversion),
        el('div',{},line(el('div',{},el('b',{},'制作数'),note('最大 '+max+' 個')),
          el('div',{class:'stone-qty'},btn('−',()=>setQty(qty-1),qty<=1,{'aria-label':'減らす'}),
            el('output',{'aria-label':'制作数'},qty),btn('＋',()=>setQty(qty+1),qty>=max,{'aria-label':'増やす'}),
            btn('MAX',()=>setQty(max),qty>=max))),
          line(el('span',{},'制作費',note('所持 '+fmt(q.goldOwned)+' G')),el('strong',{},fmt(q.gold)+' G')),
          btn(!editable?'閲覧のみ':q.affordable?'制作する':q.gold>q.goldOwned?'ゴールドが不足しています':'素材が不足しています',
            craft,!editable||!q.affordable,{class:'stone-action'}))));
  }
  draw();
  return body;
}

export function stoneWorkshop(data,session,state,refresh) {
  const root=el('section',{class:'stone-ui','aria-label':'魔石制作'});
  const context=magicStoneContext(data,session.game), stock=readTownStoneView(session,data);
  const counts=new Map(stock.ownership.map(row=>[row.key,row]));
  state.group??='';state.rank??='low';
  function filter(k){return v=>{state[k]=v;state.key=null;state.page=0;draw();};}
  function success(id,qty){
    state.made={id,qty};
    refresh();
    document.querySelector('.stone-success')?.scrollIntoView({block:'center'});
  }
  function draw(){
    const rows=recipeRows(session.game,context,state);
    for(const row of rows){
      const owned=counts.get(row.key);
      Object.assign(row,{count:owned?.count??0,loose:owned?.loose??[],equipped:owned?.equipped??[]});
    }
    const detail=el('section',{class:'panel stone-detail','aria-live':'polite'});
    function pick(row){
      render(detail,overview(row.x),note(ownershipText(row)),row.equipped.length&&note('装着中：'+ownerText(row)),recipeDetail(data,session,context,row,stock.editable,success));
    }
    const {tiles,pager,selected}=grid(rows,state,draw,pick);
    if(selected)pick(selected);
    const made=state.made;state.made=null;
    render(root,made&&el('div',{class:'panel stone-success',role:'status'},
      effect(catalog.item(made.id)).name+'の魔石を'+made.qty+'個制作しました。',
      el('a',{href:'party.html?stone='+encodeURIComponent(made.id)},'装備の魔石へ ›')),
      el('div',{class:'panel'},line(el('h3',{},'魔石制作'),note(rows.length+'件'),check('制作可能のみ',state.only,filter('only'))),
        el('div',{class:'stone-filters'},
          select('武器系統',[['','全武器系統'],...Object.entries(groups).map(([k,v])=>[k,k==='all'?v:v+'＋共通'])],state.group,filter('group')),
          select('魔石の等級',[['','全等級'],...ranks.map(r=>[r.id,r.name])],state.rank,filter('rank')),
          select('効果',[['','全効果'],...Array.from(new Set(effects.map(f=>f.category)),c=>[c,c])],state.category??'',filter('category'))),
        selected?[tiles,pager]:note('条件に合う魔石がありません。')),selected&&detail,
      el('details',{class:'panel'},el('summary',{},'魔石の集め方・装着容量'),
        note('初めて対象★のメインダンジョンから町へ帰ると、新しい魔石レシピが解放されます。'),
        note('原石は踏破・賞金首報酬、刻印石は戦闘・踏破、固有素材と触媒は対象の敵の討伐で入手。'),
        note('下級原石3個で中級1個、中級3個で上級1個。制作時に下位から自動変換します。'),
        note('パーティーの「装備」→「魔石」で装着します。主武器や容量を問わず制作できます。'),
        note('Lv1・20・40・80・120で容量が1〜5に増加。下級・中級・上級はそれぞれ1・2・3を消費します。')));
  }
  draw();
  return root;
}

function transferDialog(row,source,target,actual) {
  return new Promise(resolve=>{
    const change=(name,m,delta)=>el('div',{},note(delta>0?'新しい装備者':'現在の装備者'),
      el('b',{},name),note('容量 '+m.usedKnownCapacity+' → '+(m.usedKnownCapacity+delta)+' / '+m.capacity));
    const dialog=el('dialog',{class:'stone-dialog','aria-labelledby':'stone-transfer-title'},
      el('h3',{id:'stone-transfer-title'},'魔石の移動確認'),overview(row.x),
      el('div',{class:'stone-move'},change(row.owner.name,source,-row.x.cost),'→',change(actual.name,target,row.x.cost)),
      el('p',{},row.owner.name+'からこの魔石を外し、'+actual.name+'に移動して装着しますか？'),
      line(btn('キャンセル',()=>dialog.close()),btn('移動して装着',()=>dialog.close('move'),false,{class:'stone-action'})));
    dialog.addEventListener('close',()=>{dialog.remove();resolve(dialog.returnValue==='move');},{once:true});
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function stoneEquipment(data,session,actual,state,refresh) {
  const stock=readTownStoneView(session,data);
  const member=stock.members.find(m=>m.memberId===actual.id);
  const slots=Array.from({length:MAGIC_STONE_SLOTS},(_,i)=>member.slots.find(s=>s.slotIndex===i));
  const free=slots.indexOf(undefined);
  const root=el('section',{class:'stone-ui','aria-label':'魔石'});
  // ItemId is stable across ownership changes and works for the workshop link.
  if(state.itemId){state.key=state.itemId;state.itemId=null;}
  function draw(){
    const selectedSlot=slots[state.slot];
    const target=selectedSlot?state.slot:state.empty!=null&&!slots[state.empty]?state.empty:free;
    const entries=inventoryRows(stock,session.game.party,member,target,selectedSlot?.uid);
    const rows=filterInventoryRows(entries,state);
    const detail=el('section',{class:'panel stone-detail','aria-live':'polite'});
    state.selectedItem=null;
    function pick(row){
      const {x,reason}=row;
      state.selectedItem=x.itemId;
      let choice=row.choices.find(s=>s.uid===state.sourceUid)??row.choices[0];
      function paint(){
        const from=choice?.ownerMemberId??null;
        const label=selectedSlot?'付け替える':'装着する';
        const next=member.usedKnownCapacity-(selectedSlot?.definition?.cost??0)+x.cost;
        const action=()=>{
          const type=selectedSlot?'replace':from===null?'equip':'transfer';
          const fields=selectedSlot?{uid:choice.uid,from,memberId:actual.id,slotIndex:target,replaceUid:selectedSlot.uid}:
            from===null?{uid:choice.uid,memberId:actual.id,slotIndex:target}:{uid:choice.uid,from,to:actual.id,slotIndex:target};
          const description=(selectedSlot?actual.name+'の'+(selectedSlot.definition?.name??'不明な魔石')+'を所持品へ戻し、':'')+
            (from!==null?choice.ownerName+'から移動して、':'')+x.name+'を'+actual.name+'に装着しますか？';
          return confirmStoneOperation(session,data,type,fields,description,
            ()=>{state.empty=null;state.slot=null;state.sourceUid=null;state.key=x.itemId;refresh();},undefined,null,
            type==='transfer'?()=>transferDialog({...row,owner:{name:choice.ownerName}},
              stock.members.find(m=>m.memberId===from),member,actual):undefined);
        };
        render(detail,overview(x),note(ownershipText(row)),
          note('本人：'+row.self.length+'個 ／ 他の仲間：'+row.other.length+'個'),
          row.equipped.length&&note('装着中：'+ownerText(row)),
          row.choices.length>1&&select('魔石の移動元',row.choices.map(s=>[s.uid,s.ownerMemberId===null?'未装着（'+row.loose.length+'個）':s.ownerName+'装着中']),choice.uid,v=>{
            choice=row.choices.find(s=>s.uid===v);state.sourceUid=v;paint();
          }),
          choice&&note('装着元：'+(from===null?'未装着':choice.ownerName+'装着中')),
          choice&&line(note(actual.name+'　容量 '+member.usedKnownCapacity+' → '+next+' / '+member.capacity)),
          reason&&el('div',{class:'error'},reason),
          btn(label,action,!stock.editable||!!reason||!choice,{class:'stone-action'}));
      }
      paint();
    }
    const {tiles,pager,selected}=grid(rows,state,draw,row=>{state.sourceUid=null;pick(row);});
    if(selected)pick(selected);
    const setFilter=k=>value=>{state[k]=value;state.key=null;state.page=0;state.sourceUid=null;draw();};
    const total=stock.ownership.reduce((n,r)=>n+r.count,0);
    const loose=stock.ownership.reduce((n,r)=>n+r.loose.length,0);
    const full=member.usedKnownCapacity>=member.capacity;
    render(root,
      !stock.editable&&note('冒険中・読み取り専用のときは装着を変更できません。'),
      el('div',{class:'panel'},
        line(el('b',{},'使用容量 '+member.usedKnownCapacity+' / '+member.capacity),
          note('主武器：'+(groups[member.weaponGroup]??'未装備')),
          member.nextCapacityLevel!==null&&note('次の容量増加　Lv.'+member.nextCapacityLevel)),
        el('div',{class:'stone-meter'},Array.from({length:member.capacity},(_,i)=>el('i',{class:i<member.usedKnownCapacity?'used':''}))),
        member.usedKnownCapacity>member.capacity&&note('容量を超えています。魔石を解除してください。'),
        line(el('b',{},'装着中'),note('選択して解除・付け替え')),
        el('div',{class:'stone-slots'},slots.map((s,i)=>btn(s?(s.definition?[magicStoneIcon(s.definition),effect(s.definition).name,
          note(rankName(s.definition)+'・容量'+s.definition.cost),note(groups[s.definition.group])]:'不明'):full?'－':'＋',()=>{
          state.slot=s&&state.slot!==i?i:null;state.empty=s?null:i;state.sourceUid=null;draw();
        },!s&&full,{'aria-label':s?s.definition?.name??'不明な魔石':(full?'容量不足の空き枠 ':'空き枠 ')+(i+1),
          'aria-pressed':String(state.slot===i||state.empty===i)})))),
      selectedSlot&&el('section',{class:'panel stone-current'},selectedSlot.definition?overview(selectedSlot.definition):note('不明な魔石（解除できます）'),
        note('付け替える魔石を下の一覧から選択できます。'),
        btn('解除する',()=>confirmStoneOperation(session,data,'unequip',{uid:selectedSlot.uid},
          actual.name+'から'+(selectedSlot.definition?.name??'不明な魔石')+'を外して所持品に戻しますか？',
          ()=>{state.slot=null;state.empty=null;state.only=false;state.owner='';state.rank='';state.group='';state.category='';state.key=selectedSlot.itemId;refresh();}),
          !stock.editable,{class:'stone-action'})),
      el('div',{class:'panel'},line(el('h3',{},'所持魔石'),note('全'+total+'個 ／ 未装着'+loose+'個')),
        el('div',{class:'stone-owner-filters',role:'group','aria-label':'魔石の所持状況'},
          [['','すべて'],['loose','未装着'],['other','仲間が装着中'],['self','本人が装着中']].map(([id,label])=>
            btn(label,()=>setFilter('owner')(id),false,{'aria-pressed':String((state.owner??'')===id)}))),
        el('div',{class:'stone-filters'},
          select('魔石の等級',[['','全等級'],...ranks.map(r=>[r.id,r.name])],state.rank??'',setFilter('rank')),
          select('武器系統',[['','全武器系統'],...Object.entries(groups)],state.group??'',setFilter('group')),
          select('効果',[['','全効果'],...Array.from(new Set(effects.map(f=>f.category)),c=>[c,c])],state.category??'',setFilter('category'))),
        line(note(rows.length+'種類 ／ 全'+entries.length+'種類'),check('装着可能のみ',!!state.only,setFilter('only')),
          btn('絞り込み解除',()=>{Object.assign(state,{only:false,owner:'',rank:'',group:'',category:'',key:null,page:0,sourceUid:null});draw();})),
        selected?[tiles,pager]:note(entries.length?'条件に合う魔石がありません。絞り込みを解除してください。':'所持魔石がありません。')),
      selected&&detail,
      stock.quarantined.length>0&&note('未対応の魔石 '+stock.quarantined.length+'個（装着不可・所持数は保持）'));
  }
  draw();
  return root;
}
