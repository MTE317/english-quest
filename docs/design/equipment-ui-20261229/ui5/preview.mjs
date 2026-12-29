import {el,render} from '../../../../game/js/dom.js?v=step9-debug-cleanup-1';
import {quoteA4,gradeForStar,gradeNames,categories,effectNames,candidateGearGroups} from './reward-model.mjs';
import {rewardBreakdown} from '../../../../game/js/ui/reward-summary.js';
const get=async url=>{const r=await fetch(url);if(!r.ok)throw Error('設計データがありません');return r.json();};
const [spec,ui,gear,material]=await Promise.all([
 get('../../equipment-magic-stones-20261229/drop-quality-a2-a4/a4/candidate.json'),get('./a4-ui-data.json'),get('../ui4/sample-equipment.json'),get('../ui4/sample-materials.json')]);
const models=gear.models;
let site=ui.sites[0],selection=[],cleared=false,reserved=0,gold=50000,search=4,luck=1,tab='departure',selected=null;
const v=document.getElementById('view');
const fmt=n=>Number(n).toLocaleString('ja-JP');
const categoryOptions=Object.entries(categories);
const select=(label,options,value,change)=>el('label',{},label,el('select',{'aria-label':label,onchange:e=>change(e.target.value)},options.map(([id,name])=>el('option',{value:id,selected:String(value)===String(id)},name))));
const number=(label,value,change)=>el('label',{},label,el('input',{type:'number',min:0,step:1,value,'aria-label':label,onchange:e=>change(Math.max(0,Math.floor(Number(e.target.value)||0)))}));
const update=(fn)=>{fn();draw();};
const materialName=id=>[...spec.material_ids.search,...spec.material_ids.quality].includes(id)?(spec.material_ids.search.includes(id)?'探索の結晶':'星運の魔晶石')+'（'+gradeNames[[...spec.material_ids.search,...spec.material_ids.quality].indexOf(id)%3]+'）':material.material_catalog.find(m=>m.id===id)?.name??id;
function departure(){
 const grade=gradeForStar(site.star),stock={[spec.material_ids.search[grade]]:search,[spec.material_ids.quality[grade]]:luck};
 const quote=quoteA4(spec,ui,site,selection,{cleared,stock,gold,reservedSlots:reserved});
 const options=key=>key==='search'?categoryOptions:ui.targets.filter(t=>t.star===site.star).map(t=>[t.id,t.name+'（重み×'+t.multiplier+'）']);
 const effectChoices=[['','空き枠'],...Object.entries(effectNames)];
 const slot=(i)=>{
  const entry=selection[i],key=entry?.key??'';
  return el('div',{class:'ui5-slot'},el('strong',{},'枠 '+(i+1)),select('効果 '+(i+1),effectChoices,key,k=>update(()=>{
    if(!k){selection.splice(i,1);return;}
    const target=k==='search'||k==='precise'?options(k)[0]?.[0]:undefined;
    selection[i]={key:k,...(target?{target}:{})};selection=selection.filter(Boolean);
  })),entry&&(key==='search'||key==='precise')?select('対象 '+(i+1),options(key),entry.target,target=>update(()=>{entry.target=target;})):null,
  key==='search'?el('small',{},'カテゴリ抽選重み ×'+spec.categoryMultiplier[entry.target]):key==='quantity'?el('small',{},'基礎装備1個ごとに25%で追加1個'):key==='quality'?el('small',{},'+0〜+3の重み：'+spec.qualityWeightMultipliers[grade].map(n=>'×'+n).join('／')+'（同★のみ。上位★は+0）'):null);
 };
 return [el('section',{class:'panel','aria-label':'出発条件'},el('h2',{},'ダンジョン選択'),
   select('★',Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)]),site.star,n=>update(()=>{site=ui.sites.find(s=>s.star===Number(n));selection=[];cleared=false;})),
   select('ダンジョン',ui.sites.filter(s=>s.star===site.star).map(s=>[s.id,s.name+'（'+s.battles+'戦）']),site.id,id=>update(()=>{site=ui.sites.find(s=>s.id===id);cleared=false;})),
   el('label',{},el('input',{type:'checkbox',checked:cleared,onchange:e=>update(()=>{cleared=e.target.checked;})}),' この地点を踏破済み'),
   el('div',{class:'ui5-two'},number('所持G',gold,n=>update(()=>{gold=n;})),select('他の追加効果で使用する枠',[[0,'0枠'],[1,'1枠'],[2,'2枠'],[3,'3枠']],reserved,n=>update(()=>{reserved=Number(n);selection=selection.slice(0,3-reserved);}))),
   el('div',{class:'ui5-two'},number('探索の結晶・'+gradeNames[grade],search,n=>update(()=>{search=n;})),number('星運の魔晶石・'+gradeNames[grade],luck,n=>update(()=>{luck=n;}))),
   !cleared?el('p',{class:'small muted'},'初踏破時：同帯の探索の結晶1個確定（候補仕様）'):null),
  el('section',{class:'panel','aria-label':'ドロップ追加効果'},el('h2',{},'追加効果 '+(selection.length+reserved)+' / 3枠'),Array.from({length:3-reserved},(_,i)=>slot(i)),
  reserved?el('p',{class:'small muted'},'他の効果 '+reserved+'枠（費用はこの試作の対象外）'):null),
  el('section',{class:'panel','aria-label':'消費内容'},el('h2',{},'ドロップ効果の見積'),
   el('div',{class:'ui5-cost'},quote.costs.map(c=>el('div',{class:'ui5-cost-row'},effectNames[c.key],el('strong',{},fmt(c.gold)+' G'))),quote.materials.map(m=>el('div',{class:'ui5-cost-row'},materialName(m.id),el('strong',{class:m.count>m.owned?'error':null},'必要 '+m.count+' ／ 所持 '+m.owned))),el('div',{class:'ui5-cost-row'},'合計',el('strong',{},fmt(quote.gold)+' G'))),
   quote.reasons.length?el('ul',{class:'error',role:'alert'},quote.reasons.map(m=>el('li',{},m.startsWith('素材不足：')?'素材不足：'+materialName(m.split('：')[1]):m))):el('p',{class:'small',role:'status'},'ドロップ効果の条件を満たしています'),
   el('p',{class:'small muted'},'遠征費・戦闘／探索効果の費用は含みません。'),el('button',{class:'primary',disabled:!quote.available,onclick:()=>update(()=>{tab='victory';selected=null;})},'報酬の表示例へ'))];
}
const first=models[0],second=models.find(m=>m.id!==first.id),mat=material.material_catalog[0], crystal=spec.material_ids.search[0];
const fixture={gold:420,gear:[{modelId:first.id,quality:2},{modelId:first.id,quality:2},{modelId:first.id,quality:0},{modelId:second.id,quality:1}],materials:[{id:mat.id,count:2},{id:crystal,count:2}],clearMaterials:[{id:crystal,count:1}],gathered:[{id:crystal,count:1}]};
const receipt={gold:fixture.gold,gear:fixture.gear,materials:[...fixture.materials,...fixture.gathered]};
function rewards(){
 const loot=tab==='return'?receipt:fixture,totals=rewardBreakdown(loot),groups=candidateGearGroups(loot.gear,models);
 const list=(label,rows)=>rows.length?el('section',{'aria-label':label},el('h3',{},label),rows.map(m=>el('div',{class:'ui5-reward-row'},el('span',{},materialName(m.id),m.id===mat.id?el('small',{class:'muted'},'（敵固有素材）'):null),el('strong',{},'×'+m.count)))):null;
 const active=groups.find(g=>g.model.id+':'+g.quality===selected);
 return [el('section',{class:'panel','aria-label':'報酬合計'},el('h2',{},tab==='return'?'遠征精算完了':'勝利！'),el('div',{class:'return-reward-summary'},el('strong',{},fmt(totals.gold)+' G'),el('span',{},'装備 '+totals.gearCount+'個'),el('span',{},'素材 '+totals.materialCount+'個'))),
 el('section',{class:'panel','aria-label':'獲得装備'},el('h3',{},'装備 '+totals.gearCount+'個・'+groups.length+'枠'),el('div',{class:'result-icon-grid'},groups.map(g=>el('button',{type:'button',class:'result-icon-tile','aria-pressed':String(g.model.id+':'+g.quality===selected),onclick:()=>update(()=>{selected=g.model.id+':'+g.quality;})},el('strong',{},'★'+g.model.star+' '+g.model.name),el('span',{class:'quality'},'品質 +'+g.quality),el('span',{},'×'+g.count)))),
 active?el('div',{class:'victory-loot-detail','aria-label':'装備の性能'},el('h4',{},active.model.name+' +'+active.quality),Object.entries(active.model.quality_base[active.quality]).map(([k,value])=>el('div',{class:'ui5-cost-row'},k,el('strong',{},value)))):null),
 el('section',{class:'panel'},list(tab==='return'?'持ち帰った素材':'戦闘ドロップ',totals.materials),list('踏破報酬',totals.clearMaterials),list('探索で発見',totals.gathered)),
 tab==='victory'?el('button',{class:'primary',onclick:()=>update(()=>{tab='return';selected=null;})},'帰還精算の表示例へ'):el('button',{onclick:()=>update(()=>{tab='departure';})},'出発条件へ')];
}
function draw(){for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));render(v,tab==='departure'?departure():rewards());}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>update(()=>{tab=b.dataset.tab;selected=null;});
draw();
