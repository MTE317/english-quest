import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { actionSkills, ultimateSkills, capacity, usedCapacity, effectiveSkill, learnedSkillLevel,
  skillMaxLevel, skillWeaponBlock } from '../growth.js?v=step9-debug-cleanup-1';
import { refreshSkillAvailable } from '../skill-refresh.js';
import { skillMp } from '../battle.js?v=step9-debug-cleanup-1';
import { skillSummary } from '../skill-effects.js?v=skill-copy-2';
import { ultimateSlotLimit } from '../ultimate-slots.js?v=ultimate-rarity-2';
import { moveSkill, replaceSkills, saveLoadout } from '../skill-loadout.js?v=step9-debug-cleanup-1';
import { skillCategory, skillLoadoutKind, equippedSkillIds, skillWeaponText } from './skill-presentation.js?v=step9-debug-cleanup-1';
import { skillIcon } from './skill-icons.js?v=step9-debug-cleanup-1';

const kinds = { actions: 'アクティブ', passives: 'パッシブ', ultimate: '奥義' };
const cost = s => s.isFinal ? 1 : s.cost;
const costText = s => s.isFinal ? '1枠' : `容量 ${s.cost}`;
const button = (label, onclick, attrs = {}) => el('button', { type: 'button', onclick, ...attrs }, label);
const toggle = (label, active, onclick) => button(label, onclick, { 'aria-pressed': String(active) });
const small = text => el('small', {}, text);

export function loadoutCategory(skill, summary) {
  if (skill.isFinal) return skillCategory({ ...skill, isFinal: false });
  if (skill.kind !== 'passive') return skill.kind === 'jump' ? '攻撃' : skillCategory(skill);
  // 複合効果は一覧で一つの主分類に寄せる。検索は効果文全体を対象にする。
  const text = skill.name + summary;
  if (/探索|獲得|ドロップ|逃走|報酬|宝箱|二刀流|調査/.test(text)) return '特殊・探索';
  if (/回復|消費MP|MP消費|蘇生|治療|吸収|節約/.test(text)) return '回復・MP';
  if (/耐性|軽減|被ダメ|受ける|防ぐ|防御|無効|護衛|守る|盾|被弾|減らす/.test(text)) return '防御・耐性';
  if (/ダメージ|威力|攻撃|与える|会心|与ダメ|特効|クリティカル/.test(text)) return '攻撃強化';
  if (skill.effect?.mod || /HP|MP|STR|SPD|DEF|DEX|LUK|MND|MAG|RES|能力|素早さ|命中|回避/.test(text)) return '能力強化';
  return '特殊・探索';
}

export function popup(title, ...children) {
  const dialog = el('dialog', { class: 'loadout loadout-dialog', 'aria-label': title },
    el('div', { class: 'ls-head' }, el('h2', {}, title),
      button('閉じる', () => dialog.close(), { class: 'ghost', autofocus: true })),
    children);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function preview(data, member, kind, detailsButton) {
  const body = el('div');
  function show(ultimate) {
    const skills = ultimate ? ultimateSkills(data, member) : actionSkills(data, member);
    render(body, el('div', { class: 'ls-modes' },
      toggle('スキル', !ultimate, () => show(false)), toggle('奥義', ultimate, () => show(true))),
    skills.length ? skills.map((s, i) => {
      const reason = skillWeaponBlock(data, member, s);
      return el('div', { class: 'ls-row' }, el('b', { class: 'ls-num' }, i + 1), skillIcon(data, s, member),
        el('div', { class: 'ls-name' }, el('b', {}, s.name, skillMaxLevel(s) > 1 ? ` Lv${learnedSkillLevel(member, s)}` : ''), small(ultimate ? 'EX' : `MP ${skillMp(data, member, s)}`),
          reason ? el('small', { class: 'error' }, reason) : small(skillSummary(data, s))),
        detailsButton(member, data.skills.get(s.id)));
    }) : el('p', {}, '装備中のスキルはありません。'));
  }
  show(kind === 'ultimate');
  popup('戦闘プレビュー', el('div', { class: 'ls-scene' }, member.name, small('戦闘時の表示順')), body);
}

export function exchange({ data, member, ids, incoming, outgoing, used, limit, apply }) {
  const selected = new Set(outgoing ? [outgoing] : []);
  const content = el('div');
  const dialog = popup('入れ替えの確認', content);
  const reason = skillWeaponBlock(data, member, incoming);
  function draw() {
    const removed = ids.filter(id => selected.has(id));
    const after = used + cost(incoming) - removed.reduce((n, id) => n + cost(data.skills.get(id)), 0);
    const valid = removed.length > 0 && after <= limit;
    const choices = ids.map((id, i) => {
      const s = data.skills.get(id);
      return toggle([selected.has(id) ? '☑' : '□', skillIcon(data, s, member),
        el('span', { class: 'ls-name' }, `${i + 1}. ${s.name}`), costText(s)], selected.has(id), () => {
        if (selected.has(id)) selected.delete(id);
        else {
          if (incoming.isFinal) selected.clear();
          selected.add(id);
        }
        draw();
        content.querySelectorAll('.ls-choices button')[i]?.focus({ preventScroll: true });
      });
    });
    render(content, el('h3', {}, `${incoming.name}（${costText(incoming)}）`),
      reason ? el('p', { class: 'error' }, reason) : null,
      small(incoming.isFinal ? '外す奥義を選択してください。' : '外すスキルを選択してください。複数選択できます。'),
      el('div', { class: 'ls-choices' }, choices),
      el('div', { class: 'ls-confirm' },
        el('div', { class: 'ls-head' }, el('b', { class: after > limit ? 'error' : '' }, `${used} → ${after} / ${limit}`),
          small(after > limit ? `あと${after - limit}${incoming.isFinal ? '枠' : ''}必要` : valid ? `入れ替え後は${ids.indexOf(removed[0]) + 1}番目` : '選択してください')),
        el('div', { class: 'ls-buttons' }, button('キャンセル', () => dialog.close()),
          button('入れ替える', () => { dialog.close(); apply(removed, incoming.id); }, { class: 'primary', disabled: !valid }))));
  }
  draw();
}

function filterControls(filters, entries, jobName, swapping, change) {
  function select(key, label, values) {
    return el('select', { 'aria-label': label, onchange: e => change(key, e.target.value) },
      el('option', { value: '' }, label),
      [...values].map(([id, text]) => el('option', { value: id, selected: filters[key] === id }, text)));
  }
  const jobs = new Map(entries.map(s => [s.job, jobName(s.job)]));
  const categories = new Map(entries.map(s => [s.category, s.category]));
  const flags = [['usable', '使用可能のみ'], ['hide', '装備中を除外'], ['fits', swapping ? '交換可能のみ' : '空き容量内']];
  return [
    el('div', { class: 'ls-filters' },
      select('job', '全ジョブ', jobs), select('category', '全分類', categories),
      el('input', { type: 'search', value: filters.query ?? '', placeholder: 'スキル名・効果で検索',
        'aria-label': 'スキル名・効果で検索', oninput: e => change('query', e.target.value) })),
    el('div', { class: 'ls-checks' }, flags.map(([key, text]) => {
      const forced = key === 'hide' && swapping;
      return el('label', {}, el('input', { type: 'checkbox', checked: forced || filters[key], disabled: forced,
        onchange: e => change(key, e.target.checked) }), text);
    })),
  ];
}

export function loadoutView(data, session, index, state, { detailsButton, jobName, switchKind, onTrain }) {
  const root = el('section', { class: 'loadout', 'aria-label': 'スキルセット' });
  const kind = state.kind;
  const locked = Boolean(session.inDungeon || session.readOnly);
  const ultimate = kind === 'ultimate', passive = kind === 'passives';
  const memberId = session.game.party[index].id;
  const filters = state.filters;
  function draw(message = '', error = false) {
    const member = session.game.party[index];
    const limits = { ...capacity(data, member), ultimate: ultimateSlotLimit(data) };
    const totals = { ...usedCapacity(data, member), ultimate: equippedSkillIds(member, 'ultimate').length };
    const ids = equippedSkillIds(member, kind);
    const used = totals[kind], limit = limits[kind], remaining = limit - used;
    const { learned, outgoing } = state;
    const available = remaining + (outgoing ? cost(data.skills.get(outgoing)) : 0);
    const entries = [...new Set(member.learned)].map(id => data.skills.get(id))
      .filter(s => s && skillLoadoutKind(s) === kind && refreshSkillAvailable(data, member, s))
      .sort((a, b) => Number(a.job !== member.job) - Number(b.job !== member.job)
        || a.job.localeCompare(b.job) || a.stage - b.stage)
      .map(base => {
        const s = effectiveSkill(data, member, base);
        const summary = skillSummary(data, s);
        return { ...s, base, summary, category: loadoutCategory(s, summary), equipped: ids.includes(s.id),
          reason: skillWeaponBlock(data, member, base), levelLabel: skillMaxLevel(base) > 1 ? ` Lv${learnedSkillLevel(member, base)}` : '' };
      });
    const byId = new Map(entries.map(s => [s.id, s]));
    const list = el('div', { class: learned ? 'ls-list learned' : 'ls-list', role: 'group',
      'aria-label': learned ? '習得済みスキル一覧' : '装備中スキル一覧' });
    const listTitle = el('div', { class: 'ls-head ls-caption' });
    const detail = el('aside', { class: 'ls-detail' });
    const scrollKey = outgoing ? 'swapScroll' : 'scroll';
    const remember = () => { if (learned && list.isConnected) state[scrollKey] = list.scrollTop; };
    let sheet;
    function redraw(changes, text = '', failed = false) {
      remember();
      sheet?.close();
      const { scrollX, scrollY } = window;
      Object.assign(state, changes);
      draw(text, failed);
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    }
    function commit(edit, changes, text) {
      if (locked) return;
      let notice;
      try {
        notice = saveLoadout(data, session, index, (game, target) => {
          if (target.id !== memberId) throw new Error('仲間を選び直してください。');
          return edit(game, target);
        });
      } catch (err) {
        redraw({}, err.message, true);
        return;
      }
      redraw(changes, notice || text);
    }
    function apply(remove, incoming) {
      const text = incoming ? `${data.skills.get(incoming).name}を装備しました。` : 'スキルを外しました。';
      commit((game, target) => replaceSkills(data, game, target, kind, remove, incoming),
        { selected: incoming ?? remove[0], learned: learned && !outgoing, outgoing: null }, text);
    }
    function equip(s) {
      if (outgoing || cost(s) > remaining) {
        sheet?.close();
        exchange({ data, member, ids, incoming: s, outgoing, used, limit, apply });
      } else apply([], s.id);
    }
    function move(s, step) {
      commit((game, target) => {
        if (!moveSkill(data, target, kind, s.id, step)) throw new Error('順番を変更できません。');
      }, { selected: s.id }, `${s.name}を${ids.indexOf(s.id) + step + 1}番目に移動しました。`);
      const row = root.querySelector('.ls-row.selected');
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector('.ls-pick')?.focus({ preventScroll: true });
    }
    function clear() {
      const dialog = popup('一括解除の確認', el('p', {}, `${member.name}の${kinds[kind]}を${ids.length}件すべて外しますか？`),
        el('div', { class: 'ls-buttons' }, button('キャンセル', () => dialog.close()),
          button('すべて外す', () => { dialog.close(); apply(ids); }, { class: 'ls-danger' })));
    }
    function equipButton(s) {
      const swap = outgoing || cost(s) > remaining;
      return button(outgoing ? '交換候補' : swap ? '入れ替え' : '装備する', () => equip(s),
        { disabled: locked || (!ids.length && cost(s) > remaining), class: swap ? 'ls-swap' : 'ls-equip' });
    }
    function resource(s) {
      if (passive) return '';
      if (ultimate) return 'EX';
      s.mpCost ??= skillMp(data, member, s.base);
      return `MP ${s.mpCost}`;
    }
    function description(s) {
      const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
      return [
        el('div', { class: 'ls-heading' }, skillIcon(data, s, member),
          el('div', {}, small(`${jobName(s.job)} ／ ${s.category}`), el('h2', {}, s.name, s.levelLabel))),
        el('p', {}, s.summary),
        s.reason ? el('p', { class: 'error' }, `現在の装備では使用・発動できません。${s.reason}`) : null,
        el('dl', {}, fact(ultimate ? '奥義枠' : 'セット容量', costText(s)),
          passive ? null : ultimate ? fact('使用条件', 'EXゲージ満タン') : fact('消費MP', resource(s)),
          fact('装備条件', skillWeaponText(data, s))),
        !s.equipped && cost(s) > available ? el('p', { class: 'ls-gold' }, '空きが足りません。外すスキルを選んで入れ替えられます。') : null,
        el('div', { class: 'ls-buttons ls-skill-actions' }, detailsButton(member, s.base),
          onTrain ? button(learnedSkillLevel(member, s) < skillMaxLevel(s) ? '強化する' : '習得画面', () => {
            remember();
            sheet?.close();
            onTrain(s.base);
          }, { class: 'ls-equip' }) : null,
          s.equipped ? [
            button('入れ替え', () => redraw({ outgoing: s.id, learned: true, selected: null, swapScroll: 0 }),
              { class: 'primary', disabled: locked }),
            button('取り外す', () => apply([s.id]), { class: 'ls-danger', disabled: locked }),
          ] : equipButton(s)),
      ];
    }
    function select(s, row) {
      state.selected = s.id;
      for (const node of list.querySelectorAll('.ls-row')) node.className = node === row ? 'ls-row selected' : 'ls-row';
      render(detail, description(s));
      if (window.matchMedia('(max-width: 759px)').matches) sheet = popup(s.equipped ? '装備中' : '習得済み', description(s));
    }
    function row(s, i) {
      const arrow = (step, label, disabled) => button(label, () => move(s, step),
        { class: 'ls-arrow', 'aria-label': `${s.name}を${step < 0 ? '上' : '下'}へ`, disabled: locked || disabled });
      const main = button([
        !learned && !passive ? el('span', { class: 'ls-num' }, String(i + 1).padStart(2, '0')) : null,
        skillIcon(data, s, member),
        el('span', { class: 'ls-name' }, el('b', {}, s.name), el('span', { class: 'ls-level' }, s.levelLabel),
          small([jobName(s.job), resource(s)].filter(Boolean).join(' ・ ')),
          s.reason ? el('small', { class: 'error' }, s.reason.length > 14 ? '装備条件を満たしていません' : s.reason) : null,
          learned && !s.equipped && cost(s) > available ? el('small', { class: 'ls-gold' }, ultimate ? '空き枠なし' : '容量不足') : null),
        el('span', { class: 'ls-cost' }, costText(s)),
      ], () => select(s, node), { class: 'ls-pick' });
      const node = el('div', { class: s.id === state.selected ? 'ls-row selected' : 'ls-row' }, main,
        learned ? s.equipped ? button('装備中', () => select(s, node), { class: 'ghost' }) : equipButton(s)
          : passive ? null : [arrow(-1, '▲', !i), arrow(1, '▼', i === ids.length - 1)]);
      return node;
    }
    function paint() {
      const query = filters.query?.trim().toLowerCase();
      const items = learned ? entries.filter(s =>
        (!filters.job || filters.job === s.job) && (!filters.category || filters.category === s.category)
        && (!query || [s.name, jobName(s.job), s.summary].join(' ').toLowerCase().includes(query))
        && (!filters.usable || !s.reason) && (!(outgoing || filters.hide) || !s.equipped)
        && (!filters.fits || (!s.equipped && cost(s) <= available))) : ids.map(id => byId.get(id)).filter(Boolean);
      const selected = items.find(s => s.id === state.selected) ?? items[0];
      state.selected = selected?.id;
      render(listTitle, el('b', {}, learned ? `候補 ${items.length}件` : passive ? '装備中の効果' : '戦闘での表示順'),
        learned ? button('条件をクリア', () => {
          for (const key of Object.keys(filters)) delete filters[key];
          redraw({ [scrollKey]: 0 });
        }, { class: 'ghost' }) : small(passive ? 'タップで詳細' : '▲▼ で移動 ・ タップで詳細'));
      render(list, items.length ? items.map(row) : el('p', { class: 'ls-empty' }, !entries.length
        ? '「習得」でスキルを覚えましょう。' : learned ? '条件に合うスキルがありません。' : '装備中のスキルはありません。'));
      render(detail, selected ? description(selected) : small('スキルを選ぶと効果が表示されます。'));
    }
    const warnings = Object.keys(kinds).filter(k => equippedSkillIds(member, k)
      .some(id => skillWeaponBlock(data, member, data.skills.get(id))));
    render(root,
      el('div', { class: 'ls-head' }, el('h2', {}, 'スキルセット'), button('戦闘プレビュー', () => preview(data, member, kind, detailsButton))),
      locked ? el('p', { class: 'error' }, '閲覧のみです。スキルの変更はできません。') : null,
      el('div', { class: 'skill-loadout-tabs', role: 'tablist', 'aria-label': 'スキルの種類' },
        Object.entries(kinds).map(([k, label]) => button([label, small(`${totals[k]} / ${limits[k]}${warnings.includes(k) ? ' ⚠' : ''}`)], () => {
          if (kind !== k) { remember(); switchKind(k); }
        }, { class: 'skill-loadout-tab', role: 'tab', 'aria-selected': String(k === kind) }))),
      el('div', { class: 'ls-meter' }, ultimate ? '奥義枠' : '使用容量', ` ${used}/${limit}`,
        el('span', {}, Array.from({ length: limit }, (_, i) => el('i', { class: i < used ? 'filled' : '' }))),
        el('b', {}, `残り ${remaining}`)),
      warnings.length ? el('small', { class: 'error' }, '⚠ 装備条件を満たさないスキルがあります。') : null,
      el('div', { class: 'ls-modes' },
        toggle(`装備中　${ids.length}`, !learned, () => redraw({ learned: false, outgoing: null, selected: outgoing || state.selected })),
        toggle(`習得済み　${entries.length}`, learned, () => redraw({ learned: true }))),
      outgoing ? el('div', { class: 'ls-head ls-gold' }, `「${data.skills.get(outgoing).name}」の入れ替え先を選択`,
        button('中止', () => redraw({ learned: false, outgoing: null, selected: outgoing }))) : null,
      learned ? filterControls(filters, entries, jobName, !!outgoing, (key, value) => {
        filters[key] = value;
        paint();
        list.scrollTop = 0;
      }) : null,
      message ? el('div', { class: error ? 'ls-alert' : 'ls-notice', role: error ? 'alert' : 'status' }, message) : null,
      el('div', { class: 'ls-body' }, el('div', {}, listTitle, list, learned ? null : [
        button('＋ スキルを追加', () => redraw({ learned: true }), { class: 'ls-add' }),
        button(`${kinds[kind]}をすべて外す`, clear, { class: 'ls-clear', disabled: locked || !ids.length }),
      ]), detail));
    paint();
    if (learned) {
      // 初回は root がまだ DOM 外。表示後に種類ごとの位置を復元する。
      const restore = () => { list.scrollTop = state[scrollKey] ?? 0; };
      if (root.isConnected) restore();
      else queueMicrotask(restore);
      list.addEventListener('scroll', remember);
    }
  }
  draw();
  return root;
}
