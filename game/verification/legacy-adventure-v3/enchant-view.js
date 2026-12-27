// Archived V3 UI for explicitly historical comparison tests only.
import { el, render } from '../../js/dom.js?v=step9-debug-cleanup-1';
import { gearAffixValue, gearDef } from '../../js/character.js?v=step9-debug-cleanup-1';
import { gearRarityLabel } from '../../js/equipment-scaling.js?v=rarity-release-1';
import { equipmentBaseRows } from '../../js/equipment-picker-model.js?v=step9-debug-cleanup-1';
import { effectDisplay, effectLabel } from '../../js/equipment-effects.js?v=rarity-release-1';
import { enchantCost } from '../../js/enchantment-roll.js?v=alchemy-loot-1';
import { ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js?v=step9-debug-cleanup-1';
import { focusCandidates, commonAffixV2Preview } from '../../js/affix-rulebook-v2.js?v=alchemy-loot-1';
import { RARITY_FIRST_IDS } from '../../js/rarity-first.js?v=ultimate-rarity-2';
import { QUALITY_CRYSTALS, PROMOTION_CRYSTAL_ID } from '../../js/rarity-items.js?v=affix-transfer-1';
import {
  enchant, enchantFamilies, reroll, qualityCrystalBlockReason, singleSlotOptions, reenchantSlot,
  promotionQuote, promoteGearRarity, reforgeQuote, reforge, transferSourceBlockReason,
  transferableAffixKeys, affixTransferOptions, affixTransferQuote, transferAffix,
} from '../../js/workshop.js?v=step9-debug-cleanup-1';
import { equipmentAffixRating } from '../../js/ui/equipment-effect-display.js?v=step9-debug-cleanup-1';
import { equipmentIcon } from '../../js/ui/equipment-icons.js?v=step9-debug-cleanup-1';
import { spriteIcon } from '../../js/ui/item-icons.js?v=step9-debug-cleanup-1';

const box = (className, ...children) => el('div', { class: className }, children);
const text = (...children) => el('span', {}, children);
const line = (a, b) => box('ec-line', text(a), text(b));
const hint = message => el('p', { class: 'ec-hint' }, message);
const warning = message => el('p', { class: 'ec-warning' }, message);
const button = (caption, onclick, attrs = {}) => el('button', { type: 'button', onclick, ...attrs }, caption);
const quality = rating => el('span', { class: 'ec-quality', 'data-rarity': rating?.id }, rating?.label ?? '―');
const keys = gear => Object.keys(gear.affixes ?? {});
const gold = cost => cost.toLocaleString('ja-JP') + ' G';
const percent = value => Number(value.toFixed(1)) + '%';
const modes = { value: '数値厳選', single: '個別再付与', full: '全再付与', promote: '昇格', reforge: '再鍛造', transfer: '移植', done: '移植結果' };

function compare(before, after, mode, index) {
  const rows = [];
  function add(a, b, delta) {
    const sign = delta == null ? '→' : delta > 0 ? '↑' : delta < 0 ? '↓' : '＝';
    const color = delta > 0 ? 'ec-up' : delta < 0 ? 'ec-down' : '';
    rows.push(box('ec-diff', text(a), el('b', { class: color }, sign), el('span', { class: color }, b)));
  }
  if (mode === 'reforge' || mode === 'promote') {
    add(before.rank, after.rank, after.rows.length - before.rows.length);
    for (const row of after.base) {
      const old = before.base.find(v => v.id === row.id)?.value;
      if (old != null && old !== row.value) add(row.label + ' ' + old, row.label + ' ' + row.value, row.value - old);
    }
  }
  const show = e => e ? [e.description, el('small', {}, quality(e.rating))] : '―';
  for (let i = 0; i < Math.max(before.rows.length, after.rows.length); i++) {
    if (index != null && i !== index) continue;
    const a = before.rows[i], b = after.rows[i];
    if (mode === 'promote' && a) continue;
    add(show(a), show(b), a && b && a.key === b.key ? b.value - a.value : null);
  }
  return el('div', { class: 'ec-result', role: 'status' },
    el('strong', {}, mode === 'transfer' ? '移植完了' : mode === 'promote' ? '昇格完了' : '直前の結果'), rows);
}

export function enchantView({ data, game, item, act, rng, selection, resolve, gearEntries, details }) {
  const owner = gear => game.party.find(m => Object.values(m.equip ?? {}).includes(gear));
  const def = gearDef(data, item);
  const rank = id => gearRarityLabel(data, id);
  const name = gear => gearDef(data, gear).name + (gear.enh ? ' +' + gear.enh : '');
  const title = gear => `★${gearDef(data, gear).star} ${name(gear)} ・ ${rank(gear.rarity)}`;
  const stock = id => game.storage.materials[id] ?? 0;
  const materialName = id => data.materials.get(id)?.name ?? id;
  const icon = () => equipmentIcon(def, data);
  const count = keys(item).length;
  const dialog = el('dialog', { class: 'ec-modal', 'aria-labelledby': 'ec-title' });
  const root = el('section', { class: 'ec-editor' });
  let state, previous, confirming = null;

  function effect(gear, key, raw = gear.affixes[key]) {
    const definition = gearDef(data, gear);
    const value = gearAffixValue(data, gear, definition, owner(gear) ?? game, key, raw);
    const display = effectDisplay(data, key, value);
    const rating = equipmentAffixRating(data, definition, gear, key);
    return { key, value, rating, ...display, description: [display.label, display.amount].filter(Boolean).join(' ') };
  }

  function capture(gear) {
    const rows = keys(gear).map(key => effect(gear, key));
    return { rows, rank: `${rank(gear.rarity)}・${rows.length}枠`,
      base: equipmentBaseRows(data, owner(gear) ?? game, gear) };
  }

  function open(mode, index) {
    state = { mode, index, crystal: '', essence: '', focus: '', direction: 'in' };
    previous = null;
    confirming = null;
    paint();
    dialog.showModal();
  }

  function update(change, focus) {
    Object.assign(state, change, { approved: false });
    previous = null;
    confirming = null;
    paint();
    if (focus) dialog.querySelector(focus)?.focus({ preventScroll: true });
  }

  function tabs(field, choices) {
    return box('ec-tabs', choices.map(([value, label]) => button(label,
      () => update({ [field]: value, essence: '', focus: '', crystal: '', source: '', target: '', replace: '' },
        '.ec-tabs [aria-pressed="true"]'), { 'aria-pressed': String(state[field] === value) })));
  }

  function select(field, label, choices, reset = {}) {
    return el('label', {}, label, el('select', { class: 'select', 'aria-label': label, 'data-field': field,
      onchange: e => update({ [field]: e.target.value, ...reset }, `[data-field="${field}"]`),
    }, choices.map(([value, caption]) => el('option', { value, selected: String(value) === String(state[field]) }, caption))));
  }

  function submit(plan) {
    const { mode } = state;
    const target = plan.target ?? item;
    const before = capture(target);
    const index = mode === 'transfer' ? keys(target).indexOf(state.replace)
      : ['single', 'value'].includes(mode) ? state.index : null;
    const resume = { ...state, uid: target.uid, before, index, approved: true };
    if (mode === 'reforge') resume.crystal = '';
    if (mode === 'transfer') resume.consumed = name(plan.source);
    dialog.close();
    act(copy => plan.apply(copy, resolve(copy)), () => {
      // 消滅した移植元から移植先へ移動する。表示中の個体・ページは保存成功後だけ更新する。
      selection.gear = target.uid;
      selection.gearPage = null;
      selection.resumeEnchant = resume;
    });
  }

  function paint() {
    const { mode, index } = state;
    const context = box('ec-subject', icon(), el('strong', {}, title(item)));
    const result = previous && compare(previous, capture(item), state.consumed ? 'transfer' : mode, index);
    const close = () => dialog.close();
    const heading = label => box('ec-head', el('h2', { id: 'ec-title' }, label),
      button('×', close, { 'aria-label': '閉じる' }));
    if (mode === 'done') {
      render(dialog, heading(modes.done), box('ec-body', context, result, hint(state.consumed + 'は消滅しました。')),
        box('ec-foot', button('装備に戻る', close, { class: 'primary' })));
      return;
    }
    const plan = confirming ?? plans[mode]();
    const { cost = 0, materials = {}, risk, danger, reason } = plan;
    const shortage = [];
    if (cost > game.gold) shortage.push(gold(cost - game.gold));
    const bill = box('ec-bill', cost ? line('費用　' + gold(cost), '所持 ' + gold(game.gold)) : null,
      Object.entries(materials).map(([id, amount]) => {
        if (amount > stock(id)) shortage.push(materialName(id) + ' ×' + (amount - stock(id)));
        return line(materialName(id) + ' ×' + amount, `所持 ${stock(id)}個`);
      }));
    const blocked = reason || (shortage.length ? shortage.join('、') + 'が足りません。' : '');
    const requiresCheck = risk && !(state.approved && plan.repeat);
    const primary = { class: danger ? 'ec-danger' : 'primary', disabled: Boolean(blocked) };
    if (confirming) {
      render(dialog, heading('実行の確認'), box('ec-body', context, warning(risk), bill),
        box('ec-foot ec-buttons', button('戻る', cancelCheck), button(plan.label, () => submit(plan), primary)));
      dialog.querySelector('.ec-buttons button')?.focus();
      return;
    }
    const execute = () => {
      if (blocked) return;
      if (requiresCheck) { confirming = plan; paint(); }
      else submit(plan);
    };
    const individual = mode === 'single' || mode === 'value';
    render(dialog, heading(individual ? '効果の編集' : modes[mode]),
      box('ec-body', context, !individual && result, plan.body, individual && result),
      box('ec-foot', !reason && bill, blocked && warning(blocked),
        button(requiresCheck ? modes[mode] + 'の確認' : plan.label, execute, primary)));
  }

  function cancelCheck() {
    confirming = null;
    paint();
    dialog.querySelector('.ec-foot button')?.focus();
  }

  dialog.addEventListener('cancel', event => {
    if (confirming) { event.preventDefault(); cancelCheck(); }
  });

  function prices(mode) {
    return { cost: enchantCost(data, def, mode), materials: { [ENCHANT_POWDER_ID]: enchantPowderCost(data, mode) } };
  }

  function crystalPicker(label) {
    const options = Object.entries(QUALITY_CRYSTALS).filter(([id]) => data.materials.has(id));
    return select('crystal', label, [['', '通常抽選（魔晶石なし）'],
      ...options.map(([id, r]) => [id, `${rank(r)} ｜ ${materialName(id)}（所持${stock(id)}個）`])]);
  }

  function individual() {
    const { index, mode, crystal } = state;
    const key = keys(item)[index];
    const current = effect(item, key);
    const body = [box('ec-card', line([`第${index + 1}枠　`, el('strong', {}, current.description)], quality(current.rating))),
      current.note && hint(current.note), tabs('mode', [['value', '数値厳選'], ['single', '個別再付与']])];
    if (mode === 'single') {
      const options = singleSlotOptions(data, item, key);
      const label = 'この枠を再付与する';
      if (options.reason) return { body, label, reason: options.reason };
      const plan = { body, label, cost: options.gold, materials: { [ENCHANT_POWDER_ID]: options.powder } };
      body.push(hint('この枠の種類と数値だけを引き直します。装備の等級と他の枠は変わりません。'));
      addEssence(plan, options);
      plan.risk = `第${index + 1}枠の「${current.description}」を引き直します。続けて引くと結果は毎回上書きされます。`;
      plan.repeat = true;
      plan.apply = (copy, gear) => reenchantSlot(data, copy, gear, key, state.essence, rng());
      return plan;
    }
    const reason = qualityCrystalBlockReason(data, item, key);
    const plan = { ...prices(mode), body, reason, label: '再抽選する',
      apply: (copy, gear) => reroll(data, copy, gear, key, rng(), crystal || undefined) };
    if (reason) return plan;
    body.push(hint('効果の種類を残し、数値を引き直します。今より下がることもあります。'));
    body.push(crystalPicker('数値の品質'));
    if (crystal) {
      plan.materials[crystal] = 1;
      body.push(hint('この効果だけを' + rank(QUALITY_CRYSTALS[crystal]) + 'の範囲で再抽選します。装備の等級は変わりません。'));
      plan.risk = materialName(crystal) + 'を毎回1個使います。続けて引くと、結果はその都度上書きされます。';
      plan.repeat = true;
    }
    return plan;
  }

  function addEssence(plan, single) {
    const rule = data.balance.equipment_economy.enchant.full;
    const eligible = [...data.essenceDefs.values()].filter(m => (stock(m.id) || state.essence === m.id)
      && (single ? single.accepts(m) : enchantFamilies(data, def, m).length || focusCandidates(data, def, m).length));
    if (!eligible.some(m => m.id === state.essence)) state.essence = state.focus = '';
    plan.body.push(select('essence', '追加エッセンス（任意）', [['', '使用しない'],
      ...eligible.map(m => [m.id, `${m.name}（所持${stock(m.id)}個）`])], { focus: '' }));
    const material = data.materials.get(state.essence);
    if (!material) return;
    const candidates = single ? [] : focusCandidates(data, def, material);
    if (!candidates.includes(state.focus)) state.focus = '';
    if (candidates.length) {
      plan.body.push(select('focus', '全再付与の指定対象', [['', '指定なし（1個消費）'],
        ...candidates.map(id => [id, `${effectLabel(data, id)}（${rule.focusCount}個消費）`])]));
    }
    if (state.focus) {
      plan.body.push(hint(`1枠目で指定効果を${percent(rule.focusChance * 100)}で先行抽選。外れても通常抽選の対象です。`));
    } else if (!single && !enchantFamilies(data, def, material).length) {
      plan.reason = 'このエッセンスは対象を指定してください。';
    }
    plan.materials[material.id] = state.focus ? rule.focusCount : 1;
    const rows = commonAffixV2Preview(data, def, material, { kept: single?.kept ?? [], focusId: state.focus })
      .filter(r => r.preferred || r.id === state.focus).sort((a, b) => b.probability - a.probability);
    if (rows.length) plan.body.push(el('details', {}, el('summary', {}, (single ? 'この枠' : '1枠目') + 'で出やすい効果'),
      rows.map(r => line(effectLabel(data, r.id), percent(r.probability * 100)))));
  }

  function effects() {
    return box('ec-card', keys(item).map(key => {
      const e = effect(item, key);
      return line(e.description, quality(e.rating));
    }));
  }

  function full() {
    const plan = { ...prices('full'), body: [], label: '全枠を再付与する', repeat: true,
      risk: `現在の${count}枠の効果をすべて失います。続けて引くと結果は毎回上書きされます。`,
      apply: (copy, gear) => enchant(data, copy, gear, state.essence, rng(), state.focus) };
    if (!previous) plan.body.push(hint('装備の等級と枠数を保ち、全枠の効果を引き直します。'), effects());
    addEssence(plan);
    return plan;
  }

  function promote() {
    const q = promotionQuote(data, item);
    const plan = { label: '昇格する', materials: { [PROMOTION_CRYSTAL_ID]: 1 }, reason: q.reason,
      apply: (copy, gear) => promoteGearRarity(data, copy, gear, rng()) };
    if (!q.reason) {
      const preview = `${rank(item.rarity)} → ${rank(q.rarity)}　${count} → ${q.slots}枠`;
      plan.body = [box('ec-card', preview), hint('成功率100%。強化値・★・既存の効果を保ち、効果を1枠追加します。')];
      plan.risk = `創世の結晶を1個使って昇格します。${preview}`;
    }
    return plan;
  }

  function reforgePlan() {
    const { crystal } = state;
    const q = reforgeQuote(data, item, crystal);
    if (q.reason) return { reason: q.reason, label: '再鍛造する' };
    const chance = q.target
      ? `${rank(item.rarity)}・${count}枠 → ${rank(q.target.rarity)}・${q.target.slots}枠（確定）`
      : `昇格 ${percent(q.up)} ／ 維持 ${percent(q.same)} ／ 降格 ${percent(q.down)}`;
    const downgrade = q.target && q.down > 0 ? '降格が確定し、枠数が減ります。' : '';
    return { cost: q.gold, materials: q.materials, label: '再鍛造する', danger: true,
      body: [crystalPicker('装備の等級'),
        q.target ? [box('ec-card', chance), hint('装備の等級だけを指定します。全枠の効果と数値の品質は通常どおり抽選します。')]
          : [hint('等級と全枠を引き直します。同じ魔晶石を' + data.balance.equipment_economy.enchant.reforge.crystalCount + '個使うと等級を指定できます。'),
            box('ec-odds', ['昇格', '維持', '降格'].map((label, i) => text(label,
              el('b', { class: ['ec-up', '', 'ec-down'][i] }, percent([q.up, q.same, q.down][i]))))),
            el('details', {}, el('summary', {}, '等級ごとの確率'),
              q.weights.map((w, i) => line(rank(RARITY_FIRST_IDS[i]), `${i}枠　${percent(w)}`)))],
        !previous && hint('★・装備名・強化値・固定効果は維持します。'),
        !previous && count > 0 && [el('strong', {}, '失う効果'), effects()],
        q.down > 0 && warning(downgrade || '降格すると枠数も減ります。')],
      risk: [chance, el('br'), downgrade, '全枠の効果と数値を引き直します。',
        count > 0 && [el('br'), '失う効果　' + keys(item).map(key => effect(item, key).description).join(' ／ ')]],
      apply: (copy, gear) => reforge(data, copy, gear, rng(), crystal) };
  }

  // 選択中の装備を受け手・渡し手のどちらにもできる。適合判定と費用は共通。
  function transfer() {
    const incoming = state.direction === 'in';
    const body = [tabs('direction', [['in', '受け取る'], ['out', '渡す']])];
    const blocked = reason => ({ body, reason, label: '移植する' });
    const reason = incoming ? '' : transferSourceBlockReason(data, game, item);
    if (reason) return blocked(reason);
    const sources = [];
    for (const source of incoming ? game.storage.gear : [item]) {
      if ((incoming && source === item) || transferSourceBlockReason(data, game, source)) continue;
      for (const key of transferableAffixKeys(data, source)) {
        const options = incoming ? affixTransferOptions(data, game, source, key, item) : null;
        if (incoming && !options.length) continue;
        const e = effect(source, key);
        const origin = incoming ? ` ｜ ${title(source)} (#${source.uid})` : '';
        sources.push({ source, key, options, id: `${source.uid}|${key}`,
          caption: e.description + (e.rating ? '（' + e.rating.label + '）' : '') + origin });
      }
    }
    if (!sources.length) return blocked('移植できる効果がありません。装備中・保護中の装備は移植元にできません。');
    const selected = sources.find(v => v.id === state.source) ?? sources[0];
    const { source, key } = selected;
    state.source = selected.id;
    body.push(hint(incoming ? 'この装備に移せる所持品の効果を選びます。' : 'この装備を消費し、1つの効果を別の装備に移します。'),
      select('source', '移植する効果', sources.map(v => [v.id, v.caption]), { target: '', replace: '' }));
    const destinations = incoming ? [{ item, options: selected.options }] : gearEntries()
      .map(entry => ({ ...entry, options: affixTransferOptions(data, game, source, key, entry.item) }))
      .filter(entry => entry.options.length);
    if (!destinations.length) return blocked('この効果を受け取れる装備がありません。');
    const { item: target, options } = destinations.find(v => String(v.item.uid) === state.target) ?? destinations[0];
    state.target = String(target.uid);
    if (!incoming) body.push(select('target', '移植先の装備', destinations.map(entry =>
      [entry.item.uid, `${entry.location} ｜ ${title(entry.item)} (#${entry.item.uid})`]), { replace: '' }));
    const choice = options.find(v => v.replaced === state.replace) ?? options[0];
    state.replace = choice.replaced;
    const number = id => keys(target).indexOf(id) + 1;
    body.push(select('replace', '移植先で上書きする枠', options.map(v =>
      [v.replaced, `第${number(v.replaced)}枠　${effect(target, v.replaced).description}`])));
    const quote = affixTransferQuote(data, game, source.uid, key, target.uid, choice.replaced);
    if (quote.reason) return blocked(quote.reason);
    const old = effect(target, choice.replaced), next = effect(target, key, quote.value);
    const destination = (owner(target)?.name ?? '所持品') + ' ・ ' + name(target);
    const change = old.description + ' → ' + next.description;
    body.push(box('ec-card', line('移植元', name(source) + '　' + effect(source, key).description),
      line('移植先', destination), line(`第${number(choice.replaced)}枠`, change)),
      hint('品質を維持し、効果量は移植先に合わせて再計算します。'),
      warning('「' + name(source) + '」が消滅します。他の効果と強化石は戻りません。'));
    return { body, source, target, label: '移植する', danger: true,
      cost: quote.gold, materials: { [quote.material]: 1 },
      risk: `所持品の「${title(source)}」(#${source.uid}) が消滅します。${destination} (#${target.uid}) の第${number(choice.replaced)}枠を上書きします。${change}`,
      apply: copy => transferAffix(data, copy, source.uid, key, target.uid, choice.replaced, quote) };
  }

  const plans = { value: individual, single: individual, full, promote, reforge: reforgePlan, transfer };
  const tools = [
    ['full', '全枠を引き直す', 'powder'], ['promote', '等級を1段階上げる', 'stone'],
    ['reforge', '等級を抽選・指定して全枠を引き直す', 'hammer'], ['transfer', '効果を受け取る・渡す', 'essence'],
  ];
  const starter = item.starterIssued;
  render(root, box('ec-title', icon(), el('strong', { 'data-rarity': item.rarity }, name(item)),
    text('★' + def.star + '　', quality({ id: item.rarity, label: rank(item.rarity) }), '　' + count + '枠')),
  count ? box('ec-caption', text('効果をタップして編集'), text('効果量'), text('品質')) :
    hint(starter ? '初期装備はエンチャントできません。' : '現在は0枠です。昇格か再鍛造で枠を増やせます。'),
  keys(item).map((key, i) => {
    const e = effect(item, key);
    return button([text(i + 1), text(e.label),
      el('b', {}, e.amount ?? '―'), quality(e.rating), text('›')], () => open('value', i),
    { class: 'ec-affix', 'aria-haspopup': 'dialog', 'data-effect': key });
  }),
  !starter && [el('h3', {}, '装備全体の操作'), box('ec-tools', tools.map(([mode, detail, iconId]) =>
    button([spriteIcon(iconId), text(el('b', {}, modes[mode]), el('small', {}, detail))], () => open(mode),
      { 'aria-haspopup': 'dialog', 'data-enchant': mode, disabled: !count && ['full','transfer'].includes(mode) })))],
  details, dialog);

  const resume = selection.resumeEnchant;
  delete selection.resumeEnchant;
  if (resume?.uid === item.uid) {
    state = resume;
    previous = state.before;
    delete state.before;
    if (state.consumed) state.mode = 'done';
    paint();
    dialog.addEventListener('close', () => {
      if (!root.isConnected) return;
      const opener = state.mode === 'done' ? 'transfer' : state.mode;
      const control = ['value', 'single'].includes(opener)
        ? root.querySelectorAll('.ec-affix')[state.index]
        : root.querySelector('[data-enchant="' + opener + '"]');
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'nearest' });
    });
    // 町の再描画で新しい要素が挿入されるのを待つ。
    queueMicrotask(() => {
      if (!dialog.isConnected) return;
      dialog.showModal();
      dialog.querySelector('.ec-foot button:not(:disabled)')?.focus({ preventScroll: true });
      dialog.querySelector('.ec-result')?.scrollIntoView({ block: 'nearest' });
    });
  }
  return root;
}
