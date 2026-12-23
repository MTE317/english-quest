import { el, render } from '../dom.js?v=skill-growth-2';
import { availableAp } from '../ap.js?v=skill-growth-2';
import { capacity, usedCapacity, isJobMastered, isLearned, skillMaxLevel, effectiveSkill,
  refreshUltimateTraining } from '../growth.js?v=gear12-1';
import { skillMp } from '../battle.js?v=alchemia-1';
import { ultimateSlotLimit } from '../ultimate-slots.js?v=ultimate-rarity-2';
import { replaceSkills, saveLoadout } from '../skill-loadout.js?v=loadout-1';
import { learningCatalog, inLearningMode, learningEntry, filterLearning, trainSkill } from '../skill-learning.js?v=learning-1';
import { skillLoadoutKind, equippedSkillIds, skillWeaponText, prerequisiteText } from './skill-presentation.js?v=gear12-1';
import { skillIcon } from './skill-icons.js?v=gear12-1';
import { skillUpgradeView } from './skill-upgrade.js?v=frostoria-2';
import { popup, exchange, loadoutCategory } from './skill-loadout-view.js?v=alchemia-1';

const kinds = { actions: 'アクティブ', passives: 'パッシブ', ultimate: '奥義' };
const modes = { learn: '未習得', up: '強化', known: '習得済み' };
const mobile = () => window.matchMedia('(max-width: 759px)').matches;
const box = (cls, ...children) => el('div', { class: cls }, ...children);
const small = (text, cls) => el('small', { class: cls }, text);
const bold = (text, cls) => el('b', { class: cls }, text);
const button = (label, onclick, attrs = {}) => el('button', { type: 'button', onclick, ...attrs }, label);
const select = (label, options, value, change) => el('select', {
  'aria-label': label, onchange: e => change(e.target.value),
}, options.map(([id, title]) => el('option', { value: id, selected: id === value }, title)));
const count = (member, rows) => rows.filter(s => isLearned(member, s)).length;

function progress(data, member, skills, job, jobName, go) {
  if (job === '*') return box('sl-total', bold(`${count(member, skills)} / ${skills.length}種`), small('経験済みの全ジョブ'));
  const mastered = isJobMastered(data, member, job);
  const required = skills.filter(s => !s.effect.optional_mastery);
  const pending = required.filter(s => !isLearned(member, s));
  const gauge = el('span', {}, skills.map(s => el('i', { class: isLearned(member, s) ? 'filled' : '' })));
  return button([box('ls-head', bold(mastered ? '★ マスター' : '習得状況'), `${count(member, skills)} / ${skills.length}　›`),
    box('ls-meter', gauge)], () => {
    const dialog = popup(jobName(job) + 'の育成状況',
      small('強化レベルに関係なく、覚えたスキルを1種類として数えます。'),
      el('dl', {}, Object.entries(kinds).map(([kind, label]) => {
        const rows = skills.filter(s => skillLoadoutKind(s) === kind);
        return box('', el('dt', {}, label), el('dd', {}, `${count(member, rows)} / ${rows.length}`));
      })),
      el('h3', {}, 'ジョブマスター'),
      el('p', {}, mastered ? '達成済み' : `対象スキル ${count(member, required)} / ${required.length}種　あと${pending.length}種`),
      pending.length ? small('スキル名を選ぶと習得条件を確認できます。') : null,
      box('sl-pending', pending.map(s => button(s.name, () => { dialog.close(); go(s); }))));
  }, { class: 'sl-progress', 'aria-haspopup': 'dialog' });
}

function trainingRules(data, member, skill, ap) {
  const t = refreshUltimateTraining(data, member, skill);
  if (!t) return null;
  const rows = [
    ['転職経験', data.jobsById.get(skill.job).name, member.job === skill.job || member.visitedJobs?.includes(skill.job)],
    ['累計使用AP', `${t.invested} / ${t.minimumAp}`, t.invested >= t.minimumAp],
    ['奥義以外の習得数', `${t.count} / ${t.minimumSkills}種`, t.count >= t.minimumSkills],
    ['アクティブ', '1種以上', t.hasActive], ['パッシブ', '1種以上', t.hasPassive],
    ['所持AP', `${ap} / ${skill.apToLearn}`, ap >= skill.apToLearn],
  ];
  return box('sl-rules', bold('奥義の習得条件'), rows.map(([label, text, met]) =>
    box('ls-head', (met ? '✓ ' : '○ ') + label, bold(text, met ? 'sl-good' : 'ls-gold'))));
}

function card(data, member, skill, { detailsButton, train, equip, openSet, locked, message, failed }) {
  const { level, full, ap, reason, warning, equipped, summary } = learningEntry(data, member, skill);
  const balance = availableAp(data, member);
  const kind = skillLoadoutKind(skill);
  const ids = equippedSkillIds(member, kind);
  const limit = skill.isFinal ? ultimateSlotLimit(data) : capacity(data, member)[kind];
  const used = skill.isFinal ? ids.length : usedCapacity(data, member)[kind];
  const fits = limit - used >= (skill.isFinal ? 1 : skill.cost);
  const action = level ? `Lv${level + 1}へ強化` : '覚える';
  const forecast = !level ? (fits ? '習得後に自動セット' : '習得のみ・空き不足')
    : equipped ? '装備中' : fits ? '未装備' : '未装備・空き不足';
  const req = skillWeaponText(data, effectiveSkill(data, member, skill));
  const pre = skill.isFinal && skill.skillRefreshVersion ? 'なし' : prerequisiteText(data, member, skill);
  const mp = kind === 'passives' ? null : skillMp(data, member, skill);
  const fact = (label, text) => box('', small(label), bold(text));
  const name = skill.name + (level && skillMaxLevel(skill) > 1 ? ` Lv${level}` : '');
  return el('section', { class: 'skill-learning-detail', 'aria-label': '選んだスキル' },
    box('ls-heading', skillIcon(data, skill, member), box('',
      small([data.jobsById.get(skill.job).name, kinds[kind], loadoutCategory(skill, summary)].join(' ／ '), 'ls-gold'),
      el('h2', {}, name))),
    el('p', { class: 'skill-shop-effect' }, summary),
    message ? el('div', { class: failed ? 'ls-alert' : 'sl-success', role: failed ? 'alert' : 'status' }, message) : null,
    box('skill-learning-meta',
      skill.isFinal ? fact('使用条件', 'EX満タン') : null,
      mp != null && (!skill.isFinal || mp) ? fact('消費MP', mp) : null,
      skill.isFinal ? fact('奥義専用枠', '1枠') : fact('セット容量', skill.cost),
      fact(skill.isFinal ? '空き枠' : '残り容量', limit - used)),
    req !== '条件なし' ? small('装備条件　' + req) : null,
    warning ? el('p', { class: 'error' }, '現在は発動不可 ・ ' + warning) : null,
    pre !== 'なし' ? small('前提　' + pre) : null,
    skill.isFinal && !level ? trainingRules(data, member, skill, balance) : null,
    level && !full ? skillUpgradeView(data, member, skill) : null,
    full ? bold(skillMaxLevel(skill) > 1 ? '最大Lvです' : '習得済み', 'sl-good') :
      box('ls-head sl-pay', '所持AP', bold(balance), '→',
        bold(balance < ap ? `あと${ap - balance} AP` : `${balance - ap} AP`, balance < ap ? 'error' : 'sl-good')),
    locked ? small(locked, 'error') : reason && !reason.startsWith('AP') && !skill.isFinal ? small(reason, 'ls-gold') : null,
    box('ls-head sl-forecast', bold(forecast, fits || equipped ? 'sl-good' : 'ls-gold'),
      level && !equipped ? button(fits ? 'セットする' : '入れ替える',
        () => equip({ ids, used, limit, fits }), { disabled: !!locked, class: 'ls-swap' }) :
        equipped && !full ? button('セット画面へ', openSet) : null),
    box('ls-buttons', detailsButton(member, skill),
      full ? button('セット画面へ', openSet, { class: 'primary' }) :
        button(`${action}　${ap} AP`, () => train(level), {
          class: 'primary skill-learning-action', disabled: !!(locked || reason), 'aria-label': `${action}（AP ${ap}）`,
        })),
    level && !equipped && !full ? button('セット画面で確認', openSet, { class: 'ghost sl-link' }) : null);
}

export function learningView(data, session, index, state, { detailsButton, jobName, openSet, ap }) {
  const root = el('section', { class: 'loadout learning', 'aria-label': 'スキル習得・強化' });
  const memberId = session.game.party[index].id;
  const locked = session.inDungeon ? '遠征中は習得・強化できません。' : session.readOnly ? '読み取り専用です。' : '';
  let sheet;

  function draw(result) {
    const member = session.game.party[index];
    const balance = availableAp(data, member);
    const { jobs, selected, skills } = learningCatalog(data, member, state.job);
    state.job = selected;
    const { kind, mode, job } = state;
    const tab = kind + ':' + mode;
    const filters = state.tabs[tab] ??= {};
    const group = skills.filter(s => skillLoadoutKind(s) === kind);
    const entries = group.filter(s => inLearningMode(member, s, mode)).map(s => {
      const entry = learningEntry(data, member, s);
      return { ...entry, category: loadoutCategory(s, entry.summary), jobName: jobName(s.job) };
    }).sort((a,b) => jobs.indexOf(a.skill.job) - jobs.indexOf(b.skill.job) || a.skill.stage - b.skill.stage);
    const list = box('ls-list learned sl-list'), detail = el('aside', { class: 'ls-detail' });
    const caption = box('ls-head ls-caption');
    list.addEventListener('scroll', () => { if (list.isConnected) filters.top = list.scrollTop; });

    function change(values, focus) {
      const y = window.scrollY;
      filters.top = list.scrollTop;
      Object.assign(state, values);
      draw();
      window.scrollTo(0, y);
      if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
    }
    function show(skill, notice = {}, inspect = false) {
      state.selected = skill.id;
      const close = () => sheet?.close();
      function save(edit, success = '') {
        if (locked || !root.isConnected || session.game.party[index] !== member) return;
        const y = window.scrollY;
        filters.top = list.scrollTop;
        let result;
        try {
          result = { skill, message: edit() || success };
        } catch (err) {
          result = { skill, message: err.message, failed: true };
        }
        draw(result);
        window.scrollTo(0, y);
      }
      const train = level => save(() => trainSkill(data, session, index, memberId, skill, level));
      const equip = ({ ids, used, limit, fits }) => {
        const apply = removed => save(() => saveLoadout(data, session, index, (game, target) => {
          if (target.id !== memberId) throw new Error('仲間を選び直してください。');
          return replaceSkills(data, game, target, kind, removed, skill.id);
        }), skill.name + 'を装備しました。');
        if (fits) apply([]);
        else {
          close();
          exchange({ data, member, ids, used, limit, incoming: skill, apply });
        }
      };
      const build = () => card(data, member, skill, { detailsButton, locked, train, equip,
        openSet: () => { close(); openSet(skill); }, ...notice });
      render(detail, build());
      if (inspect && (mobile() || sheet?.open)) {
        if (!sheet?.open) {
          const body = box('sl-sheet');
          sheet = popup('習得・強化', body);
        }
        render(sheet.querySelector('.sl-sheet'), build());
        if (notice.message) sheet.querySelector('.sl-success, .ls-alert')?.scrollIntoView({ block: 'nearest' });
      }
    }

    function paint() {
      const matches = filterLearning(entries, filters);
      const chosen = matches.find(e => e.skill.id === filters.selected) ?? matches[0];
      filters.selected = chosen?.skill.id;
      render(caption, bold(`${matches.length}件`), small('スキル名で詳細を確認'),
        button('条件をクリア', () => { delete state.tabs[tab]; draw(); }, { class: 'ghost' }));
      const rows = matches.map(({ skill, level, full, equipped, ap, reason, category, warning }) => {
        const tag = mode !== 'known' ? `${ap} AP` : full ? (skillMaxLevel(skill) > 1 ? '最大Lv' : '習得済み') : `Lv${level}/${skillMaxLevel(skill)}`;
        const status = mode === 'known' ? (equipped ? '装備中' : '未装備') : reason && !reason.startsWith('AP') ? '前提未達'
          : ap > balance ? `あと${ap - balance} AP` : mode === 'learn' ? '習得可能' : '強化可能';
        const meta = [job === '*' ? jobName(skill.job) : category, mode === 'up' ? `Lv${level} → ${level + 1}` :
          skill.isFinal ? '奥義 1枠' : `容量 ${skill.cost}`, mode === 'up' && equipped ? '装備中' : ''].filter(Boolean);
        const row = button([skillIcon(data, skill, member),
          el('span', { class: 'ls-name' }, bold(skill.name), small(meta.join(' ・ ')), warning ? small('装備条件未達', 'error') : null),
          el('span', { class: 'sl-price' }, bold(tag), small(status,
            mode === 'known' ? equipped ? 'sl-good' : '' : reason ? 'error' : 'sl-good'))], () => {
          filters.selected = skill.id;
          list.querySelector('.selected')?.classList.remove('selected');
          row.classList.add('selected');
          show(skill, {}, true);
        }, { class: 'ls-row sl-row' + (chosen?.skill === skill ? ' selected' : ''), 'data-skill': skill.id });
        return row;
      });
      const empty = entries.length ? '条件に合うスキルはありません。' : mode === 'learn' ? 'この種類はすべて習得しました。'
        : mode === 'up' ? '強化できるスキルはありません。' : 'この種類はまだ習得していません。';
      render(list, rows.length ? rows : box('ls-empty', empty, job !== '*' && jobs.length > 1 ?
        button('全ジョブで見る', () => change({ job: '*', tabs: {} })) : null));
      if (chosen) show(chosen.skill);
      else {
        state.selected = null;
        render(detail, box('ls-empty', '一覧からスキルを選択してください。'));
      }
      list.scrollTop = filters.top ?? 0;
    }
    function edit(key, value) {
      Object.assign(filters, { [key]: value, top: 0, selected: null });
      paint();
    }
    const check = (key, label) => el('label', {}, el('input', { type: 'checkbox', checked: filters[key],
      onchange: e => edit(key, e.target.checked) }), label);
    const jobOptions = [['*', `全ジョブ（${jobs.length}職）`], ...jobs.map(id => [id, jobName(id) + (id === member.job ? '（現職）' : '')])];
    const categories = [...new Set(entries.map(e => e.category))];
    if (!categories.includes(filters.category)) filters.category = '';
    const sorts = [['std', '標準順'], ['low', '必要APが少ない順'], ['high', '必要APが多い順'],
      ['ready', '実行可能な順'], ['equipped', '装備中優先'], ['name', 'スキル名順']]
      .filter(([key]) => !(mode === 'learn' && key === 'equipped') && !(mode === 'known' && key === 'ready'));
    ap.textContent = `所持AP　${balance}`;
    render(root,
      locked ? small(locked, 'error') : null,
      box('sl-job', select('習得元ジョブ', jobOptions, job, id => change({ job: id, tabs: {} }, '.sl-job select')),
        progress(data, member, skills, job, jobName, skill => {
          const next = skillLoadoutKind(skill);
          delete state.tabs[next + ':learn'];
          change({ kind: next, mode: 'learn', focus: skill.id });
        })),
      el('div', { class: 'skill-loadout-tabs', role: 'group', 'aria-label': 'スキルの種類' },
        Object.entries(kinds).map(([id, title]) => {
          const rows = skills.filter(s => skillLoadoutKind(s) === id);
          return button([title, small(`${count(member, rows)} / ${rows.length}`)], () =>
            change({ kind: id, mode: id === 'ultimate' && mode === 'up' ? 'learn' : mode }, '.skill-loadout-tab[aria-pressed=true]'),
          { class: 'skill-loadout-tab', 'aria-pressed': String(kind === id), 'data-kind': id });
        })),
      box('ls-modes', Object.entries(modes).map(([id, title]) => kind === 'ultimate' && id === 'up' ? null :
        button(`${title}　${group.filter(s => inLearningMode(member, s, id)).length}`, () =>
          change({ mode: id }, '.ls-modes [aria-pressed=true]'), { 'aria-pressed': String(mode === id), 'data-mode': id }))),
      box('ls-filters',
        select('効果分類', [['','すべての分類'], ...categories.map(c => [c,c])], filters.category, v => edit('category', v)),
        select('並び順', sorts, filters.order, v => edit('order', v)),
        el('input', { type: 'search', placeholder: 'スキル名・効果で検索', 'aria-label': 'スキル検索', value: filters.query,
          oninput: e => edit('query', e.target.value) })),
      box('ls-checks', mode !== 'known' ? check('ready', mode === 'up' ? '強化可能のみ' : '習得可能のみ') : null,
        mode !== 'learn' ? check('equipped', '装備中のみ') : null, check('usable', '装備条件を満たす')),
      box('ls-body', box('', caption, list), detail));
    const focus = state.focus;
    if (focus) filters.selected = focus;
    delete state.focus;
    paint();
    if (result) {
      if (filters.selected !== result.skill.id) list.querySelector('.selected')?.classList.remove('selected');
      show(result.skill, result, true);
    }
    // 初回はまだ DOM 外なので、挿入後にリスト位置と詳細を復元。
    queueMicrotask(() => {
      if (!list.isConnected) return;
      list.scrollTop = filters.top ?? 0;
      if (focus && filters.selected === focus) {
        const row = list.querySelector('.selected');
        row?.scrollIntoView({ block: 'nearest' });
        if (mobile()) row?.click();
      }
    });
  }
  draw();
  return root;
}
