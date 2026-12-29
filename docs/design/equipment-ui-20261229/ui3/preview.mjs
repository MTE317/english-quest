import {el,render} from '../../../../game/js/dom.js';
import {buildRecipeCatalog,recipeQuote,recipePage,visibleMaterial,craftFixture} from './recipe-model.mjs';
const $=id=>document.getElementById(id),root=$('view'),dialog=$('confirmation');
const button=(text,fn,disabled=false,props={})=>el('button',{type:'button',onclick:fn,disabled,...props},text);
const fmt=n=>n.toLocaleString('ja-JP'),gold=n=>fmt(n)+' G';
const groups={blade:'刀剣系',assault:'強襲系',reach:'間合い系',ranged:'射撃系',focus:'術具系',all:'共通'};
const spec=await fetch('../../equipment-magic-stones-20261229/magic-stone-candidate.json').then(r=>{if(!r.ok)throw Error('魔石設計を取得できません');return r.json()});
let catalog=buildRecipeCatalog(spec,await fetch('sample-recipes.json').then(r=>r.json()));
let mode='craft',filters={},selected,route=0,amount=1,state,gear,chosen=new Set(),full=false;
const say=text=>{$('notice').textContent=text;};
function initial(){
  state={progress:9,gold:180000,materials:{},owned:{},knownSpecies:new Set(),readOnly:false};
  for(const item of catalog)for(const r of item.routes)for(const m of r)if(m.type!=='unique')state.materials[m.id]=m.type==='core'?12:20;
  // B案の代替レシピ：主経路が不足、別経路だけを満たすサンプル。
  state.materials.ms_unique_high_map14_ignia=1;state.materials.ms_unique_high_map15_beligana=1;
  gear=[
    {id:'w1',name:'試作の剣',kind:'weapon',icon:'sword',group:'blade',star:5,quality:0,qty:1,price:4500},
    {id:'w2',name:'試作の杖',kind:'weapon',icon:'staff',group:'focus',star:5,quality:1,qty:2,price:6000},
    {id:'w3',name:'試作の剣',kind:'weapon',icon:'sword',group:'blade',star:5,quality:3,locked:true,qty:3,price:9000},
    {id:'w4',name:'試作の大剣',kind:'weapon',icon:'greatsword',group:'blade',star:6,quality:2,equipped:true,qty:2,price:7500},
    {id:'a1',name:'試作の防具',kind:'armor',star:5,quality:2,price:7200}];
  filters={};selected=undefined;route=0;chosen.clear();amount=1;$('progress').value='9';$('species').checked=false;$('expedition').checked=false;$('progress').disabled=false;$('species').disabled=false;draw();
}
const disclosure={materialKnown:()=>false,siteKnown:()=>false,enemyKnown:()=>false};
function select(label,opts,value,change){return el('label',{},label,el('select',{'aria-label':label,onchange:e=>change(e.target.value)},opts.map(([id,name])=>el('option',{value:id,selected:id===value},name))));}
function changeFilters(next){Object.assign(filters,next,{page:0});selected=undefined;route=0;draw();}
function confirm(title,body,action){
  render(dialog,el('h2',{id:'confirm-title'},title),...body,el('div',{class:'shop-actions'},
    button('キャンセル',()=>dialog.close()),button('確定する',()=>{if(!dialog.open)return;dialog.close();action();},false,{class:'primary'})));dialog.showModal();
}
function craftView(){
  const page=recipePage(catalog,filters,state);
  const item=page.entries.find(i=>i.id===selected)??page.entries[0];
  if(item?.id!==selected){selected=item?.id;route=0;amount=1;}
  const options=(key,label)=>[['',label],...[...new Map(catalog.map(i=>[i[key],i[key+'Label']??i[key]]))]];
  const search=el('input',{type:'search','aria-label':'魔石制作の名前検索',value:filters.query??'',placeholder:'名前で検索',onkeydown:e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();changeFilters({query:search.value});}}});
  const controls=el('div',{class:'ui3-filters'},el('label',{},'名前',search),button('検索',()=>changeFilters({query:search.value})),
    select('武器系統',options('group','全系統'),filters.group??'',v=>changeFilters({group:v})),
    select('効果分類',options('category','全効果'),filters.category??'',v=>changeFilters({category:v})),
    select('等級',options('rank','全等級'),filters.rank??'',v=>changeFilters({rank:v})),
    el('label',{},el('span',{},el('input',{type:'checkbox',checked:!!filters.craftable,onchange:e=>changeFilters({craftable:e.target.checked})}),'制作可能のみ')),
    button('絞り込み解除',()=>{filters={};selected=undefined;route=0;draw();}));
  const list=el('section',{'aria-label':'魔石制作候補'},controls,el('p',{class:'small muted'},'全'+page.total+'品 ／ 該当'+page.matching+'品'),
    el('div',{class:'ui3-cards'},page.entries.map(i=>button([el('strong',{},i.name),el('small',{},i.category+' ／ 容量 '+i.cost),el('small',{},i.routes.some((_,n)=>recipeQuote(i,n,state).available)?'制作可能': '条件未達')],()=>{selected=i.id;route=0;draw();document.querySelector('.ui3-detail')?.scrollIntoView({block:'nearest'});},false,{'aria-pressed':i===item,'data-recipe':i.id}))),
    page.pages>1?el('div',{class:'ui3-pager'},button('前へ',()=>{filters.page=page.page-1;selected=undefined;draw();},page.page===0),el('span',{},(page.page+1)+' / '+page.pages),button('次へ',()=>{filters.page=page.page+1;selected=undefined;draw();},page.page===page.pages-1)):null);
  if(!item)return [list,el('p',{},'条件に合う魔石はありません。')];
  const quote=recipeQuote(item,route,state,amount);
  const materialRow=m=>{
    const shown=visibleMaterial(m,disclosure);
    return el('li',{class:'ui3-material'},el('span',{},shown.name,shown.locations.map(loc=>el('small',{},loc.site+' ／ '+loc.enemy)),m.type==='unique'&&!shown.locations.length?el('small',{},'入手先未確認'):null),
      el('strong',{class:m.missing?'error':'good'},m.owned+' / '+m.required+(m.missing?'（不足 '+m.missing+'）':'')));
  };
  const detail=el('section',{class:'panel ui3-detail','aria-label':'制作詳細'},el('h2',{},item.name),el('p',{},item.description+' ／ 容量 '+item.cost+' ／ 所持 '+(state.owned[item.id]??0)+'個'),
    el('p',{class:'small muted'},'解禁 ★'+item.unlock+(item.special?' ／ '+item.special:'')),
    item.routes.length>1?el('div',{class:'district-switch',role:'group','aria-label':'代替レシピ'},item.routes.map((_,i)=>button('レシピ '+(i+1),()=>{route=i;draw();},false,{'aria-pressed':i===route}))):null,
    el('label',{},'制作個数',el('input',{type:'number',min:1,max:999,step:1,value:amount,'aria-label':'制作個数',
      onchange:e=>{const next=Number(e.target.value);amount=Number.isSafeInteger(next)&&next>=1&&next<=999?next:1;draw();}})),
    el('p',{class:'small muted'},'このレシピで制作可能：'+quote.maxAmount+'個'),
    el('h3',{},'必要素材'),el('ul',{class:'ui3-materials'},quote.materials.map(materialRow)),el('p',{},'制作費 '+gold(quote.cost)+' ／ 制作後 '+(state.gold>=quote.cost?gold(state.gold-quote.cost):'不足')),
    el('p',{class:quote.available?'good':'error'},quote.available?'制作可能':quote.reasons.join(' ／ ')),
    button('魔石を'+amount+'個制作',()=>confirm('制作の確認',[el('p',{},item.name+' ×'+amount+' ／ '+gold(quote.cost)),el('ul',{class:'ui3-materials'},quote.materials.map(materialRow))],()=>{
      say(craftFixture(item,route,state,quote)?item.name+'を'+quote.amount+'個制作しました。':'条件が変わったため制作できません。');draw();
    }),!quote.available,{class:'primary'}));
  return [list,detail];
}
function gearView(){
  const salvage=mode==='salvage',allowed=g=>!state.readOnly&&!g.locked&&!g.equipped&&(!salvage||g.kind==='weapon');
  const rows=gear.filter(g=>!salvage||g.kind==='weapon');
  const targets=rows.filter(g=>chosen.has(g.id)&&allowed(g));
  const yields=new Map();
  for(const g of targets)if(salvage)yields.set(g.group,(yields.get(g.group)??0)+g.qty);
  const total=targets.reduce((sum,g)=>sum+g.price,0);
  const summary=salvage?[...yields].map(([group,n])=>groups[group]+'の触媒 ×'+n).join(' ／ '):gold(total);
  return [el('section',{class:'panel','aria-label':salvage?'分解対象':'売却対象'},el('p',{class:'small muted'},salvage?'武器だけを分解する候補仕様。触媒数は仮値。':'装備を売却する試作。売却額は仮値。完成魔石の売却可否は未確定。'),
    rows.map(g=>el('div',{class:'ui3-gear'},el('label',{},el('input',{type:'checkbox',checked:chosen.has(g.id),disabled:!allowed(g),onchange:e=>{e.target.checked?chosen.add(g.id):chosen.delete(g.id);draw();}}),
      g.icon?el('img',{src:'../../../../game/art/weapons/'+g.icon+'.png',alt:''}):null,el('span',{},g.name+' ★'+g.star+' +'+g.quality,el('small',{},g.locked?'保護中':g.equipped?'装備中':salvage?'触媒 ×'+g.qty:gold(g.price)))),null)),
    button('対象をすべて選択',()=>{chosen=new Set(rows.filter(allowed).map(g=>g.id));draw();}),button('選択解除',()=>{chosen.clear();draw();}),
    el('p',{},'対象 '+targets.length+'個 ／ '+(summary||'なし')),
    button(salvage?'分解の確認':'売却の確認',()=>confirm(salvage?'分解を確認':'売却を確認',[el('p',{},targets.length+'個 ／ '+summary),el('p',{},'元に戻せません。')],()=>{
      if(!targets.every(g=>gear.includes(g)&&allowed(g)))return say('条件が変わったため実行できません。');
      if(salvage)for(const [group,n] of yields)state.materials['ms_catalyst_'+group]=(state.materials['ms_catalyst_'+group]??0)+n;else state.gold+=total;
      gear=gear.filter(g=>!targets.includes(g));chosen.clear();say(targets.length+'個の'+(salvage?'分解':'売却')+'が完了しました。');draw();
    }),!targets.length,{class:'primary'}))];
}
function draw(){
  $('gold').textContent='所持金 '+gold(state.gold);
  $('data-status').textContent=(full?'読み込んだ設計':'#959 V3 抜粋サンプル')+'：'+catalog.length+'品 ／ '+catalog.reduce((n,r)=>n+r.routes.length,0)+'レシピ。数値は暫定。';
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===mode)));
  render(root,...(mode==='craft'?craftView():gearView()));
}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.tab;chosen.clear();say('');draw();}));
$('progress').addEventListener('change',e=>{if(!state.readOnly){state.progress=Number(e.target.value);draw();}});
$('species').addEventListener('change',()=>{state.knownSpecies=$('species').checked?new Set(spec.effects.filter(x=>x.exclusive==='race').map(x=>x.target)):new Set();draw();});
$('expedition').addEventListener('change',()=>{state.readOnly=$('expedition').checked;$('progress').disabled=state.readOnly;$('species').disabled=state.readOnly;draw();});
$('reset').addEventListener('click',()=>{initial();say('試作を初期化しました。');});
$('import').addEventListener('change',async e=>{try{
  if(!e.target.files[0])return;const next=buildRecipeCatalog(spec,JSON.parse(await e.target.files[0].text()));
  if(next.length!==693||next.reduce((n,x)=>n+x.routes.length,0)!==893)throw Error('全693品・893レシピのV3 JSONを選択してください。');
  catalog=next;full=true;initial();say('全品を読み込みました。');
}catch(error){say('読み込みエラー：'+error.message);}});
initial();
