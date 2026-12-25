import { el, render } from '../dom.js?v=skill-growth-2';
import { alchemySearchTargets, alchemyGuardTargets, alchemyApplies, alchemyRangeLabel } from '../alchemy-v2.js?v=alchemy-consolidated-1';
import { canUseWorldBountyLure, incenseSlot, useIncense } from '../dungeon.js?v=alchemy-consolidated-1';
import { button, note, openSheet } from './expedition-ui.js?v=current-battle-2';

const slots = { combat:'戦闘補助', reward:'探索・報酬', encounter:'遭遇調整', element:'属性耐性', status:'状態異常耐性' };
const slotKeys = data => data.alchemyConsolidated ? ['combat','reward','encounter'] : ['reward','encounter','element','status'];
const slotOf = item => incenseSlot(item) ?? item?.alchemyV2?.slot;
const departureOnly = key => key === 'reward' || key === 'encounter';
const icon = key => el('span', { class: 'ex-burner ' + (key==='combat'?'element':key), 'aria-hidden': 'true' });

function blocked(item, node) {
  if (!departureOnly(slotOf(item))) return '';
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
  const next = {};
  for (const key of slotKeys(data)) {
    const item = data.items.get(plan[key]);
    if (item && slotOf(item) === key && game.items[item.id] > 0 && !blocked(item, node)) next[key] = item.id;
  }
  const options = targets(data, data.items.get(next.reward),node);
  if (options.length) next.target = targetOf(options.find(t => matches(plan.target, t)) ?? options[0]);
  const guards=alchemyGuardTargets(data,data.items.get(next.combat));
  if(guards.length)next.guardTarget=guards.find(([id])=>id===plan.guardTarget)?.[0]??guards[0][0];
  return next;
}

export function incenseForDeparture(plan) {
  return {
    alchemySelection: { rewardId: plan.reward, encounterId: plan.encounter, searchTarget: plan.target },
    resistanceIncense: plan.combat ? {combat:{id:plan.combat,target:plan.guardTarget}} : { element: plan.element, status: plan.status },
  };
}

function duration(item) {
  if (!departureOnly(slotOf(item))) return (item.battles ?? 3) + '戦';
  return item.alchemyV2.key === 'bounty' ? '今回の入場のみ' : `遠征中・${alchemyRangeLabel(item.alchemyV2)}`;
}

function description(data, item, target, node, guardTarget) {
  const guard=alchemyGuardTargets(data,item).find(([id])=>id===guardTarget);
  if(guard)return guard[1]+'耐性＋'+item.value+'pt';
  const choice = targets(data, item,node).find(t => matches(target, t));
  return choice ? '探索対象　' + choice[2] : item.description?.replace(/（\d+戦）$/, '');
}

// 出発前は確定するまで仮選択。遠征中は耐性の香だけをその場で消費する。
function picker(data, session, node, plan, initial, apply) {
  const { game, run } = session;
  const keys=slotKeys(data);
  let draft = { ...plan };
  const sheet = openSheet('お香の設定');
  function burn(item, key) {
    const old = key==='combat'?Object.values(run.incense??{}):[run.incense?.[key]].filter(Boolean);
    const choices=alchemyGuardTargets(data,item);
    let target=choices[0]?.[0];
    sheet.show([
      el('strong', {}, item.name + ' ×1'), note(description(data, item) + '・' + duration(item)),
      choices.length?el('label',{},'耐性の対象',el('select',{class:'select',onchange:e=>{target=e.target.value;}},choices.map(([id,name])=>el('option',{value:id},name)))):null,
      old.length ? el('p', { class: 'error' }, old.map(x=>`${data.items.get(x.itemId)?.name??'耐性の香'}の残り${x.battles}戦`).join('・')+'を上書きします。') : null,
      button(old.length ? '上書きして焚く' : '1個使って焚く', () => {
        if (session.run !== run || session.readOnly || run.battle) return;
        try {
          useIncense(data, session, item.id,target);
          sheet.close();
          apply();
        } catch (e) { sheet.show(e.message); }
      }, { class: 'primary' }),
    ], button('選び直す', () => draw(key)));
  }
  function draw(key) {
    const locked = run && departureOnly(key);
    const items = Object.keys(game.items).map(id => data.items.get(id))
      .filter(item => item && game.items[item.id] > 0 && slotOf(item) === key)
      .sort((a, b) => Number(!!blocked(a, node)) - Number(!!blocked(b, node)) ||
        (a.alchemyV2?.grade ?? a.alchemyV2?.star ?? 0) - (b.alchemyV2?.grade ?? b.alchemyV2?.star ?? 0));
    const tabs = el('div', { class: 'ex-tabs' }, keys.map(k => button(slots[k], () => draw(k),
      { 'aria-pressed': String(k === key) })));
    if (locked) {
      sheet.show([tabs, note('この枠は出発時のみ設定できます。'), activeRow(data, run, node, key) ?? '使用していません。']);
      return;
    }
    const select = item => {
      if (run) return burn(item, key);
      draft = availableIncense(data, game, node, { ...draft, [key]: item?.id });
      draw(key);
    };
    const rows = items.map(item => {
      const selected = draft[key] === item.id;
      const reason = blocked(item, node);
      const options = selected ? targets(data, item,node) : [];
      const guardOptions=selected?alchemyGuardTargets(data,item):[];
      return [button([icon(key), el('div', {}, item.name, note(description(data, item, selected && draft.target,node,selected&&draft.guardTarget)),
        note(`${reason || duration(item)} ・ 所持 ${game.items[item.id]}`)),
        run ? '焚く' : selected ? '✓ 選択中' : '選択'], () => select(item),
      { class: 'ex-line', disabled: !!reason || session.readOnly, 'aria-pressed': run ? null : String(selected) }),
      options.length ? el('label', {}, '探索対象', el('select', { class: 'select', onchange: event => {
        draft.target = targetOf(options[event.target.selectedIndex]);
        draw(key);
      } }, options.map(option => el('option', { selected: matches(draft.target, option) }, option[2])))) : null,
      guardOptions.length?el('label',{},'耐性の対象',el('select',{class:'select',onchange:e=>{draft.guardTarget=e.target.value;draw(key);}},guardOptions.map(([id,name])=>el('option',{value:id,selected:id===draft.guardTarget},name)))):null];
    });
    sheet.show([tabs, note(run ? '同じ枠の香は上書きされます。' : '各枠につき1種類。出発時に各1個消費します。'),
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
        item ? note(description(data, item, state.plan.target,node,state.plan.guardTarget)) : null)], () => open(key),
      { 'aria-pressed': String(!!item) });
    })),
    el('div', { class: 'ex-title' }, note('出発時に各1個消費'),
      button('前回のお香を呼び出す', () => {
        const previous = { ...last.resistance, ...(last.resistance?.combat?{combat:last.resistance.combat.id,guardTarget:last.resistance.combat.target}:{}), reward: last.alchemy.rewardId, encounter: last.alchemy.encounterId, target: last.alchemy.searchTarget };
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
    key === 'encounter' ? run.alchemyEncounter : key==='combat'?run.incense?.combat??run.incense?.element??run.incense?.status:run.incense?.[key];
  if (!active) return null;
  const item = data.items.get(active.itemId ?? active.id);
  const status = active.battles ? `残り${active.battles}戦` : active.used ? '使用済み'
    : (active.minStar||active.star) && !alchemyApplies(active,node?.rank) ? '対象外' : '遠征中';
  return el('div', { class: 'ex-line' }, icon(key),
    el('div', {}, item?.name ?? active.name ?? slots[key], item ? note(description(data, item, active,node,active.target)) : null), status);
}

export function fieldIncense(data, session, node, refresh) {
  const open = () => picker(data, session, node, {}, data.alchemyConsolidated?'combat':'element', refresh);
  const keys=data.alchemyConsolidated&&!session.run.incense?.combat&&(session.run.incense?.element||session.run.incense?.status)?['element','status','reward','encounter']:slotKeys(data);
  const rows = keys.map(key => activeRow(data, session.run, node, key)).filter(Boolean);
  return {
    open,
    panel: rows.length ? el('section', { class: 'ex-box' },
      el('div', { class: 'ex-title' }, el('h3', {}, '発動中のお香'), button('確認・変更 ›', open, { class: 'ex-link' })), rows) : null,
    icon: icon('element'),
  };
}
