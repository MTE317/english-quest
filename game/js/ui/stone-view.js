import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { magicStoneCatalog as catalog, MAGIC_STONE_SLOTS } from '../magic-stone-catalog.js';
import { validateMagicStoneLoadout } from '../magic-stone-state.js';
import { magicStoneContext } from '../magic-stone-town.js';
import { quoteMagicStoneCraft } from '../magic-stone-transactions.js';
import { readTownStoneView } from './magic-stone-bridge.js?v=magic-stone-b6-1';
import { magicMaterialLabel, revealedUniqueMaterialSites } from './magic-material-disclosure.js';
import { materialIcon } from './item-icons.js?v=magic-stone-b6-1';
import { confirmStoneOperation } from './new-equipment-view.js?v=stone-grid-1';

const ranks = catalog.master.ranks;
const groups = { all:'共通', ...Object.fromEntries(Object.entries(catalog.master.group_map).map(([k,v])=>[k,v.name])) };
const effects = catalog.listEffects();
const hues = [10,197,153,33,53,218,47,268];
const tint = new Map(effects.map((f,i)=>[f.id,hues[i] ?? (i*71+18)%360]));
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
function crystal(x) {
  return el('span',{class:'stone-crystal','aria-hidden':'true',style:'--h:'+tint.get(x.effectId)});
}

export function stoneEffectText(x) {
  const f=effect(x), amount=x.value+(x.unit==='倍率'?'倍':x.unit);
  if(x.exclusive==='element')return ['武器属性の'+amount+'を'+f.name+'に変換',
    '固定物理は'+x.fixedPhysical+'%変換、同属性の固定魔法 +'+x.fixedMagicBonus+'%。'];
  if(x.exclusive==='proc')return [f.name+'の追加付与率 '+amount,
    '正答時の通常攻撃・対象の直接攻撃で主対象に1行動1回。耐性・ボス補正前。'+
    ({taunt:'単体攻撃を自分に引き付ける。',curse:'HP回復を防ぐ。',doom:'3巡で戦闘不能。ボスには無効。'}[x.target]??'')];
  if(x.exclusive==='race')return [f.name.replace(/狩り$/,'')+'への直接ダメージ +'+amount];
  if(f.id==='pursuit_lock')return ['拘束した敵への直接ダメージ +'+amount,
    '睡眠・凍結・麻痺・スタン中、または味方が付与した次の巡まで有効。解除後も有効。攻撃開始時に判定。'];
  if(f.id==='atk_hit')return ['命中率 +'+amount,
    '通常攻撃と、命中判定のある武器依存・物理の直接攻撃スキルに適用。武器の命中上限まで。'];
  const targets=f.targets?.map(t=>effects.find(e=>e.exclusive==='proc'&&e.target===t)?.name??'能力低下');
  return [f.effect.split('（')[0].replace(/(への|の)?(ポイント)?加算$/,'')+' +'+amount,
    targets?'対象　'+targets.join('・'):f.note];
}
function overview(x) {
  const [main,sub]=stoneEffectText(x);
  return el('div',{class:'stone-overview'},crystal(x),el('div',{},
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
    const {x,count,owner,status,ok}=row;
    const label=owner?owner.name+'装備中':status;
    const group=x.group==='all'||owner?'':groups[x.group].slice(0,2)+' ';
    tiles.append(btn([
      el('span',{class:'stone-rank '+x.rank},rankName(x)[0]),crystal(x),
      el('span',{class:'stone-count'},owner?(ok?'⇄':'－'):'×'+count),
      el('strong',{},effect(x).name),el('small',{class:owner?'stone-owner':ok?'stone-ok':'muted'},group+label)
    ],()=>pick(row),false,{class:'stone-tile'+(ok?'':' unavailable'),'data-key':row.key,
      'data-item':x.itemId,'aria-label':x.name+'、'+(owner?label+'、':'所持'+count+'個、')+status,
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
  // Do not derive craftability from a character's current weapon, capacity or story progress.
  const rows=[];
  for(const x of catalog.listItems()){
    if(state.rank&&x.rank!==state.rank)continue;
    if(state.group&&x.group!=='all'&&x.group!==state.group)continue;
    if(state.category&&effect(x).category!==state.category)continue;
    const recipe=context.recipes?.get(x.itemId);
    if(!recipe)continue;
    const paths=recipe.options.map((_,recipeIndex)=>quoteMagicStoneCraft(game,context,{itemId:x.itemId,recipeIndex,qty:1}).maxCraftable);
    const ok=paths.some(n=>n>0);
    if(state.only&&!ok)continue;
    rows.push({x,key:x.itemId,paths,ok,status:ok?'制作可':game.gold<recipe.gold?'G不足':'素材不足'});
  }
  return rows;
}

function recipeDetail(data,session,context,entry,editable,refresh) {
  const {x,paths}=entry, game=session.game;
  let recipeIndex=Math.max(0,paths.findIndex(n=>n>0)),qty=1;
  const body=el('div',{class:'stone-recipe'});
  function draw(){
    const fields={itemId:x.itemId,recipeIndex,qty};
    const q=quoteMagicStoneCraft(game,context,fields);
    const max=q.maxCraftable;
    const setQty=n=>{qty=n;draw();};
    const materials=q.materials.map(m=>el('li',{},
      materialIcon(data.materials.get(m.id),m.id),
      el('div',{class:'stone-material'},magicMaterialLabel(data,game,m.id),
        m.owned!==m.ownedActual&&note('換算後（現物 '+m.ownedActual+'）'),
        revealedUniqueMaterialSites(data,game,m.id).map(s=>note(s.name+'・'+s.enemyName))),
      el('span',{class:m.missing?'error':'stone-ok'},m.missing?'あと'+m.missing+'　':'',m.owned+' / '+m.qty)));
    const conversion=q.conversion?.converted>0&&note('下位原石を優先して自動変換。消費する原石　'+
      q.payments.filter(p=>p.id.startsWith('ms_core_')).map(p=>magicMaterialLabel(data,game,p.id)+' ×'+p.qty).join('、'));
    function craft(){
      return confirmStoneOperation(session,data,'craft',fields,quote=>
        x.name+'を'+qty+'個制作しますか？\n必要G：'+fmt(quote.gold)+'\n'+
        quote.payments.map(m=>magicMaterialLabel(data,game,m.id)+' ×'+m.qty).join('\n'),
        ()=>refresh(x.itemId,qty),undefined,q.quoteToken);
    }
    render(body,paths.length>1&&select('制作経路',paths.map((n,i)=>[i,(i?'代替材料 '+i:'主材料')+'（最大 '+n+'個）']),
      recipeIndex,v=>{recipeIndex=Number(v);setQty(1);}),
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
  const counts=new Map();
  for(const s of stock.inventory)counts.set(s.itemId,(counts.get(s.itemId)??0)+1);
  state.group??='blade';state.rank??='low';
  function filter(k){return v=>{state[k]=v;state.key=null;state.page=0;draw();};}
  function success(id,qty){
    state.made={id,qty};
    refresh();
    document.querySelector('.stone-success')?.scrollIntoView({block:'center'});
  }
  function draw(){
    const rows=recipeRows(session.game,context,state);
    for(const row of rows)row.count=counts.get(row.key)??0;
    const detail=el('section',{class:'panel stone-detail','aria-live':'polite'});
    function pick(row){
      render(detail,overview(row.x),recipeDetail(data,session,context,row,stock.editable,success));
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
        note('原石は踏破・賞金首報酬、刻印石は戦闘・踏破、固有素材と触媒は対象の敵の討伐で入手。'),
        note('下級原石3個で中級1個、中級5個で上級1個。制作時に下位から自動変換します。'),
        note('パーティーの「装備」→「魔石」で装着します。主武器や容量を問わず制作できます。'),
        note('Lv1・20・40・80・120で容量が1〜5に増加。下級・中級・上級はそれぞれ1・2・3を消費します。')));
  }
  draw();
  return root;
}

function blocked(member,actual,s,slotIndex) {
  if(slotIndex===undefined)return '装着枠が空いていません。';
  if(member.hasUnknown)return '不明な魔石を先に解除してください。';
  try{
    validateMagicStoneLoadout([...member.slots,{...s,ownerMemberId:member.memberId,slotIndex}],
      {level:actual.lv,group:member.weaponGroup});
    return '';
  }catch(error){return error.message;}
}

// Only loose copies may stack. Even identical equipped stones keep their owner's UID.
export function inventoryRows(stock,party,member,slotIndex) {
  const loose=new Map(), rows=[];
  const actual=party.find(m=>m.id===member.memberId);
  function add(s,owner){
    const reason=blocked(member,actual,s,slotIndex);
    const row={stone:s,key:s.uid,x:s.definition,owner,count:1,reason,ok:!reason,status:reason?'装着不可':'装着可'};
    rows.push(row);
    return row;
  }
  for(const s of stock.inventory){
    if(loose.has(s.itemId))loose.get(s.itemId).count++;
    else loose.set(s.itemId,add(s,null));
  }
  for(const other of stock.members){
    if(other.memberId===member.memberId)continue;
    const owner=party.find(m=>m.id===other.memberId);
    for(const s of other.slots)if(s.definition)add(s,owner);
  }
  return rows.sort((a,b)=>Number(b.ok)-Number(a.ok)||a.x.itemId.localeCompare(b.x.itemId));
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
  const entries=inventoryRows(stock,session.game.party,member,free<0?undefined:free);
  if(state.itemId){
    const target=entries.find(r=>!r.owner&&r.x.itemId===state.itemId);
    state.key=target?.key;
    state.itemId=null;
  }
  const root=el('section',{class:'stone-ui','aria-label':'魔石'});
  function draw(){
    const slotIndex=state.empty!=null&&!slots[state.empty]?state.empty:free;
    const rows=entries.filter(row=>!state.only||row.ok);
    const detail=el('section',{class:'panel stone-detail','aria-live':'polite'});
    const selectedSlot=slots[state.slot];
    state.selectedItem=null;
    function pick(row){
      const {x,stone,owner,reason}=row;
      state.selectedItem=x.itemId;
      const source=owner&&stock.members.find(m=>m.memberId===owner.id);
      const type=owner?'transfer':'equip';
      const fields=owner?{uid:stone.uid,from:owner.id,to:actual.id,slotIndex}:{uid:stone.uid,memberId:actual.id,slotIndex};
      const action=()=>confirmStoneOperation(session,data,type,fields,x.name+'を'+actual.name+'に装着しますか？',
        ()=>{state.empty=null;state.key=null;refresh();},undefined,null,
        owner?()=>transferDialog(row,source,member,actual):undefined);
      render(detail,overview(x),line(el('b',{},owner?owner.name+'装備中':'所持魔石 ×'+row.count),note(actual.name+'　容量 '+
        member.usedKnownCapacity+' → '+(member.usedKnownCapacity+x.cost)+' / '+member.capacity)),
        reason&&el('div',{class:'error'},reason),
        btn('装着する',action,!stock.editable||!!reason,{class:'stone-action'}));
    }
    const {tiles,pager,selected}=grid(rows,state,draw,row=>{
      if(selectedSlot){state.slot=null;draw();}else pick(row);
    });
    if(selectedSlot){
      const s=selectedSlot;
      render(detail,s.definition?overview(s.definition):note('不明な魔石（解除できます）'),
        btn('解除する',()=>confirmStoneOperation(session,data,'unequip',{uid:s.uid},
          actual.name+'から'+(s.definition?.name??'不明な魔石')+'を外して所持品に戻しますか？',
          ()=>{state.slot=null;state.only=false;state.itemId=s.itemId;refresh();}),!stock.editable,{class:'stone-action'}));
    }else if(selected)pick(selected);
    render(root,
      !stock.editable&&note('冒険中・読み取り専用のときは装着を変更できません。'),
      el('div',{class:'panel'},
        line(el('b',{},'使用容量 '+member.usedKnownCapacity+' / '+member.capacity),
          member.nextCapacityLevel!==null&&note('次の容量増加　Lv.'+member.nextCapacityLevel)),
        el('div',{class:'stone-meter'},Array.from({length:member.capacity},(_,i)=>el('i',{class:i<member.usedKnownCapacity?'used':''}))),
        member.usedKnownCapacity>member.capacity&&note('容量を超えています。魔石を解除してください。'),
        line(el('b',{},'装着中'),note('選択して解除')),
        el('div',{class:'stone-slots'},slots.map((s,i)=>btn(s?(s.definition?[crystal(s.definition),effect(s.definition).name]:'不明'):'＋',()=>{
          state.slot=s&&state.slot!==i?i:null;state.empty=s?null:i;
          if(!s){state.only=true;state.key=null;state.page=0;}
          draw();
          if(state.slot!=null)root.querySelector('.stone-overview')?.scrollIntoView({block:'nearest'});
        },false,{'aria-label':s?s.definition?.name??'不明な魔石':'空き枠 '+(i+1),
          'aria-pressed':String(state.slot===i||state.empty===i)})))),
      selectedSlot&&detail,
      el('div',{class:'panel'},line(el('h3',{},'所持魔石'),note(rows.length+'件'),
        check('装着可能のみ',state.only,v=>{state.only=v;state.slot=null;state.page=0;state.key=null;draw();})),
        selected?[tiles,pager]:note(state.only?'装着できる魔石がありません。':'所持魔石がありません。')),
      !selectedSlot&&selected&&detail,
      stock.quarantined.length>0&&note('未対応の魔石 '+stock.quarantined.length+'個（装着不可・所持数は保持）'));
  }
  draw();
  return root;
}
