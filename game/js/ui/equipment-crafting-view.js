// Equipment-only workshop. The existing magic-stone workshop remains intact.
import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { FIXED_EQUIPMENT_SCHEMA } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { magicStoneReturnedStar } from '../magic-stone-unlocks.js';
import { visibleEquipmentRecipes, defaultEquipmentChoice, quoteEquipmentCraft, executeEquipmentCraft,
  equipmentCraftTarget,setEquipmentCraftTarget,equipmentEverCrafted } from '../crafting-recipes-v1.js';
import { fixedGearView } from './fixed-equipment-bridge.js?v=collection-xp-d-1';
import { fixedGearHeading, fixedGearDetails, fixedDisplayName } from './fixed-gear-card.js?v=equipment-names-magic-1';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { magicMaterialPresentation } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';

const categories=[['weapon','武器'],['armor','防具・盾・マント'],['accessory','装飾品'],['all','全装備']];
const routeNames={normal:'通常',special:'固有派生',advance:'先行制作',boss:'ボス固有'};
const fmt=n=>n.toLocaleString('ja-JP');
const note=s=>el('small',{class:'muted'},s);
const btn=(label,onclick,disabled=false,attrs={})=>el('button',{type:'button',onclick,disabled,...attrs},label);
const select=(label,options,value,onChange)=>el('label',{},label,el('select',{'aria-label':label,onchange:e=>onChange(e.target.value)},options.map(([v,n])=>el('option',{value:v,selected:String(v)===String(value)},n))));
const sameChoice=(a,b)=>a&&b&&a.itemId===b.itemId&&a.routeId===b.routeId&&a.optionId===b.optionId;
const pageSize=24;

export function equipmentCraftingWorkshop(data,session,state,refresh){
  const root=el('section',{class:'stone-ui equipment-crafting-workshop','aria-label':'装備制作'});
  const game=session.game,editable=!session.readOnly&&!session.inDungeon;
  const progress=magicStoneReturnedStar(data,game),all=visibleEquipmentRecipes(data,game);
  const stars=[...new Set(all.map(r=>r.star))].sort((a,b)=>a-b);
  const weaponTypes=[...data.weaponTypes].map(([id,def])=>[id,def.name]);
  state.category??='all';state.weapon??='';
  if(!stars.includes(state.star)||state.star===state.lastProgress&&progress!==state.lastProgress)state.star=stars.includes(progress)?progress:stars[0];
  state.lastProgress=progress;
  const gearView=id=>fixedGearView(data,{id,uid:1,quality:0,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
  const owned=id=>game.storage.gear.filter(g=>g.id===id).length+game.party.flatMap(m=>Object.values(m.equip??{})).filter(g=>g?.id===id).length;
  const update=(key,value)=>{state[key]=value;if(key==='category'&&value!=='weapon')state.weapon='';state.id=null;state.choice=null;state.qty=1;state.page=0;draw();};
  const changeTarget=choice=>{
    if(!editable)return;
    const t=equipmentCraftTarget(data,session.game);
    if(choice&&t&&!sameChoice(t.target,choice)&&!confirm('現在の制作目標を変更しますか？'))return;
    try{session.transactTown(g=>setEquipmentCraftTarget(data,g,choice));refresh();}catch(e){alert(e.message);}
  };
  function draw(){
    const goal=equipmentCraftTarget(data,game);
    const selectedRows=all.filter(r=>r.star===state.star&&(state.category==='all'||state.category===r.model.category||state.category==='armor'&&['armor','shield','cloak'].includes(r.model.category))
      &&(state.category!=='weapon'||!state.weapon||r.model.subtype===state.weapon))
      .map(row=>({...row,defaultChoice:defaultEquipmentChoice(data,game,row.id)}))
      .map(row=>({...row,ok:quoteEquipmentCraft(data,game,row.defaultChoice).affordable}))
      .filter(row=>!state.only||row.ok);
    if(state.category==='weapon'){
      const order=new Map(weaponTypes.map(([id],i)=>[id,i]));
      selectedRows.sort((a,b)=>(order.get(a.model.subtype)??99)-(order.get(b.model.subtype)??99));
    }
    const index=selectedRows.findIndex(r=>r.id===state.id);
    state.page=index>=0?Math.floor(index/pageSize):Math.min(state.page??0,Math.max(0,Math.ceil(selectedRows.length/pageSize)-1));
    const page=selectedRows.slice(state.page*pageSize,(state.page+1)*pageSize);
    const selected=selectedRows[index]??page[0];
    state.id=selected?.id??null;
    if(!selected||state.choice?.itemId!==selected.id){state.choice=selected?.defaultChoice??null;state.qty=1;}
    const details=selected&&el('section',{class:'panel stone-detail','aria-live':'polite'});
    function pick(row){state.id=row.id;state.choice=row.defaultChoice;state.qty=1;draw();}
    const filter=el('div',{class:'stone-filters'},
      select('装備分類',categories,state.category,v=>update('category',v)),
      select('装備★',stars.map(star=>[star,'★'+star]),state.star,v=>update('star',Number(v))),
      state.category==='weapon'&&select('武器種',[['','全武器種'],...weaponTypes],state.weapon,v=>update('weapon',v)),
      el('label',{class:'stone-check'},el('input',{type:'checkbox',checked:!!state.only,onchange:e=>update('only',e.target.checked)}),'制作可能のみ'));
    const tiles=el('div',{class:'stone-grid','aria-label':'装備制作一覧'},page.map(row=>{
      const g=gearView(row.id),count=owned(row.id);
      return btn([fixedGearHeading(g,{catalog:true,compact:true,count:1}),
        note(row.routes.map(r=>routeNames[r.type]).join('／')),
        note(Object.entries(g.base).slice(0,2).map(([k,n])=>({weapon:'武器威力',spell:'魔法補助',hp:'HP',mp:'MP',str:'筋力',dex:'器用さ',mag:'魔力',mnd:'精神',def:'物防',res:'魔防',spd:'速度',luk:'運'}[k]??k)+' '+n).join(' ／ ')),
        equipmentEverCrafted(data,game,row.id)&&note('制作済み'),count>0&&note('所持 '+count+'個'),el('small',{class:row.ok?'stone-ok':'muted'},row.ok?'制作可':'素材・G不足')],
        ()=>pick(row),false,{class:'stone-tile'+(row.ok?'':' unavailable'),'aria-pressed':String(row===selected)});
    }));
    const pager=selectedRows.length>pageSize&&el('div',{class:'stone-pager'},
      btn('‹',()=>{state.id=null;state.page--;draw();},state.page===0,{'aria-label':'前のページ'}),
      note((state.page+1)+'ページ目'),btn('›',()=>{state.id=null;state.page++;draw();},(state.page+1)*pageSize>=selectedRows.length,{'aria-label':'次のページ'}));
    const goalView=goal&&el('div',{class:'panel'},el('strong',{},'制作目標：'+fixedDisplayName(goal.model.name)),
      goal.option.ingredients.map(m=>{const p=magicMaterialPresentation(data,game,m.id);return el('div',{class:'ex-line'},materialIcon(p.iconId),p.label+' '+(game.storage.materials[m.id]??0)+' / '+m.qty);}),
      btn('目標解除',()=>changeTarget(null),!editable));
    if(selected&&details){
      const route=selected.routes.find(r=>r.id===state.choice?.routeId)??selected.routes[0];
      const option=route.options.find(o=>o.id===state.choice?.optionId)??route.options[0];
      state.choice={itemId:selected.id,routeId:route.id,optionId:option.id,qty:state.qty??1};
      const q=quoteEquipmentCraft(data,game,state.choice),g=gearView(selected.id);
      const qty=n=>{state.qty=n;draw();};
      const labelOption=o=>o.ingredients.map(m=>magicMaterialPresentation(data,game,m.id).label+' ×'+m.qty).join(' ＋ ');
      function craft(){
        const text=fixedDisplayName(g.name)+'を'+q.qty+'個制作しますか？\n必要G：'+fmt(q.gold)+'\n'+q.materials.map(m=>magicMaterialPresentation(data,game,m.id).label+' ×'+m.qty).join('\n')
          +(q.conflicts.length?'\n制作目標に必要な素材が不足します。':'');
        if(!confirm(text))return;
        try{session.transactTown(draft=>executeEquipmentCraft(data,draft,state.choice,q.token));state.made=fixedDisplayName(g.name)+'を'+q.qty+'個制作しました。';state.qty=1;refresh();}catch(e){alert(e.message);}
      }
      render(details,fixedGearHeading(g,{catalog:true}),fixedGearDetails(data,g,{heading:false}),
        note('装備条件：Lv.'+g.requiredLevel+'（制作時のLv制限なし）'),
        note((equipmentEverCrafted(data,game,selected.id)?'制作済み':'未制作')+' ／ 所持 '+owned(selected.id)+'個'),
        selected.routes.length>1&&select('制作経路',selected.routes.map(r=>[r.id,routeNames[r.type]+'（素材★'+r.sourceStar+'）']),route.id,v=>{state.choice=defaultEquipmentChoice(data,game,selected.id,v);state.qty=1;draw();}),
        note('素材の★：'+route.sourceStar),
        route.options.length>1&&select('素材の組み合わせ',route.options.map((o,i)=>[o.id,'組み合わせ '+(i+1)+'：'+labelOption(o)]),option.id,v=>{state.choice.optionId=v;state.qty=1;draw();}),
        el('div',{class:'stone-costs'},el('ul',{},q.materials.map(m=>{const p=magicMaterialPresentation(data,game,m.id);return el('li',{},materialIcon(p.iconId),el('div',{class:'stone-material'},p.label,
          p.sites?.map(s=>note(s.name+'・'+s.enemyName)),p.regions?.length&&!p.sites?.length&&p.regions.map(r=>note('入手地域：'+r.name+(r.unlocked?'':'（未解放地域）')))),
          el('strong',{class:m.missing?'error':'stone-ok'},'所持 '+fmt(m.owned)+' / 必要 '+fmt(m.qty)));})),
          el('div',{},el('div',{class:'stone-qty'},btn('−',()=>qty(q.qty-1),q.qty<=1),el('output',{'aria-label':'制作数'},q.qty),btn('＋',()=>qty(q.qty+1),q.qty>=q.maxCraftable),btn('MAX',()=>qty(q.maxCraftable),q.maxCraftable<=q.qty)),
            el('p',{},'制作費 '+fmt(q.gold)+' G ／ 所持 '+fmt(q.goldOwned)+' G',q.affordable&&note(' 残り '+fmt(q.goldOwned-q.gold)+' G')),
            q.conflicts.length>0&&note('制作目標に必要な素材が不足します。'),
            btn(q.affordable?'制作する':'素材・G不足',craft,!editable||!q.affordable,{class:'stone-action'}),
            btn(sameChoice(goal?.target,state.choice)?'目標に設定済み':'この組み合わせを制作目標にする',()=>changeTarget(state.choice),!editable||!!sameChoice(goal?.target,state.choice)))));
    }
    const made=state.made;delete state.made;
    render(root,made&&el('p',{role:'status',class:'stone-success'},made),game.craftingTargetInvalidatedV1&&note('以前の制作目標は変更されたレシピのため解除されました。'),goalView,
      el('div',{class:'panel'},filter,selectedRows.length?tiles:note('条件に合う装備はありません。'),pager),details);
  }
  draw();return root;
}
