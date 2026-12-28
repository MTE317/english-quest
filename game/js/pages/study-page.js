import { materialAActive } from '../material-economy-a.js';
import { materialCleanupActive } from '../material-cleanup.js';
import { safeStorage } from '../storage.js?v=step9-debug-cleanup-1';
import {essenceRefreshActive,essenceGradeNames,studyEssenceWeights} from '../essence-grades.js?v=essence-refresh-1';
import {starStoneActive} from '../workshop-materials.js?v=step9-debug-cleanup-1';
import { materialIcon, spriteIcon } from '../ui/item-icons.js?v=step9-debug-cleanup-1';
import { loadGameData } from '../gamedata.js?v=d-route-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { GameSession } from '../save.js?v=step9-debug-cleanup-1';
import { normalizeSessionGame } from '../game-state.js?v=d-route-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { installGameShell } from '../ui/game-shell.js?v=step9-debug-cleanup-1';
import { setSceneMusic } from '../battle-music.js?v=final-bgm-1';
import { localDate, journalOf, journalStatus, recordStudy, deleteStudy, drawStudyReward,
  studyBuckets, bucketStart, studyRewardLabel, studyStoneWeights, studyMaterialKinds, studyMaterialRange, studyGradeWeights } from '../study-journal.js?v=step9-debug-cleanup-1';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
installGameShell('study', session);
session.installAutoSave(window);
setSceneMusic('facility');
let data, config, message = '', isError = false;
let form = { date: localDate(), category: '英会話', minutes: 30 };
let editForm = null;
const tabs = [['journal', '学習日記'], ['gacha', '素材ガチャ'], ['history', '学習履歴編集']];
const initialTab = new URLSearchParams(location.search).get('tab');
let activeTab = tabs.some(([id]) => id === initialTab) ? initialTab : 'journal';
let period = 'day', anchor = localDate(), historyLimit = 20;
const colors = ['#74b9ff', '#a29bfe', '#55efc4', '#ffeaa7', '#fdcb6e', '#fd79a8', '#b2bec3'];
const time = minutes => `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
function act(fn, onSuccess = () => {}, afterDraw = () => {}) {
  let succeeded = false;
  try {
    const result = session.transactTown(fn);
    onSuccess();
    message = result || '保存しました。'; isError = false; succeeded = true;
  } catch (error) { message = error.message; isError = true; }
  draw();
  if (succeeded) afterDraw();
}
function inputPanel(editing = false) {
  const current = editing ? editForm : form;
  const amount = el('output', { class: 'study-duration', 'aria-live': 'polite' }, time(current.minutes));
  const minus = el('button', { type: 'button', 'aria-label': '15分減らす', onclick: () => setMinutes(current.minutes - 15) }, '↓ −15分');
  const plus = el('button', { type: 'button', 'aria-label': '15分増やす', onclick: () => setMinutes(current.minutes + 15) }, '↑ ＋15分');
  function setMinutes(value) {
    current.minutes = Math.max(15, Math.min(1440, value));
    amount.textContent = time(current.minutes);
    minus.disabled = current.minutes === 15; plus.disabled = current.minutes === 1440;
  }
  setMinutes(current.minutes);
  return el('section', { class: 'panel study-card', id: 'study-input' },
    el('h2', {}, current.id ? '学習記録を編集' : '今日の学びを記録'),
    el('form', { onsubmit: event => {
      event.preventDefault();
      act(game => { recordStudy(game, config, current, localDate(), data); return '学習を記録しました。'; },
        () => { if (editing) editForm = null; else form = { date: localDate(), category: current.category, minutes: 30 }; });
    } },
    el('div', { class: 'study-fields' },
      el('label', {}, '学習日', el('input', { type: 'date', required: true, value: current.date, max: localDate(), onchange: event => { current.date = event.target.value; } })),
      el('label', {}, '学習内容', el('select', { onchange: event => { current.category = event.target.value; } },
        config.categories.map(category => el('option', { value: category, selected: category === current.category }, category))))),
    el('div', { class: 'study-time-control' }, minus, amount, plus),
    el('div', { class: 'study-buttons' }, [30, 60].map(minutes => el('button', {
      type: 'button', onclick: () => setMinutes(minutes),
    }, minutes === 30 ? '30分にセット' : '1時間にセット'))),
    el('div', { class: 'study-buttons' }, el('button', { type: 'submit', class: 'primary' }, current.id ? '変更を保存' : '記録する'),
      current.id ? el('button', { type: 'button', onclick: () => { if (editing) editForm = null; else form = { date: localDate(), category: current.category, minutes: 30 }; draw(); } }, '編集をやめる') : null)));
}
function chartPanel(entries) {
  const buckets = studyBuckets(entries, period, anchor, period === 'day' ? 7 : 6);
  const max = Math.max(60, ...buckets.map(row => row.minutes));
  const summary = config.categories.map(category => ({ category, minutes: buckets.reduce((sum, row) => sum + (row.categories[category] ?? 0), 0) }));
  function move(direction) {
    const d = new Date(`${bucketStart(anchor, period)}T12:00:00`);
    if (period === 'month') d.setMonth(d.getMonth() + direction * 6);
    else d.setDate(d.getDate() + direction * (period === 'week' ? 42 : 7));
    anchor = localDate(d); draw();
  }
  return el('section', { class: 'panel study-card' }, el('h2', {}, '学習の積み重ね'),
    el('div', { class: 'study-buttons', role: 'group', 'aria-label': '集計期間' },
      [['day', '日別'], ['week', '週別'], ['month', '月別']].map(([key, name]) => el('button', {
        'aria-pressed': String(period === key), onclick: () => { period = key; anchor = localDate(); draw(); },
      }, name))),
    el('div', { class: 'study-buttons' }, el('button', { onclick: () => move(-1) }, '← 前の期間'),
      el('button', { onclick: () => { anchor = localDate(); draw(); } }, '現在'),
      el('button', { disabled: bucketStart(anchor, period) >= bucketStart(localDate(), period), onclick: () => move(1) }, '次の期間 →')),
    el('p', { class: 'muted small' }, `${buckets[0].date} 〜 ${buckets.at(-1).date}${period === 'week' ? 'の週（月曜始まり）' : period === 'month' ? 'の月' : ''} ／ 合計 ${time(buckets.reduce((s, r) => s + r.minutes, 0))}`),
    el('div', { class: 'study-chart', role: 'img', 'aria-label': buckets.map(row => `${row.date}: ${time(row.minutes)}`).join('、') },
      buckets.map(row => el('div', { class: 'study-chart-column', title: `${row.date} ${time(row.minutes)}` },
        el('span', { class: 'study-chart-value' }, `${row.minutes}分`),
        el('div', { class: 'study-chart-track' }, el('div', { class: 'study-chart-stack', style: `height:${row.minutes / max * 100}%` },
          config.categories.map((category, i) => row.categories[category] ? el('div', {
            style: `height:${row.categories[category] / row.minutes * 100}%;background:${colors[i]}`,
          }) : null))),
        el('small', {}, period === 'month' ? row.date.slice(0, 7) : row.date.slice(5))))),
    el('div', { class: 'study-legend' }, summary.map((row, i) => el('div', {},
      el('span', { class: 'study-dot', style: `background:${colors[i]}`, 'aria-hidden': 'true' }), `${row.category}：${time(row.minutes)}`))),
    buckets.every(row => !row.minutes) ? el('p', { class: 'muted' }, 'この期間の記録はまだありません。最初の学びを記録しましょう。') : null);
}
function rewardPanel(status) {
  const kinds = studyMaterialKinds(data);
  const rank = status.rank;
  const table = config.ranks[rank];
  return el('section', { class: 'panel study-card' }, el('h2', {}, `素材ガチャ：${status.available}回`),
    el('p', {}, `次の1回まで ${time(status.next)}。60分ごとに1回、素材を選んで引けます。`),
    el('p', { class: 'muted small' }, `次の報酬基準：${studyRewardLabel(rank)}。獲得時点の最高踏破★で固定されます。`),
    status.debt ? el('p', { class: 'small' }, '学習時間の修正分を調整中です。受取済みの素材は回収せず、追加の学習時間で調整します。') : null,
    el('div', { class: 'study-gacha-grid' }, kinds.map(([kind, label]) => el('button', {
      class: 'study-gacha', id: `study-gacha-${kind}`, disabled: !status.available,
      onclick: () => {
        let reward;
        act(game => {
          reward = drawStudyReward(game, data, config, kind);
          return `${reward.name} ×${reward.count}を獲得しました。`;
        }, () => {}, () => showReward(reward));
      },
    }, el('strong', {}, label), el('small', {}, studyMaterialRange(data,table,kind)), el('span', {}, '1回引く')))),
    el('details', {}, el('summary', {}, '抽選確率を見る'),
      !materialAActive(data)?el('p', {}, config.tiers.map(tier => `${tier.name} ${tier.weight}%（数量×${tier.multiplier}）`).join(' ／ ')):null,
      !materialAActive(data)?el('p', {}, '強化石：' + studyStoneWeights(data,table).map((weight, i) => weight ? `${starStoneActive(data)?'★'+(i+1):'第'+(i+1)+'段階'} ${weight}%` : null).filter(Boolean).join(' ／ ')):null,
      materialAActive(data)?[el('p',{},'ゴールド：報酬★の基準収入の10%。星運の魔晶石は1個。'),el('p',{},'星運の魔晶石：'+studyGradeWeights(rank,'luck').map((w,i)=>['下級','中級','上級'][i]+' '+w+'%').join(' ／ '))]:materialCleanupActive(data)?[
        el('p',{},'装備魔石：報酬★で入手可能な装備種から均等に抽選。刻印石は全34系統から均等に抽選。'),
        el('p',{},'装備魔石・刻印石の数量は最大3個。星運の魔晶石は常に1個。'),
        ...[['imprint','刻印石'],['luck','星運の魔晶石']].map(([kind,label])=>el('p',{},label+'：'+studyGradeWeights(rank,kind).map((w,i)=>['下級','中級','上級'][i]+' '+w+'%').join(' ／ ')))
      ]:[
        el('p', {}, 'エッセンス：' + studyEssenceWeights(data,table).map((weight, i) => `${essenceRefreshActive(data)?'エッセンス'+essenceGradeNames[i]:data.essences.stages[i].name} ${weight}%`).join(' ／ ')),
        el('p', {}, `エッセンスの系統は全${data.essences.families.length}種類から均等に抽選します。等級と数量は別々に抽選します。`)
      ]),
    journalOf(session.game).draws.length ? el('details', {}, el('summary', {}, '最近の獲得素材'),
      journalOf(session.game).draws.slice(-10).reverse().map(row => el('p', { class: 'small' },
        `${new Date(row.at).toLocaleString('ja-JP')} ／ ${row.name} ×${row.count}（${studyRewardLabel(row.rank)}・${row.tier}）`))) : null);
}
function historyPanel(entries) {
  return el('section', { class: 'panel study-card' }, el('h2', {}, '学習履歴'),
      el('p', { class: 'small muted' }, '時間を減らすと未使用のガチャ回数も減ります。受取済み分を下回った場合は、今後の学習時間で調整します。'),
      [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, historyLimit).map(row =>
        el('div', { class: 'study-history-row' }, el('div', {}, el('strong', {}, `${row.date}　${row.category}`), el('small', {}, time(row.minutes))),
          el('div', { class: 'study-buttons' },
            el('button', { 'aria-label': `${row.date} ${row.category}を編集`, onclick: () => { editForm = { ...row }; draw(); document.getElementById('study-input').scrollIntoView({ block: 'start' }); } }, '編集'),
            el('button', { 'aria-label': `${row.date} ${row.category}を削除`, onclick: () => {
              if (window.confirm(`${row.date}の${row.category}（${time(row.minutes)}）を削除しますか？`)) act(game => {
                deleteStudy(game, row.id); return '記録を削除しました。';
              }, () => { if (editForm?.id === row.id) editForm = null; });
            } }, '削除')))),
      !entries.length ? el('p', { class: 'muted' }, 'まだ記録がありません。') : null,
      entries.length > historyLimit ? el('button', { onclick: () => { historyLimit += 20; draw(); } }, 'さらに20件表示') : null);
}
function selectTab(id, focus = false) {
  activeTab = id; message = ''; isError = false;
  const url = new URL(location.href); url.searchParams.set('tab', id);
  history.replaceState(null, '', url);
  draw();
  if (focus) document.getElementById(`study-tab-${id}`).focus();
}
function tabBar() {
  return el('div', { class: 'study-main-tabs', role: 'tablist', 'aria-label': '学習日誌のメニュー' },
    tabs.map(([id, label], index) => el('button', {
      type: 'button', role: 'tab', id: `study-tab-${id}`, 'aria-selected': String(activeTab === id),
      'aria-controls': `study-panel-${id}`, tabindex: activeTab === id ? '0' : '-1',
      onclick: () => selectTab(id, true),
      onkeydown: event => {
        let next;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        if (next !== undefined) { event.preventDefault(); selectTab(tabs[next][0], true); }
      },
    }, label)));
}
function showReward(reward) {
  // 保存に成功した結果だけを表示。閉じる操作は抽選や素材付与を行わない。
  const close = () => dialog.close();
  const dialog = el('dialog', { class: 'study-reward-dialog', 'aria-labelledby': 'study-reward-title',
    'aria-describedby': 'study-reward-description',
    onclose: () => {
      dialog.remove();
      const trigger = document.getElementById(`study-gacha-${reward.kind}`);
      (trigger && !trigger.disabled ? trigger : document.getElementById('study-tab-gacha'))?.focus();
    },
  }, el('p', { class: 'study-reward-tier' }, reward.tier),
    el('h2', { id: 'study-reward-title' }, '素材を獲得！'),
    el('div', { class: 'study-reward-symbol', 'aria-hidden': 'true' }, reward.id==='gold'?spriteIcon('gold'):materialIcon(data.materials.get(reward.id),reward.id)),
    el('p', { class: 'study-reward-name', id: 'study-reward-description' }, reward.name),
    el('strong', { class: 'study-reward-count' }, `×${reward.count}`),
    el('p', { class: 'muted small' }, `${studyRewardLabel(reward.rank)} の報酬`),
    el('p', { class: 'small' }, reward.id==='gold'?'所持金に追加しました。':'所持品に追加しました。'),
    el('button', { type: 'button', class: 'primary', autofocus: true, onclick: close }, '閉じる'));
  document.body.append(dialog);
  dialog.showModal();
}
function draw() {
  if (!session.game?.party) { render(view, el('p', {}, '先にパーティーを作成してください。'), el('a', { href: 'party.html', class: 'btn' }, 'パーティーを作る')); return; }
  if (session.inDungeon || session.readOnly) { render(view, el('p', {}, session.inDungeon ? '町に帰ってから学習を記録できます。' : 'このセーブは読み取り専用です。'), el('a', { href: session.inDungeon ? 'dungeon.html' : 'index.html', class: 'btn' }, '戻る')); return; }
  const entries = journalOf(session.game).entries;
  const status = journalStatus(session.game, config, data);
  const cards = [['累計', status.total], ['今日', studyBuckets(entries, 'day', localDate(), 1)[0].minutes],
    ['今週', studyBuckets(entries, 'week', localDate(), 1)[0].minutes], ['今月', studyBuckets(entries, 'month', localDate(), 1)[0].minutes]];
  render(view, el('div', { class: 'study-journal' },
    el('p', { class: 'muted' }, '現実で学んだ時間を、冒険の力に。'),
    message ? el('p', { class: isError ? 'panel error' : 'panel', role: isError ? 'alert' : 'status' }, message) : null,
    tabBar(),
    activeTab === 'journal' ? el('div', { class: 'study-summary' }, cards.map(([label, minutes]) => el('div', { class: 'panel' }, el('small', {}, label), el('strong', {}, time(minutes))))) : null,
    el('div', { class: 'study-tab-panel', role: 'tabpanel', id: `study-panel-${activeTab}`,
      'aria-labelledby': `study-tab-${activeTab}` },
      activeTab === 'journal' ? [inputPanel(), chartPanel(entries)] : null,
      activeTab === 'gacha' ? rewardPanel(status) : null,
      activeTab === 'history' ? [editForm ? inputPanel(true) : null, historyPanel(entries)] : null)));

}
(async () => {
  try {
    const [gd, rewards] = await Promise.all([loadGameData(), loadJson('study_rewards.json')]);
    data = gd; config = rewards.data;
    if (session.game && !session.readOnly && !session.inDungeon) normalizeSessionGame(data, session);
    draw();
  } catch (error) { render(view, el('p', { class: 'error' }, `読み込みに失敗：${error.message}`)); }
})();
