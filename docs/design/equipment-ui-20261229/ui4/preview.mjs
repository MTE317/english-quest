import {el,render} from '../../../../game/js/dom.js?v=step9-debug-cleanup-1';
import {equipmentModels,magicEffects,materialSources,projectEquipment,projectMagic,projectMaterials,sourceGroups,searchRows} from './catalog-model.mjs';
const get=async url=>{const response=await fetch(url);if(!response.ok)throw Error('設計データを読み込めません');return response.json();};
let gear=equipmentModels(await get('./sample-equipment.json')),materials=materialSources(await get('./sample-materials.json'));
const magic=magicEffects(await get('../../equipment-magic-stones-20261229/magic-stone-candidate.json'));
const $=id=>document.getElementById(id);
let tab='equipment',page=0,selected=null,category='',rank='',group='',query='';
const gearRecord=()=>Object.fromEntries(gear.filter(x=>x.star<=6).slice(0,6).map((r,i)=>[r.id,i%4]));
const history=()=>({materials:new Set(materials.rows.slice(0,2).map(r=>r.id)),enemies:new Set(materials.sources.slice(0,1).map(r=>r.enemy_id)),sites:new Set(materials.sources.slice(0,1).map(r=>r.dungeon_id))});
const statNames={weapon:'武器威力',hp:'HP',mp:'MP',str:'STR',vit:'VIT',dex:'DEX',agi:'AGI',int:'INT',mnd:'MND',spd:'SPD',def:'防御',mdef:'魔防',weight:'重量',hands:'手数',native_element:'固有属性',spd_pct:'速度補正（%）',hit_pp:'命中補正（pt）',crit_pp:'会心補正（pt）'};
const tierName={low:'下級',mid:'中級',high:'上級'};
const desc=v=>el('dl',{},Object.entries(v??{}).flatMap(([k,value])=>[el('dt',{},statNames[k]??k),el('dd',{},typeof value==='boolean'?(value?'可':'不可'):Array.isArray(value)?value.join(' / '):String(value??'—'))]));
const sourceList=(sources,key)=>sources.length?el('ul',{},sources.map(s=>el('li',{},key==='enemy'?s.siteName:key==='site'?s.enemyName:s.enemyName+' ／ '+s.siteName,' ★'+s.star,key?' ／ '+s.materialName:'', ' ／ '+s.dropPct+'%（候補値）'))):el('p',{class:'muted'},'判明した入手先はありません。');
function details(r,full){
 if(!r)return el('p',{class:'muted'},'該当する図鑑情報がありません。');
 const title=el('h2',{},r.name);
 if(tab==='equipment')return [title,el('p',{},'★'+r.star+' ／ '+r.category),
  el('h3',{},'品質別の基礎性能'),el('div',{class:'quality'},Array.from({length:4},(_,i)=>el('article',{},el('strong',{},'+'+i),r.quality_base[i]?desc(r.quality_base[i]):el('p',{class:'muted'},'未確認')))),
  el('h3',{},'固定特性'),desc(r.fixed),el('p',{class:'small muted'},'入手先はA3確定データとの接続後に表示します。')];
 if(tab==='magic')return [title,el('p',{},r.category+' ／ '+r.effect),el('div',{class:'quality'},r.variants.filter(v=>(!rank||v.rank===rank)&&(!group||v.group===group)).map(v=>el('article',{},el('strong',{},v.rankName+'・'+v.groupName),el('p',{},v.value+r.unit+' ／ 容量 '+v.cost),el('p',{class:'small'},'基礎解禁目安 ★'+v.minStar)))),r.note?el('p',{class:'small muted'},r.note):null,el('p',{class:'small muted'},'制作条件・固有解禁は工房の設計を参照。')];
 if(tab==='materials')return [title,el('p',{},(tierName[r.tier]??r.tier)+' ／ '+(full?'設計候補':r.collected?'入手済み':'入手先判明')),el('h3',{},'判明した入手先'),sourceList(r.sources)];
 return [title,el('h3',{},'判明した素材'),sourceList(r.sources,tab)];
}
function options(select,entries,value,label){render(select,el('option',{value:''},'すべて'),entries.map(([v,n])=>el('option',{value:v},n)));select.value=entries.some(x=>x[0]===value)?value:'';return select.value;}
function draw(){
 const full=$('full').checked;
 const visibleMaterials=projectMaterials(materials,history(),full);
 const rows=tab==='equipment'?projectEquipment(gear,gearRecord(),full):tab==='magic'?projectMagic(magic,new Set(magic.slice(0,3).map(x=>x.id)),full):tab==='materials'?visibleMaterials:sourceGroups(visibleMaterials,tab);
 const categories=[...new Set(rows.map(r=>r.category).filter(Boolean))].map(x=>[x,x]);
 const ranks=tab==='equipment'?[...new Set(rows.map(r=>r.star))].sort((a,b)=>a-b).map(x=>[String(x),'★'+x]):tab==='magic'||tab==='materials'?Object.entries(tierName).filter(([k])=>tab==='magic'||rows.some(r=>r.tier===k)):[];
 $('category-label').hidden=!categories.length;$('rank-label').hidden=!ranks.length;
 const groups=tab==='magic'?[...new Map(rows.flatMap(r=>r.variants.map(v=>[v.group,v.groupName]))).entries()]:[];
 $('group-label').hidden=!groups.length;group=options($('group'),groups,group);
 category=options($('category'),categories,category);rank=options($('rank'),ranks,rank);
 const list=searchRows(rows,query).filter(r=>(!category||r.category===category)&&(!rank||tab==='magic'||String(r.star??r.tier)===rank)&&(!group||r.variants?.some(v=>v.group===group)));
 const pages=Math.max(1,Math.ceil(list.length/24));page=Math.max(0,Math.min(pages-1,page));const entries=list.slice(page*24,page*24+24);
 selected=entries.some(r=>r.id===selected)?selected:entries[0]?.id;
 $('count').textContent='判明 '+rows.length+'件 ／ 該当 '+list.length+'件'+(full?'（設計全開示）':'');
 render($('paging'),el('button',{disabled:page===0,onclick:()=>{page--;draw();}},'前へ'),el('span',{},(page+1)+' / '+pages),el('button',{disabled:page===pages-1,onclick:()=>{page++;draw();}},'次へ'));
 render($('list'),entries.map(r=>el('button',{type:'button','aria-pressed':String(r.id===selected),onclick:()=>{selected=r.id;draw();}},r.star?'★'+r.star+' ':'' ,r.name,tab==='equipment'?' +'+r.highest:'')));
 render($('detail'),details(entries.find(r=>r.id===selected),full));
}
function reset(){page=0;selected=null;category='';rank='';group='';query='';$('query').value='';draw();}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;for(const other of document.querySelectorAll('[data-tab]'))other.setAttribute('aria-pressed',String(other===b));reset();};
$('query').oninput=e=>{if(!e.isComposing){query=e.target.value;page=0;draw();}};
$('query').oncompositionend=e=>{query=e.target.value;page=0;draw();};
$('category').onchange=e=>{category=e.target.value;page=0;draw();};
$('group').onchange=e=>{group=e.target.value;page=0;draw();};
$('rank').onchange=e=>{rank=e.target.value;page=0;draw();};
$('full').onchange=reset;
function status(){ $('status').textContent='読み込み済み: 装備 '+gear.length+'型 ／ 魔石 '+magic.length+'系統 ／ 固有素材 '+materials.rows.length+'種・入手先 '+materials.sources.length+'件'; }
for(const [id,apply] of [['equipment-file',doc=>{gear=equipmentModels(doc);}],['material-file',doc=>{materials=materialSources(doc);}]])$(id).onchange=async e=>{try{const f=e.target.files[0];if(!f)return;apply(JSON.parse(await f.text()));status();reset();}catch(err){$('status').textContent='読み込み失敗: '+err.message;}};
status();document.querySelector('[data-tab=equipment]').click();
