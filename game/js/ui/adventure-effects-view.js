import { magicImprintId,magicCoreId } from '../magic-stone-economy.js';
import { FIXED_QUANTITY_EXTRA_CHANCE,FIXED_CATEGORY_MULTIPLIERS,FIXED_PRECISE_MULTIPLIERS,FIXED_ARMOR_PART_MULTIPLIER } from '../fixed-equipment-drops.js?v=fixed-equipment-v1';
import { materialASite, jewelFamily, jewelId } from '../material-economy-a.js';
import { STONE_V3, stoneGrade, stoneFocusChance, equipStone, imprintStone, stoneFamily } from '../adventure-stones-v3.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { button, note, openSheet } from './expedition-ui.js?v=perf-step8-1';
import { ADVENTURE_DESIGN_V4 as design } from '../adventure-design-v4-data.js';
import { AFFIX_V4_GROUP_NAMES, V4_THEME_NAMES, affixV4Candidates, dungeonProfileV4 } from '../affix-design-v4.js';
import { adventureContextV4, adventureRequirementsV4, quoteAdventureEffectsV4, adventureSearchMatches,
  adventureSearchMultiplier, ADVENTURE_SLOTS_V4, ADVENTURE_COMBAT_KEYS_V4 } from '../adventure-effects-v4.js?v=perf-step8-1';
import { incenseMatchesStar, updateAdventureCombatV4 } from '../dungeon.js?v=perf-step8-1';
import { effectLabel } from '../equipment-effects.js?v=rarity-release-1';
import { DUNGEON_LOOT_CATEGORIES as categories } from '../dungeon-loot-profile.js';
import { materialIcon, materialIconKey, spriteIcon } from './item-icons.js?v=material-detail-1';

const labels={search:'装備大分類探索',quantity:'装備数量上昇',quality:'装備品質上昇',precise:'装備探索',enchant:'エンチャント指定',rarity:'レアリティ上昇',
  monster:'魔物探索',discovery:'ダンジョン探索',bounty:'賞金首探索',offense:'攻勢',
  element_guard:'属性結界',status_guard:'状態異常結界'};
const effectGroups = [
  { name: '報酬', tone: 'loot', keys: ['precise', 'enchant', 'rarity'] },
  { name: '探索', tone: 'search', keys: ['monster','discovery','bounty'] },
  { name: '戦闘', tone: 'combat', keys: ADVENTURE_COMBAT_KEYS_V4 },
];
// Use generic category art until the concrete material is known.
const materialEffectSprites = {search:'equipment-magic-stone',quantity:'equipment-magic-stone',quality:'star-luck-crystal',
  precise:'equipment-magic-stone', enchant:'imprint-stone',
  rarity:'star-luck-crystal', bounty:'adventure-jewel', offense:'adventure-jewel',
  element_guard:'adventure-jewel', status_guard:'adventure-jewel',
};
export function effectMaterialSprite(entry, paidStoneId) {
  if (!entry) return null;
  const stone = entry.stone ?? entry.stoneId ?? paidStoneId;
  if (stone) return materialIconKey(stone);
  if (entry.key === 'precise' && entry.target?.kind) return materialIconKey(equipStone(entry.target.kind));
  if (entry.key === 'enchant' && stoneFamily(entry.target)) return materialIconKey(imprintStone(stoneFamily(entry.target),0));
  const family = jewelFamily(entry.key,entry.target);
  if (family && (entry.key === 'bounty' || entry.target !== undefined)) return materialIconKey(jewelId(family));
  return materialEffectSprites[entry.key];
}
const armor={heavy:'重装',medium:'中装',light:'軽装'},parts={head:'頭',body:'胴',arm:'腕'};
const kinds={small_shield:'小盾',great_shield:'大盾',buckler:'小盾',round_shield:'円盾',kite_shield:'凧盾',tower_shield:'大盾',ring:'指輪',bracelet:'腕輪',necklace:'首飾り',charm:'お守り',small:'小盾',large:'大盾',shield:'盾'};
const offensive={physical:'物理',magic:'魔法',weakness:'弱点'};
const rawStock=game=>game.storage?.materials??{};
const stringKey=x=>JSON.stringify(x);
const matName=(data,id)=>data.materials.get(id)?.name??id;
function targetLabel(data,key,target){
  if(key==='search')return ({weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'アクセサリー'})[target.category];
  if(key==='precise'){
    const {category,kind,part}=target;
    if(category==='cloak'&&kind)return categories[category];
    const name=category==='cloak'?'マント':category==='weapon'?data.weaponTypes.get(kind)?.name:
      category==='armor'?armor[kind]:kinds[kind];
    return [categories[category]??({shield:'盾',cloak:'マント'})[category],kind?(name??kind):null,part?parts[part]:null].filter(Boolean).join('・');
  }
  if(key==='enchant')return effectLabel(data,target,{v4:true});
  if(key==='offense')return offensive[target];
  if(key==='element_guard')return data.elements.get(target)?.name??target;
  if(key==='status_guard')return AFFIX_V4_GROUP_NAMES[target];
  return '';
}
function entryLabel(data,e){return labels[e.key]+(e.target===undefined?'':'：'+targetLabel(data,e.key,e.target));}
function detail(ctx,e,showDuration=true){
  if(ctx.fixedEquipment){
    if(e.key==='search')return '抽選重み ×'+FIXED_CATEGORY_MULTIPLIERS[e.target.category];
    if(ctx.previousDrops&&['precise','quantity','quality'].includes(e.key))return '出発時の抽選条件を適用中';
    if(e.key==='precise')return '抽選重み ×'+(e.target.part?FIXED_ARMOR_PART_MULTIPLIER:FIXED_PRECISE_MULTIPLIERS[e.target.category]);
    if(e.key==='quantity')return '基本ドロップ1個ごとに'+Math.round(FIXED_QUANTITY_EXTRA_CHANCE*100)+'%で装備を1個追加';
    if(e.key==='quality')return '同じ★の抽選重み ＋2は2倍、＋3は3倍（踏破済み限定）';
  }
  if(e.key==='precise')return '対象の抽選重み ×'+adventureSearchMultiplier(e.target,e.key==='precise');
  if(e.key==='enchant'){
    const matched=dungeonProfileV4(ctx.siteId)?.theme===design.families[design.targets[e.target].family].theme;
    return '最初の付与枠 '+(e.stone||e.stoneId?Math.round(100*stoneFocusChance(stoneGrade(e.stone??e.stoneId),matched))+'%':(matched?'40／60／80%':'30／50／70%'))+'（対象装備のみ）';
  }
  const value = ({rarity:'共通装備のエピック以上 '+(e.stone||e.stoneId?STONE_V3.boost[stoneGrade(e.stone??e.stoneId)].slice(3).reduce((a,b)=>a+b,0)+'%':'25／38／50%')+'・踏破済み限定',monster:'未遭遇の編成 ×5・未討伐 ×3',discovery:'踏破時の発見率 +30pt ／ 上限100%',bounty:'遭遇率 +70pt ／ 上限80%',offense:e.target==='weakness'?'弱点 +20%':'ダメージ +15%',
    element_guard:'耐性 +30pt',status_guard:'耐性 +40pt'})[e.key];
  return showDuration && ADVENTURE_COMBAT_KEYS_V4.includes(e.key) ? `${value}・3戦` : value;
}
function effectInfo(data, ctx, entry, state, action = '', paidStoneId) {
  const group = (ctx.fixedEquipment?fixedGroups:effectGroups).find(({ keys }) => keys.includes(entry?.key));
  const target = entry?.target === undefined ? '' : targetLabel(data, entry.key, entry.target);
  return [
    el('span', { class: 'adventure-v4-icon', 'data-tone': group?.tone, 'aria-hidden': 'true' },
      entry ? (entry.key==='monster'?'🐾':entry.key==='discovery'?'🧭':spriteIcon(ctx.fixedEquipment&&['search','precise','quantity','quality'].includes(entry.key)?(entry.key==='quality'?'star-luck-crystal':'equipment-magic-stone'):effectMaterialSprite(entry,paidStoneId))) : '+'),
    el('span', { class: 'adventure-v4-copy' },
      el('strong', {}, entry ? labels[entry.key] : '空き枠', target ? el('span', {class:'adventure-v4-target'}, ` ／ ${target}`) : null),
      entry && state?.tone !== 'inactive' ? el('small', {}, detail(ctx, entry, state?.tone !== 'active')) : null),
    state || action ? el('span', { class: 'adventure-v4-meta' },
      state ? el('small', { class: 'adventure-v4-state', 'data-state': state.tone }, state.label) : null,
      action ? el('span', { class: 'adventure-v4-action' }, action) : null) : null,
  ];
}
const fixedGroups=[{name:'報酬',tone:'loot',keys:['search','precise','quantity','quality']},...effectGroups.slice(1)];
function options(data,ctx,key,others){
  if(ctx.fixedEquipment&&key==='search')return [...new Set(ctx.pool.map(r=>r.category))].map(category=>({category}));
  if(ctx.fixedEquipment&&key==='precise'){const map=new Map();for(const r of ctx.pool){if(r.category==='cloak')continue;const target={category:r.category,kind:r.kind};map.set(stringKey(target),target);if(r.category==='armor'){const t={...target,part:r.def.slot};map.set(stringKey(t),t);}}return [...map.values()];}
  if(key==='precise'){
    const rows=ctx.pool, unique=new Map();
    for(const row of rows){
      const category=row.category;
      const kind=category==='cloak'?'cloak':category==='armor'?(row.def.armorWeight??row.kind.split(':')[0]):row.kind;
      const t={category,kind};unique.set(stringKey(t),t);
    }
    return [...unique.values()];
  }
  if(key==='enchant'){
    const search=others.find(e=>e.key==='precise');
    const rows=search?ctx.pool.filter(row=>adventureSearchMatches(row,search.target,search.key==='precise')):ctx.pool;
    return [...new Set(rows.flatMap(row=>affixV4Candidates(row.def).map(t=>t.id)))];
  }
  if(key==='offense')return Object.keys(offensive);
  if(key==='element_guard')return Object.keys(design.otherEffects.element_guard);
  if(key==='status_guard')return Object.keys(design.statusGroups);
  return [undefined];
}
function quotePreview(data,game,ctx,selection,{departure=false}={}){
  const options={};
  const stock=rawStock(game);
  let requirements,quote,error;
  try{requirements=adventureRequirementsV4(ctx,selection);quote=quoteAdventureEffectsV4(game,ctx,selection,options);
    if(departure&&game.gold<quote.gold+data.worldRoutes.expeditionFee)throw Error('遠征費と追加効果の合計ゴールドが不足しています。');
  }catch(e){error=e.message;quote=null;}
  const gold=requirements?.reduce((n,r)=>n+r.gold,0);
  const fee = departure ? data.worldRoutes.expeditionFee : 0;
  const formatGold = amount => amount.toLocaleString() + ' G';
  const materialLine = (id, name, cost, owned) => el('div', { class: 'ex-line adventure-v4-material' },
    materialIcon(data.materials.get(id), id), el('span', {}, name), el('strong', {class:owned<cost?'error':null}, `必要 ${cost} ／ 所持 ${owned}`,owned<cost?'（不足 '+(cost-owned)+'）':null));
  const lines=[
    gold === undefined ? null : el('div', { class: 'adventure-v4-total' },
      el('span', {}, departure ? '出発時の合計' : '追加効果費用'), el('strong', {class:game.gold<fee+gold?'error':null}, formatGold(fee + gold),game.gold<fee+gold?'（不足 '+formatGold(fee+gold-game.gold)+'）':null)),
    note([departure ? `遠征費 ${formatGold(fee)}` : null,
      departure && gold !== undefined && gold > 0 ? `追加効果 ${formatGold(gold)}` : null,
      `所持 ${formatGold(game.gold)}`].filter(Boolean).join(' ／ ')),
    ...(!quote?(requirements??[]).filter(r=>r.fixedPayment).map(r=>materialLine(r.fixedPayment.id,matName(data,r.fixedPayment.id),r.fixedPayment.count,stock[r.fixedPayment.id]??0)):[]),
    ...(!quote?(requirements??[]).filter(r=>r.jewel).map(r=>materialLine(r.jewel.id,matName(data,r.jewel.id),r.jewel.count,stock[r.jewel.id]??0)):[]),
    ...(!quote?(requirements??[]).filter(r=>r.stones?.length).map(r=>{
      const label=entryLabel(data,r)+'：'+r.stones.map(id=>matName(data,id)+'（'+(stock[id]??0)+'個）').join(' または ')+' ×1';
      return el('div',{class:'ex-line adventure-v4-material'},
        el('span',{class:'adventure-v4-material-options'},[...new Set(r.stones.map(id=>materialIconKey(id)))].map(key=>spriteIcon(key))),el('span',{},label));
    }):[]),
    ...(quote?Object.entries(quote.materials).map(([id,n])=>materialLine(id,matName(data,id),n,stock[id]??0)):[]),
    error?el('p',{class:'error',role:'alert'},error):null];
  return {quote,options,view:el('div',{class:'adventure-v4-payment','aria-label':'消費内容'},lines)};
}
function editEffect(data,game,ctx,others,initial,apply,{field=false,overwrite=false,blocked=()=>false}={}){
  const sheet=openSheet(field?'戦闘追加効果':'追加効果の選択');
  let key=initial?.key??(field?'offense':'precise'),target=initial?.target,stone=initial?.stone;
  function draw(){
    const targets=options(data,ctx,key,others).filter(t=>{
      const e={key,...(t===undefined?{}:{target:t})};
      try{adventureRequirementsV4(ctx,[...others,e]);return !blocked(e);}catch{return false;}
    });
    if(!targets.some(t=>stringKey(t)===stringKey(target))){target=targets[0];stone=undefined;}
    const selected=targets.length?{key,...(target===undefined?{}:{target}),...(stone?{stone}:{})}:null;
    let requirement;
    if(selected)try{requirement=adventureRequirementsV4(ctx,[{key,...(target===undefined?{}:{target})}])[0];}catch{}
    if(stone&&!requirement?.stones?.includes(stone)){stone=undefined;if(selected)delete selected.stone;}
    const full=selected?[...others,selected]:others;
    const preview=quotePreview(data,game,ctx,full,{departure:!field});
    const chooseTarget=(t,i)=>el('option',{value:String(i),selected:stringKey(t)===stringKey(target)},targetLabel(data,key,t));
    const targetOptions=key==='enchant'?Object.entries(V4_THEME_NAMES).flatMap(([theme,name])=>{
      const choices = targets.flatMap((t,i)=>design.families[design.targets[t].family].theme===theme?[chooseTarget(t,i)]:[]);
      return choices.length ? [el('optgroup',{label:name},choices)] : [];
    }):targets.map(chooseTarget);
    const chooseEffect = k => el('option', { value: k, selected: k === key }, labels[k]);
    const effectOptions = field ? ADVENTURE_COMBAT_KEYS_V4.map(chooseEffect) : (ctx.fixedEquipment?fixedGroups:effectGroups).map(({ name, keys }) =>
      el('optgroup', { label: name }, keys.map(chooseEffect)));
    sheet.show([el('label',{class:'adventure-v4-control'},'効果',el('select',{class:'select','aria-label':'追加効果の種類',onchange:e=>{key=e.target.value;target=undefined;stone=undefined;draw();}},
      effectOptions)),
      targets.length&&target!==undefined?el('label',{class:'adventure-v4-control'},'対象',el('select',{class:'select','aria-label':'対象',onchange:e=>{target=targets[Number(e.target.value)];stone=undefined;draw();}},targetOptions)):null,
      !targets.length?note('この地点・他の枠との組み合わせでは選択できません。'):null,
      selected?el('div',{class:'adventure-v4-row'},effectInfo(data,ctx,selected,null,'',preview.quote?.slots.at(-1)?.stoneId)):null,
      requirement?.stones?.length>1?el('label',{class:'adventure-v4-control'},'使用する等級',el('select',{class:'select','aria-label':'使用する等級',onchange:e=>{stone=e.target.value||undefined;draw();}},[
        el('option',{value:'',selected:!stone},'自動選択（下級優先）'),
        ...requirement.stones.map(id=>el('option',{value:id,selected:stone===id},matName(data,id)+'（所持 '+(rawStock(game)[id]??0)+'）'))])):null,
      overwrite?note('現在の戦闘効果を上書きします。'):null,preview.view],
      [!field&&initial?button('枠を空にする',()=>{sheet.close();apply(null);}):null,
      button(field?'素材を消費して発動':'設定する',()=>{try{apply(selected,preview.quote,preview.options);sheet.close();}catch(e){sheet.show(el('p',{role:'alert',class:'error'},e.message),button('選び直す',draw));}},
        {class:'primary',disabled:!selected||(field&&!preview.quote)})]);
  }
  draw();
}
export function departureAdventureV4(data,session,node,state,onChange){
  const ctx=adventureContextV4(data,session.game,node.id);
  const entries=state.adventureSelection??=[];
  const preview=quotePreview(data,session.game,ctx,entries,{departure:true});
  const last=session.game.worldJourney?.lastDeparture?.adventureSelection;
  let firstPanel=null;
  if(!ctx.cleared&&ctx.fixedEquipment){
    const families=materialASite(node.id).imprint.map(([id])=>id);
    const family=families.includes(state.firstStoneChoice?.family)?state.firstStoneChoice.family:families[0];
    const firstStoneChoice={family};
    if(preview.quote)preview.quote.firstStoneChoice=firstStoneChoice;
    firstPanel=el('details',{class:'adventure-v4-payment'},el('summary',{},'初踏破報酬：'+matName(data,magicCoreId(ctx.star))+'・刻印素材'),el('label',{},'選ぶ刻印素材',el('select',{class:'select','aria-label':'刻印素材',onchange:e=>{state.firstStoneChoice={family:e.target.value};onChange();}},families.map(id=>el('option',{value:id,selected:id===family},data.materials.get(magicImprintId(id))?.name??STONE_V3.imprintNames[id]??id)))));
  }
  if(!ctx.cleared&&!ctx.fixedEquipment){
    const profile=materialASite(node.id);
    const kinds=profile.equip.map(([id])=>id);
    const families=profile.imprint.map(([id])=>id);
    const prev=state.firstStoneChoice??{};
    const kind=kinds.includes(prev.kind)?prev.kind:profile.equip[0][0];
    const family=families.includes(prev.family)?prev.family:profile.imprint[0][0];
    const firstStoneChoice={kind,family};
    if(preview.quote)preview.quote.firstStoneChoice=firstStoneChoice;
    const select=(label,key,choices,names)=>el('label',{class:'adventure-v4-control'},label,
      el('select',{class:'select','aria-label':label,onchange:e=>{state.firstStoneChoice={...firstStoneChoice,[key]:e.target.value};onChange();}},
      choices.map(id=>el('option',{value:id,selected:firstStoneChoice[key]===id},names[id]))));
    firstPanel=el('details',{class:'adventure-v4-payment'},el('summary',{},'初踏破報酬：',
      materialIcon(equipStone(kind)),STONE_V3.equipNames[kind]+'の魔石・',
      materialIcon(imprintStone(family,0)),STONE_V3.imprintNames[family]+'の下級刻印石'),
      select('装備魔石','kind',kinds,STONE_V3.equipNames),
      select('刻印石','family',families,STONE_V3.imprintNames));
  }
  const panel=el('section',{class:'ex-box ex-stack adventure-v4','aria-label':'冒険追加効果'},
    el('div',{class:'ex-title'},el('h3',{},el('span',{class:'ex-burner','aria-hidden':'true'}),'冒険追加効果',
      el('small',{class:'adventure-v4-count'},`${entries.length} / ${ADVENTURE_SLOTS_V4.length}`)),
      last?.length?button('前回の設定',()=>{state.adventureSelection=structuredClone(last).filter(e=>!ctx.fixedEquipment||!['rarity','enchant'].includes(e.key)).filter(e=>e.key!=='monster'||ctx.hasMonster).filter(e=>e.key!=='discovery'||ctx.hasDiscovery);onChange();},{class:'ex-link',disabled:session.readOnly}):null),
    el('div',{class:'adventure-v4-slots'},ADVENTURE_SLOTS_V4.map((_,i)=>{
      const entry = entries[i];
      const kind = (ctx.fixedEquipment?fixedGroups:effectGroups).find(({keys})=>keys.includes(entry?.key));
      return button(effectInfo(data,ctx,entry,kind?{label:kind.name,tone:kind.tone}:null,entry?'変更 ›':'追加 ›',preview.quote?.slots[i]?.stoneId),
      ()=>{const others=entries.filter((_,j)=>j!==i);editEffect(data,session.game,ctx,others,entry,e=>{
        const next=[...entries];if(e){next[i]=e;state.adventureSelection=next.filter(Boolean);}else{next.splice(i,1);state.adventureSelection=next;}onChange();
      });},{class:'adventure-v4-row',disabled:session.readOnly,
        'aria-label':`追加効果 枠${i+1} ${entry?entryLabel(data,entry)+'を変更':'空き枠に追加'}`});
    })),note('報酬・探索・戦闘から最大3枠。素材とゴールドは出発時に消費します。'),preview.view,firstPanel);
  return {panel,quote:preview.quote,options:preview.options,selection:entries};
}
export function fieldAdventureV4(data,session,refresh){
  const run=session.run,ctx=adventureContextV4(data,session.game,run.dungeonId);
  if(ctx.fixedEquipment)ctx.previousDrops=run.fixedEquipmentDropSite?.revision==null;
  const locked=run.adventureLockedSlotsV4??[];
  const slots = ADVENTURE_SLOTS_V4.map(slot => {
    const fixed = run.adventureEffectsV4?.[locked.indexOf(slot)];
    const current = run.incense?.[slot];
    const applies = run.adventureSiteV4 === run.dungeonId;
    const entry = fixed ?? (current?.battles > 0 ? combatEntry(current) : null);
    const inBand = entry && (fixed ? applies : incenseMatchesStar(current,ctx.star));
    const state = !entry ? null : !inBand ? { label: '対象外', tone: 'inactive' }
      : fixed ? { label: '出発時固定', tone: 'fixed' } : { label: `残り ${current.battles} 戦`, tone: 'active' };
    return { slot, fixed, entry, state };
  });
  function open(){
    const sheet=openSheet('冒険追加効果');
    sheet.show(el('div',{class:'adventure-v4-slots'},slots.map(({slot,fixed,entry,state},i)=>{
      if(fixed)return el('div',{class:'adventure-v4-row'},effectInfo(data,ctx,entry,state));
      return button(effectInfo(data,ctx,entry,state,entry?'変更 ›':'追加 ›'),()=>{
        sheet.close();editEffect(data,session.game,ctx,[],entry,(e,q,options)=>{
          if(session.readOnly||session.run!==run)throw Error('遠征状態が変わりました。');
          updateAdventureCombatV4(data,session,slot,e,q,options);refresh();
        },{field:true,overwrite:!!entry,blocked:e=>Object.entries(run.incense??{}).some(([k,v])=>k!==slot&&v.battles>0&&combatEntry(v).key===e.key&&(e.key==='offense'||combatEntry(v).target===e.target))});
      },{class:'adventure-v4-row',disabled:session.readOnly||!!run.battle||run.state!=='ready'||!!run.pendingLoot?.length,
        'aria-label':`追加効果 枠${i+1} ${entry?`${entryLabel(data,entry)} ${state.label} 変更`:'空き枠に追加'}`});
    })));
  }
  const configured = slots.filter(({entry})=>entry);
  return {icon:el('span',{class:'ex-burner','aria-hidden':'true'}),open,
    panel:configured.length?el('section',{class:'ex-box ex-stack adventure-v4','aria-label':'追加効果の状況'},
      el('div',{class:'ex-title'},el('h3',{},'追加効果の状況')),
      el('div',{class:'adventure-v4-slots'},configured.map(({entry,state})=>
        el('div',{class:'adventure-v4-row'},effectInfo(data,ctx,entry,state))))):null};
}
function combatEntry(x){
  return {key:x.key.startsWith('odmg:')?'offense':x.key.startsWith('eres:')?'element_guard':'status_guard',
    target:x.target==='weak'?'weakness':x.target};
}
