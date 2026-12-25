import { el, render } from '../dom.js?v=skill-growth-2';
import { alchemySearchTargets, alchemyGuardTargets, alchemyApplies, alchemyRangeLabel, COMBAT_INCENSE_SLOTS, combatIncenseEffect, incenseExclusive, OFFENSIVE_INCENSE } from '../alchemy-v2.js?v=combat-incense-3';
import { canUseWorldBountyLure, incenseSlot, useIncense, combatIncenseSlots, incenseMatchesStar } from '../dungeon.js?v=combat-incense-3';
import { button, note, openSheet } from './expedition-ui.js?v=combat-incense-3';

const slots = { combat:'戦闘補助', combat2:'戦闘補助2', combat3:'戦闘補助3', reward:'探索・報酬', encounter:'遭遇調整', element:'属性耐性', status:'状態異常耐性' };
const slotKeys = data => data.alchemyConsolidated ? [...COMBAT_INCENSE_SLOTS,'reward','encounter'] : ['reward','encounter','element','status'];
const slotOf = item => incenseSlot(item) ?? item?.alchemyV2?.slot;
const combatKey=key=>COMBAT_INCENSE_SLOTS.includes(key);
const slotFamily=key=>combatKey(key)?'combat':key;
const targetKey=key=>key==='combat'?'guardTarget':'guardTarget'+key.slice(6);
function availableTargets(data,item,entries){
  const used=new Set(entries.filter(Boolean).map(incenseExclusive));
  return alchemyGuardTargets(data,item).filter(([target])=>!used.has(incenseExclusive(combatIncenseEffect(data,item,target))));
}
const selectedEffects=(data,plan,except)=>COMBAT_INCENSE_SLOTS.filter(k=>k!==except&&plan[k]&&plan[targetKey(k)])
  .map(k=>combatIncenseEffect(data,data.items.get(plan[k]),plan[targetKey(k)]));

const departureOnly = key => key === 'reward' || key === 'encounter';
const icon = key => el('span', { class: 'ex-burner ' + (combatKey(key)?'element':key), 'aria-hidden': 'true' });

function blocked(item, node) {
  if (!item.alchemyV2) return '';
  if (!alchemyApplies(item.alchemyV2,node.rank)) return 'この地点では効果なし';
  if (item.alchemyV2.key === 'bounty' && !canUseWorldBountyLure(node)) return '対象の賞金首なし';
  return '';
}

function targets(data, item, node) {
  return item?.effect === 'alchemy_search'
    ? alchemySearchTargets(data, item.alchemyV2.family === 'search_precise', node?.rank ?? item.alchemyV2.minStar ?? item.alchemyV2.star) : [];
}
const matches = (target, [category, kind]) => category === target?.category && kind === target?.kind;
const targetOf = ([category, kind]) => ({ category, kind });

export function availableIncense(data, game, node, plan = {}) {
  const next = {}, stock={};
  for (const key of slotKeys(data)) {
    const item = data.items.get(plan[key]);
    if (!item||slotOf(item)!==slotFamily(key)||!(game.items[item.id]>(stock[item.id]??0))||blocked(item,node))continue;
    if(combatKey(key)){
      const options=availableTargets(data,item,selectedEffects(data,next,key));
      const requested=plan[targetKey(key)];
      const choice=requested?options.find(([id])=>id===requested):options[0];
      if(!choice)continue;
      next[targetKey(key)]=choice[0];
    }
    next[key]=item.id;stock[item.id]=(stock[item.id]??0)+1;
  }
  const options = targets(data, data.items.get(next.reward),node);
  if (options.length) next.target = targetOf(options.find(t => matches(plan.target, t)) ?? options[0]);
  return next;
}

export function incenseForDeparture(plan) {
  const combat=Object.fromEntries(COMBAT_INCENSE_SLOTS.filter(k=>plan[k]).map(k=>[k,{id:plan[k],target:plan[targetKey(k)]}]));
  return {
    alchemySelection: { rewardId: plan.reward, encounterId: plan.encounter, searchTarget: plan.target },
    resistanceIncense: Object.keys(combat).length?combat:{ element: plan.element, status: plan.status },
  };
}

function duration(item) {
  if (!departureOnly(slotOf(item))) return (item.battles ?? 3) + '戦'+(item.effect===OFFENSIVE_INCENSE?'・'+alchemyRangeLabel(item.alchemyV2):'');
  return item.alchemyV2.key === 'bounty' ? '今回の入場のみ' : `遠征中・${alchemyRangeLabel(item.alchemyV2)}`;
}

function description(data, item, target, node, guardTarget) {
  const guard=alchemyGuardTargets(data,item).find(([id])=>id===guardTarget);
  if(guard)return item.effect===OFFENSIVE_INCENSE?guard[1]:guard[1]+'耐性＋'+item.value+'pt';
  const choice = targets(data, item,node).find(t => matches(target, t));
  return choice ? '探索対象　' + choice[2] : item.description?.replace(/（\d+戦）$/, '');
}

// 出発前は確定するまで仮選択。遠征中は戦闘のお香だけをその場で消費する。
function picker(data, session, node, plan, initial, apply) {
  const { game, run } = session;
  const keys=slotKeys(data);
  let draft = { ...plan };
  const sheet = openSheet('お香の設定');
  function burn(item, key) {
    const active=combatIncenseSlots(run);
    const old=combatKey(key)?active[key]:run.incense?.[key];
    const choices=combatKey(key)?availableTargets(data,item,Object.entries(active).filter(([k])=>k!==key).map(([,v])=>v)):[];
    let target=choices[0]?.[0];
    sheet.show([
      el('strong', {}, item.name + ' ×1'), note(description(data, item) + '・' + duration(item)),
      choices.length?el('label',{},item.effect===OFFENSIVE_INCENSE?'攻勢の種類':'耐性の対象',el('select',{class:'select',onchange:e=>{target=e.target.value;}},choices.map(([id,name])=>el('option',{value:id},name)))):null,
      old ? el('p', { class: 'error' }, (data.items.get(old.itemId)?.name??'戦闘のお香')+'の残り'+old.battles+'戦を上書きします。') : null,
      button(old ? '上書きして焚く' : '1個使って焚く', () => {
        if (session.run !== run || session.readOnly || run.battle) return;
        try {
          useIncense(data, session, item.id,target,combatKey(key)?key:undefined);
          sheet.close();
          apply();
        } catch (e) { sheet.show(e.message); }
      }, { class: 'primary', disabled:combatKey(key)&&!choices.length }),
    ], button('選び直す', () => draw(key)));
  }
  function draw(key) {
    const locked = run && departureOnly(key);
    const items = Object.keys(game.items).map(id => data.items.get(id))
      .filter(item => item && game.items[item.id] > 0 && slotOf(item) === slotFamily(key))
      .sort((a, b) => Number(!!blocked(a, node)) - Number(!!blocked(b, node)) ||
        (a.alchemyV2?.grade ?? a.alchemyV2?.star ?? 0) - (b.alchemyV2?.grade ?? b.alchemyV2?.star ?? 0));
    const tabs = el('div', { class: 'ex-tabs ex-incense-tabs' }, keys.map(k => button(slots[k], () => draw(k),
      { 'aria-pressed': String(k === key) })));
    if (locked) {
      sheet.show([tabs, note('この枠は出発時のみ設定できます。'), activeRow(data, run, node, key) ?? '使用していません。']);
      return;
    }
    const select = item => {
      if (run) return burn(item, key);
      const next={...draft,[key]:item?.id};
      if(combatKey(key)){
        if(item){
          const options=availableTargets(data,item,selectedEffects(data,draft,key));
          next[targetKey(key)]=options.find(([id])=>item.id===draft[key]&&id===draft[targetKey(key)])?.[0]??options[0]?.[0];
        }else delete next[targetKey(key)];
      }
      draft = availableIncense(data, game, node, next);
      draw(key);
    };
    const rows = items.map(item => {
      const selected = draft[key] === item.id;
      const existing=run?Object.entries(combatIncenseSlots(run)).filter(([k])=>k!==key).map(([,v])=>v):selectedEffects(data,draft,key);
      const reserved=!run?keys.filter(k=>k!==key&&draft[k]===item.id).length:0;
      const possible=combatKey(key)?availableTargets(data,item,existing):[];
      const reason = blocked(item,node)||(reserved>=game.items[item.id]?'他の枠で使用予定':combatKey(key)&&!possible.length?'他の枠と効果が重複':'');
      const options = selected ? targets(data, item,node) : [];
      const guardOptions=selected?possible:[];
      return [button([icon(key), el('div', {}, item.name, note(description(data, item, selected && draft.target,node,selected&&draft[targetKey(key)])),
        note(`${reason || duration(item)} ・ 所持 ${game.items[item.id]}`)),
        run ? '焚く' : selected ? '✓ 選択中' : '選択'], () => select(item),
      { class: 'ex-line', disabled: !!reason || session.readOnly, 'aria-pressed': run ? null : String(selected) }),
      options.length ? el('label', {}, '探索対象', el('select', { class: 'select', onchange: event => {
        draft.target = targetOf(options[event.target.selectedIndex]);
        draw(key);
      } }, options.map(option => el('option', { selected: matches(draft.target, option) }, option[2])))) : null,
      guardOptions.length?el('label',{},item.effect===OFFENSIVE_INCENSE?'攻勢の種類':'耐性の対象',el('select',{class:'select',onchange:e=>{draft[targetKey(key)]=e.target.value;draw(key);}},guardOptions.map(([id,name])=>el('option',{value:id,selected:id===draft[targetKey(key)]},name)))):null];
    });
    sheet.show([tabs, note(run ? '選んだ枠だけを交換します。' : data.alchemyConsolidated?'戦闘補助は最大3個（攻勢は1個）。出発時に各1個消費します。':'各枠につき1種類。出発時に各1個消費します。'),
      run ? activeRow(data, run, node, key) : button('使用しない', () => select(null), { 'aria-pressed': String(!draft[key]) }),
      items.length ? rows : note('この種類の香はありません。道具屋で調合できます。')],
    run ? undefined : button('設定を反映', () => {
      apply(availableIncense(data, game, node, draft));
      sheet.close();
    }, { class: 'primary' }));
  }
  draw(initial);
}

export function prepareIncense(data, session, node, state) {
  const game = session.game;
  const keys=slotKeys(data);
  const last = game.worldJourney.lastDeparture;
  const box = el('section', { class: 'ex-box ex-stack' });
  function draw(plan, message = '') {
    state.plan = availableIncense(data, game, node, plan);
    const count = keys.filter(k => state.plan[k]).length;
    const open = key => picker(data, session, node, state.plan, key, draw);
    render(box, el('div', { class: 'ex-title' }, el('h3', {}, `お香の準備　${count} / ${keys.length}`),
      button('設定する ›', () => open('reward'), { class: 'ex-link' })),
    el('div', { class: 'ex-slots'+(data.alchemyConsolidated?' ex-slots-three':'') }, keys.map(key => {
      const item = data.items.get(state.plan[key]);
      return button([icon(key), el('div', {}, note(slots[key]), item?.name ?? '＋ 選択する',
        item ? note(description(data, item, state.plan.target,node,state.plan[targetKey(key)])) : null)], () => open(key),
      { 'aria-pressed': String(!!item) });
    })),
    el('div', { class: 'ex-title' }, note(data.alchemyConsolidated?'戦闘補助3枠・出発時に各1個消費':'出発時に各1個消費'),
      button('前回のお香を呼び出す', () => {
        const previous = { reward: last.alchemy.rewardId, encounter: last.alchemy.encounterId, target: last.alchemy.searchTarget };
        for(const [key,value] of Object.entries(last.resistance??{})){
          previous[key]=typeof value==='string'?value:value.id;
          if(combatKey(key)&&typeof value==='object')previous[targetKey(key)]=value.target;
        }
        const restored = availableIncense(data, game, node, previous);
        draw(restored, keys.some(k => previous[k] && !restored[k]) ? '所持していて、この地点で有効な香だけを設定しました。' : '前回のお香を設定しました。');
      }, { class: 'ex-link', disabled: !last?.alchemy })),
    message ? el('small', { role: 'status' }, message) : null);
  }
  draw(state.plan);
  return box;
}

function activeRow(data, run, node, key) {
  const active = key === 'reward' ? run.dropIncense ?? run.alchemyReward :
    key === 'encounter' ? run.alchemyEncounter : combatKey(key)?combatIncenseSlots(run)[key]:run.incense?.[key];
  if (!active) return null;
  const item = data.items.get(active.itemId ?? active.id);
  const status = active.battles ? `残り${active.battles}戦${incenseMatchesStar(active,node?.rank)?'':'・対象外'}` : active.used ? '使用済み'
    : (active.minStar||active.star) && !alchemyApplies(active,node?.rank) ? '対象外' : '遠征中';
  return el('div', { class: 'ex-line' }, icon(key),
    el('div', {}, item?.name ?? active.name ?? slots[key], item ? note(description(data, item, active,node,active.target)) : null), status);
}

export function fieldIncense(data, session, node, refresh) {
  const open = () => picker(data, session, node, {}, data.alchemyConsolidated?'combat':'element', refresh);
  const keys=slotKeys(data);
  const rows = keys.map(key => activeRow(data, session.run, node, key)).filter(Boolean);
  return {
    open,
    panel: rows.length ? el('section', { class: 'ex-box' },
      el('div', { class: 'ex-title' }, el('h3', {}, '発動中のお香'), button('確認・変更 ›', open, { class: 'ex-link' })), rows) : null,
    icon: icon('element'),
  };
}
