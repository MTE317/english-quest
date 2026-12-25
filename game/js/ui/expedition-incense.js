import { el, render } from '../dom.js?v=skill-growth-2';
import { alchemySearchTargets, alchemyGuardTargets, alchemyApplies, alchemyRangeLabel, INCENSE_SLOTS, combatIncenseEffect, incenseExclusive, OFFENSIVE_INCENSE } from '../alchemy-v2.js?v=shared-incense-3';
import { canUseWorldBountyLure, useIncense, combatIncenseSlots, incenseMatchesStar, selectSharedIncense } from '../dungeon.js?v=shared-incense-3';
import { button, note, openSheet } from './expedition-ui.js?v=shared-incense-3';

const labels = {combat:'枠1',combat2:'枠2',combat3:'枠3',reward:'探索・報酬',encounter:'遭遇調整'};
const categories = [['combat','戦闘補助'],['reward','探索・報酬'],['encounter','遭遇調整']];
const family = item => item?.alchemyV2?.slot;
const icon = category => el('span', { class: 'ex-burner ' + (category==='combat'?'element':category??'element'), 'aria-hidden': 'true' });
const matches = (target,[category,kind]) => category===target?.category&&kind===target?.kind;
const targetOf = ([category,kind]) => ({category,kind});
function blocked(item,node){
  if(!alchemyApplies(item.alchemyV2,node.rank))return 'この地点では効果なし';
  if(item.alchemyV2.key==='bounty'&&!canUseWorldBountyLure(node))return '対象の賞金首なし';
  return '';
}
function optionsFor(data,item,node){
  if(family(item)==='combat')return alchemyGuardTargets(data,item);
  if(item.effect==='alchemy_search')return alchemySearchTargets(data,item.alchemyV2.family==='search_precise',node.rank).map(o=>[targetOf(o),o[2]]);
  return [[undefined,'']];
}
const sameTarget=(a,b)=>typeof a==='object'&&a!==null?matches(a,[b?.category,b?.kind]):a===b;
const without=(plan,key)=>Object.fromEntries(Object.entries(plan).filter(([k])=>k!==key));
function validOptions(data,game,node,plan,key,item){
  return optionsFor(data,item,node).filter(([target])=>{
    try{selectSharedIncense(data,game,node,{...without(plan,key),[key]:{id:item.id,target}});return true;}
    catch{return false;}
  });
}
export function availableIncense(data,game,node,plan={}){
  const next={};
  for(const key of INCENSE_SLOTS){
    const requested=plan[key],item=data.items.get(requested?.id);
    if(!item||!family(item))continue;
    const options=validOptions(data,game,node,next,key,item);
    const chosen=requested.target===undefined?options[0]:options.find(([target])=>sameTarget(target,requested.target));
    if(chosen)next[key]={id:item.id,...(chosen[0]===undefined?{}:{target:chosen[0]})};
  }
  return next;
}
export const incenseForDeparture=plan=>({incenseSelection:plan});
export function previousIncense(last){
  if(last?.slots)return last.slots;
  // Existing v5 town saves may contain the former five choices. Keep combat order,
  // then reward/encounter only where a shared slot remains; never consume automatically.
  const plan={};
  for(const key of INCENSE_SLOTS){
    const chosen=last?.resistance?.[key];
    if(chosen)plan[key]=typeof chosen==='string'?{id:chosen}:chosen;
  }
  for(const [id,target] of [[last?.alchemy?.rewardId,last?.alchemy?.searchTarget],[last?.alchemy?.encounterId,undefined]]){
    const key=INCENSE_SLOTS.find(k=>!plan[k]);
    if(key&&id)plan[key]={id,target};
  }
  return plan;
}
function duration(item){
  if(family(item)==='combat')return (item.battles??3)+'戦'+(item.effect===OFFENSIVE_INCENSE?'・'+alchemyRangeLabel(item.alchemyV2):'');
  return item.alchemyV2.key==='bounty'?'今回の入場のみ':'遠征中・'+alchemyRangeLabel(item.alchemyV2);
}
function description(data,item,node,target){
  const guard=alchemyGuardTargets(data,item).find(([id])=>id===target);
  if(guard)return item.effect===OFFENSIVE_INCENSE?guard[1]:guard[1]+'耐性＋'+item.value+'pt';
  const choice=optionsFor(data,item,node).find(([id])=>target!==undefined&&sameTarget(id,target));
  return choice?'探索対象　'+choice[1]:item.description?.replace(/（\d+戦）$/,'');
}
function activeEntry(run,key){
  if(run.alchemySlots)return run.alchemySlots[key]??combatIncenseSlots(run)[key];
  if(key==='reward')return run.dropIncense??run.alchemyReward;
  if(key==='encounter')return run.alchemyEncounter;
  return combatIncenseSlots(run)[key];
}
function locked(run,key){
  return !!run&&(!!run.alchemySlots?.[key]||(!run.alchemySlots&&['reward','encounter'].includes(key)));
}
function fieldKeys(run){
  // Preserve effects of an expedition already underway when this update arrives.
  return run&&!run.alchemySlots?[...INCENSE_SLOTS,...['reward','encounter'].filter(k=>activeEntry(run,k))]:INCENSE_SLOTS;
}
function activeRow(data,run,node,key){
  const active=activeEntry(run,key);
  if(!active)return null;
  const item=data.items.get(active.itemId??active.id);
  const status=active.battles?`残り${active.battles}戦${incenseMatchesStar(active,node?.rank)?'':'・対象外'}`:active.used?'使用済み・枠固定':
    (active.minStar||active.star)&&!alchemyApplies(active,node?.rank)?'対象外・枠固定':'遠征中';
  const target=active.battles?active.target:active.category?{category:active.category,kind:active.kind}:undefined;
  return el('div',{class:'ex-line'},icon(family(item)),el('div',{},item?.name??active.name??labels[key],
    item?note(description(data,item,node,target)):null),status);
}

// Departure choices are drafts; only combat incense can be replaced or refilled in the field.
function picker(data,session,node,plan,initial,apply){
  const {game,run}=session,keys=fieldKeys(run),sheet=openSheet('お香の設定');
  let draft={...plan};
  function fieldOptions(item,key){
    // The game enforces the shared cap and effect exclusivity again when burning.
    const used=new Set(Object.entries(combatIncenseSlots(run)).filter(([k])=>k!==key).map(([,v])=>incenseExclusive(v)));
    return alchemyGuardTargets(data,item).filter(([target])=>!used.has(incenseExclusive(combatIncenseEffect(data,item,target))));
  }
  function burn(item,key,choices){
    let target=choices[0]?.[0];
    const old=activeEntry(run,key);
    sheet.show([el('strong',{},item.name+' ×1'),note(description(data,item,node)+'・'+duration(item)),
      el('label',{},item.effect===OFFENSIVE_INCENSE?'攻勢の種類':'耐性の対象',
        el('select',{class:'select',onchange:e=>{target=e.target.value;}},choices.map(([id,name])=>el('option',{value:id},name)))),
      old?el('p',{class:'error'},(data.items.get(old.itemId)?.name??'戦闘のお香')+'の残り'+old.battles+'戦を上書きします。'):null,
      button(old?'上書きして焚く':'1個使って焚く',()=>{
        if(session.run!==run||session.readOnly||run.battle)return;
        try{useIncense(data,session,item.id,target,key);sheet.close();apply();}
        catch(e){sheet.show(e.message);}
      },{class:'primary',disabled:!choices.length})],button('選び直す',()=>draw(key)));
  }
  function draw(key){
    const tabs=el('div',{class:'ex-tabs ex-incense-tabs'},keys.map(k=>button(labels[k],()=>draw(k),{'aria-pressed':String(k===key)})));
    if(locked(run,key)){
      sheet.show([tabs,note('出発時専用のお香です。この枠は遠征終了まで変更できません。'),activeRow(data,run,node,key)]);
      return;
    }
    const items=Object.keys(game.items).map(id=>data.items.get(id)).filter(item=>item&&game.items[item.id]>0&&categories.some(([k])=>k===family(item))&&(!run||family(item)==='combat'))
      .sort((a,b)=>Number(!!blocked(a,node))-Number(!!blocked(b,node))||(a.alchemyV2.grade??0)-(b.alchemyV2.grade??0));
    function select(item,options){
      if(run)return burn(item,key,options);
      if(!item)delete draft[key];
      else{
        const target=options.find(([v])=>item.id===draft[key]?.id&&sameTarget(v,draft[key]?.target))?.[0]??options[0][0];
        draft[key]={id:item.id,...(target===undefined?{}:{target})};
      }
      draw(key);
    }
    function row(item){
      const selected=draft[key]?.id===item.id;
      const options=run?fieldOptions(item,key):validOptions(data,game,node,draft,key,item);
      const reason=blocked(item,node)||(!options.length?'在庫不足・他の枠と効果が重複':'');
      const target=draft[key]?.target;
      return [button([icon(family(item)),el('div',{},item.name,note(description(data,item,node,selected?target:undefined)),note(`${reason||duration(item)} ・ 所持 ${game.items[item.id]}`)),
        run?'焚く':selected?'✓ 選択中':'選択'],()=>select(item,options),{class:'ex-line',disabled:!!reason||session.readOnly,'aria-pressed':run?null:String(selected)}),
        selected&&options.some(([v])=>v!==undefined)?el('label',{},family(item)==='reward'?'探索対象':item.effect===OFFENSIVE_INCENSE?'攻勢の種類':'耐性の対象',
          el('select',{class:'select',onchange:e=>{draft[key].target=options[e.target.selectedIndex][0];draw(key);}},options.map(([v,name])=>el('option',{value:typeof v==='string'?v:undefined,selected:sameTarget(v,target)},name)))):null];
    }
    sheet.show([tabs,note(run?'選んだ空き枠・戦闘枠だけで焚き直せます。':'全カテゴリ共通で最大3個。出発時に各1個消費します。'),
      run?activeRow(data,run,node,key):button('使用しない',()=>select(null),{'aria-pressed':String(!draft[key])}),
      items.length?categories.flatMap(([category,label])=>{const group=items.filter(i=>family(i)===category);return group.length?[el('strong',{},label),...group.map(row)]:[];}):note('使用できる香はありません。道具屋で調合できます。')],
      run?undefined:button('設定を反映',()=>{apply(availableIncense(data,game,node,draft));sheet.close();},{class:'primary'}));
  }
  draw(initial);
}
export function prepareIncense(data,session,node,state){
  const game=session.game,last=game.worldJourney.lastDeparture,box=el('section',{class:'ex-box ex-stack'});
  function draw(plan,message=''){
    state.plan=availableIncense(data,game,node,plan);
    const count=Object.keys(state.plan).length,open=key=>picker(data,session,node,state.plan,key,draw);
    render(box,el('div',{class:'ex-title'},el('h3',{},`お香の準備　${count} / 3`),button('設定する ›',()=>open(INCENSE_SLOTS[0]),{class:'ex-link'})),
      el('div',{class:'ex-slots ex-slots-three'},INCENSE_SLOTS.map(key=>{
        const selection=state.plan[key],item=data.items.get(selection?.id);
        return button([icon(family(item)),el('div',{},note(labels[key]),item?.name??'＋ 選択する',item?note(description(data,item,node,selection.target)):null)],()=>open(key),{'aria-pressed':String(!!item)});
      })),
      el('div',{class:'ex-title'},note('全カテゴリ共通3枠・出発時に各1個消費'),button('前回のお香を呼び出す',()=>{
        const previous=previousIncense(last),restored=availableIncense(data,game,node,previous);
        draw(restored,'所持していて、この地点で有効な香を最大3枠まで設定しました。');
      },{class:'ex-link',disabled:!last?.slots&&!last?.alchemy})),message?el('small',{role:'status'},message):null);
  }
  draw(state.plan);return box;
}
export function fieldIncense(data,session,node,refresh){
  const run=session.run,keys=fieldKeys(run);
  const open=()=>picker(data,session,node,{},keys.find(k=>!locked(run,k))??keys[0],refresh);
  const rows=keys.map(k=>activeRow(data,run,node,k)).filter(Boolean);
  return {open,panel:rows.length?el('section',{class:'ex-box'},
    el('div',{class:'ex-title'},el('h3',{},'発動中のお香'),button('確認・変更 ›',open,{class:'ex-link'})),rows):null,icon:icon('combat')};
}
