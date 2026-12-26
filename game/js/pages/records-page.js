import { safeStorage } from '../storage.js?v=step9-debug-cleanup-1';
import { MATERIAL_PRIORITIES, materialPriority } from '../material-payment.js?v=step9-debug-cleanup-1';
import { GameSession } from '../save.js?v=step9-debug-cleanup-1';
import { LearningStore, loadSettings, saveSettings } from '../storage.js?v=step9-debug-cleanup-1';
import { loadWordCatalog } from '../learning-catalog.js?v=step7-word-only-1';
import { learningStatistics } from '../learning-stats.js?v=adventure-learning-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { Scheduler } from '../srs.js?v=adventure-learning-1';
import { dayToString } from '../srs.js?v=adventure-learning-1';
import { DIRECTION } from '../quiz.js?v=quiz-choice-v2';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { setSceneMusic } from '../battle-music.js?v=step9-debug-cleanup-1';

import { installGameShell } from '../ui/game-shell.js?v=step9-debug-cleanup-1';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
installGameShell('records', session);
const store = new LearningStore();

async function show() {
  const [learningCatalog, srs] = await Promise.all([loadWordCatalog(), loadJson('srs.json')]);
  const game = session.game;
  const settings = loadSettings();
  settings.manaPriority = materialPriority('manaPriority', settings);
  settings.stonePriority = materialPriority('stonePriority', settings);
  const scheduler = new Scheduler(srs.data);
  settings.newDailyLimit = String(scheduler.dailyNewLimit(settings.newDailyLimit));
  const change = (key, value) => {
    settings[key] = value;
    saveSettings({ ...loadSettings(), [key]: value });
    if (key === 'music') setSceneMusic('facility');
  };
  const control = (label, key, options) => el('label', { class: 'small' }, label,
    el('select', { class: 'select', onchange: (event) => change(key, event.target.value) },
      options.map(([id, name]) => el('option', { value: id, selected: settings[key] === id }, name))));
  const pages = [['log', '学習記録'], ['settings', '設定']];
  const tabQuery = new URLSearchParams(location.search).get('tab');
  const initialPage = pages.find(([id]) => id === tabQuery)?.[0] ?? 'log';
  const settingsPanel = () => el('section', { class: 'panel journal-panel' },
    el('h2', {}, 'ダンジョンの出題設定'),
    control('1日の新規単語上限', 'newDailyLimit', [['50', '50語'], ['100', '100語（標準）'], ['150', '150語']]),
    el('p', { class: 'muted small' }, '全教材・全遠征で共通。午前4時に切り替わります。上限後も復習をしながら冒険できます。'),
    control('翻訳の方向', 'direction', [[DIRECTION.EN_JA, '英→日'], [DIRECTION.JA_EN, '日→英'], ['mixed', '混ぜる']]),
    control('出題形式', 'format', [['meaning', '意味の4択'], ['mixed', '意味・空欄・場面を混ぜる'], ['cloze', '空欄を優先'], ['situation', '場面を優先']]),
    el('h2', {}, '素材の消費優先順位'),
    control('魔素（強化・調合・転職）', 'manaPriority', MATERIAL_PRIORITIES),
    control('強化石（強化）', 'stonePriority', MATERIAL_PRIORITIES),
    el('p', { class: 'muted small' }, '下級優先は低い★から、同級優先は必要な★から使います。同級のみでは下級を使いません。'),
    el('p', { class: 'muted small' }, '魔素は5個、強化石は3個で1つ上の★の1個分。複数の★を合算し、余りは残します。上位素材は自動で使いません。'),
    el('h2', {}, '音の設定'),
    control('BGM・勝利ファンファーレ', 'music', [['on', 'オン'], ['off', 'オフ']]),
    control('ボタン・戦闘の効果音', 'effects', [['on', 'オン'], ['off', 'オフ']]),
    el('h2', {}, 'セーブ管理'),
    el('a', {class:'btn',href:'save.html'}, 'ゲーム進行の確認・初期化'));
  function log() {
    store.refresh();
    settings.newDailyLimit=String(scheduler.dailyNewLimit(loadSettings().newDailyLimit));
    const stats = learningStatistics(learningCatalog, store, game, scheduler, scheduler.dayOf(Date.now()));
    const wordsAnswered = stats.days.reduce((sum, row) => sum + row.words, 0);
    const recent = stats.days.slice(0, 14);
    const fact = (label, value) => el('div', {},
      el('small', {}, label), el('strong', {}, String(value)));
    const meter = (label, learned, total) => el('div', { class: 'learning-meter' },
      el('div', { class: 'learning-meter-caption' },
        el('strong', {}, label), el('span', {}, learned + ' / ' + total)),
      el('progress', { max: total || 1, value: learned, 'aria-label': label + 'の習得率' }));
    return [
      el('h2', { class: 'chapter-title' }, '英語学習の統計'),
      el('p', { class: 'muted small' }, '教材v1.0の単語・熟語を共通IDで集計しています。00コレクションと他のカテゴリーの重複は二重カウントしません。'),
      el('div', { class: 'route-facts' }, [
        ['覚えた単語・熟語', stats.words.masteredEver + ' / ' + stats.words.total],
        ['復習待ち', stats.words.due],
        ['学習した日数', stats.days.length + '日'],
        ['累積回答', wordsAnswered + '問'],
      ].map(([label, value]) => fact(label, value))),
      el('h3', {}, '現在の記憶と累積達成'),
      el('div', { class: 'route-facts' }, [
        ['単語：現在習得', stats.words.masteredNow],
        ['単語：一度でも習得', stats.words.masteredEver],
      ].map(([label, value]) => fact(label, value))),
      el('h3', {}, 'カテゴリー別進捗'),
      el('div', { class: 'learning-category-grid' }, stats.main.map((category) =>
        el('div', { class: 'panel small' },
          el('strong', {}, category.name),
          meter('単語・熟語', category.wordLearned, category.words)))),
      el('h3', {}, '回答履歴'),
      el('div', { class: 'route-facts' }, [
        ['単語4択', wordsAnswered + '問'],
        ['今日の新規単語', store.introducedCount(scheduler.dayOf(Date.now())) + ' / ' + settings.newDailyLimit + '語'],
      ].map(([label, value]) => fact(label, value))),
      recent.length ? el('ul', { class: 'journal-days' }, recent.map((row) => el('li', {},
        el('span', {}, dayToString(row.day)),
        el('strong', {}, '単語 ' + row.words + '問'))))
        : el('p', { class: 'muted' }, '冒険で単語の4択に答えると日々の記録がここに残ります。'),
      el('p', { class: 'muted small' }, '習得には異なる学習日で3日以上の連続正解と、記憶の安定度30日以上が必要です。同じ日の反復だけでは習得になりません。'),
    ];
  }
  const nav = el('div', { class: 'district-switch', role: 'group', 'aria-label': '手帳のページ' });
  const body = el('div');
  let currentPage;
  function open(id) {
    currentPage=id;
    Array.from(nav.children).forEach((button, i) => button.setAttribute('aria-pressed', String(pages[i][0] === id)));
    render(body, { log, settings: settingsPanel }[id]());
  }
  pages.forEach(([id, name]) => nav.append(el('button', { onclick: () => {
    const url = new URL(location.href); url.searchParams.set('tab', id); history.replaceState(null, '', url);
    open(id);
  } }, name)));
  open(initialPage);
  render(view, nav, body);
  const refreshLog=()=>{ if(currentPage==='log'&&!document.hidden) open('log'); };
  window.addEventListener('storage',refreshLog);
  window.addEventListener('focus',refreshLog);
  window.addEventListener('pageshow',refreshLog);
  document.addEventListener('visibilitychange',refreshLog);
}

setSceneMusic('facility');
show().catch((error) => render(view, el('p', { class: 'error' }, error.message)));


