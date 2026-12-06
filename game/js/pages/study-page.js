import { loadGameData } from '../gamedata.js?v=comprehensive-audit-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { GameSession } from '../save.js?v=study-journal-1';
import { normalizeGame } from '../game-state.js?v=individual-weapon-rules-1';
import { el, render } from '../dom.js?v=skill-growth-2';
import { installGameShell } from '../ui/game-shell.js?v=study-journal-1';
import { setSceneMusic } from '../battle-music.js?v=total-test-1';
import { localDate, journalOf, journalStatus, recordStudy, deleteStudy, drawStudyReward,
  studyBuckets, bucketStart } from '../study-journal.js?v=study-journal-1';

const view = document.getElementById('view');
const session = new GameSession();
installGameShell('study', session);
session.installAutoSave(window);
setSceneMusic('facility');
let data, config, message = '', isError = false;
let form = { date: localDate(), category: '英会話', minutes: 30 };
let period = 'day', anchor = localDate(), historyLimit = 20;
const colors = ['#74b9ff', '#a29bfe', '#55efc4', '#ffeaa7', '#fdcb6e', '#fd79a8', '#b2bec3'];
const time = minutes => `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
function act(fn, onSuccess = () => {}) {
  try {
    const result = session.transactTown(fn);
    onSuccess();
    message = result || '保存しました。'; isError = false;
  } catch (error) { message = error.message; isError = true; }
  draw();
}
function inputPanel() {
  const amount = el('output', { class: 'study-duration', 'aria-live': 'polite' }, time(form.minutes));
  const minus = el('button', { type: 'button', 'aria-label': '15分減らす', onclick: () => setMinutes(form.minutes - 15) }, '↓ −15分');
  const plus = el('button', { type: 'button', 'aria-label': '15分増やす', onclick: () => setMinutes(form.minutes + 15) }, '↑ ＋15分');
  function setMinutes(value) {
    form.minutes = Math.max(15, Math.min(1440, value));
    amount.textContent = time(form.minutes);
    minus.disabled = form.minutes === 15; plus.disabled = form.minutes === 1440;
  }
  setMinutes(form.minutes);
  return el('section', { class: 'panel study-card', id: 'study-input' },
    el('h2', {}, form.id ? '学習記録を編集' : '今日の学びを記録'),
    el('form', { onsubmit: event => {
      event.preventDefault();
      act(game => { recordStudy(game, config, form); return '学習を記録しました。'; },
        () => { form = { date: localDate(), category: form.category, minutes: 30 }; });
    } },
    el('div', { class: 'study-fields' },
      el('label', {}, '学習日', el('input', { type: 'date', required: true, value: form.date, max: localDate(), onchange: event => { form.date = event.target.value; } })),
      el('label', {}, '学習内容', el('select', { onchange: event => { form.category = event.target.value; } },
        config.categories.map(category => el('option', { value: category, selected: category === form.category }, category))))),
    el('div', { class: 'study-time-control' }, minus, amount, plus),
    el('div', { class: 'study-buttons' }, [30, 60].map(minutes => el('button', {
      type: 'button', onclick: () => setMinutes(minutes),
    }, minutes === 30 ? '30分にセット' : '1時間にセット'))),
    el('div', { class: 'study-buttons' }, el('button', { type: 'submit', class: 'primary' }, form.id ? '変更を保存' : '記録する'),
      form.id ? el('button', { type: 'button', onclick: () => { form = { date: localDate(), category: form.category, minutes: 30 }; draw(); } }, '編集をやめる') : null)));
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
  const kinds = [['stone', '強化石'], ['powder', 'エンチャント粉'], ['essence', 'エッセンス']];
  const rank = status.available ? status.rank : session.game.rank;
  const table = config.ranks[rank];
  return el('section', { class: 'panel study-card' }, el('h2', {}, `素材ガチャ：${status.available}回`),
    el('p', {}, `次の1回まで ${time(status.next)}。60分ごとに1回、素材を選んで引けます。`),
    el('p', { class: 'muted small' }, `次の報酬基準：冒険者ランク ${rank}。回数を獲得した時点のランクで固定されます。`),
    status.debt ? el('p', { class: 'small' }, '学習時間の修正分を調整中です。受取済みの素材は回収せず、追加の学習時間で調整します。') : null,
    el('div', { class: 'study-gacha-grid' }, kinds.map(([kind, label]) => el('button', {
      class: 'study-gacha', disabled: !status.available,
      onclick: () => act(game => {
        const reward = drawStudyReward(game, data, config, kind);
        return `${reward.tier}！ ${reward.name} ×${reward.count}を獲得しました（${reward.rank}ランク）。`;
      }),
    }, el('strong', {}, label), el('small', {}, `${table.base[kind]}〜${table.base[kind] * 5}個`), el('span', {}, '1回引く')))),
    el('details', {}, el('summary', {}, '抽選確率を見る'),
      el('p', {}, config.tiers.map(tier => `${tier.name} ${tier.weight}%（数量×${tier.multiplier}）`).join(' ／ ')),
      el('p', {}, '強化石：' + table.stoneWeights.map((weight, i) => `第${i + 1}段階 ${weight}%`).join(' ／ ')),
      el('p', {}, 'エッセンス：' + table.essenceWeights.map((weight, i) => `${data.essences.stages[i].name} ${weight}%`).join(' ／ ')),
      el('p', {}, `エッセンスの系統は全${data.essences.families.length}種類から均等に抽選します。等級と数量は別々に抽選します。`)),
    journalOf(session.game).draws.length ? el('details', {}, el('summary', {}, '最近の獲得素材'),
      journalOf(session.game).draws.slice(-10).reverse().map(row => el('p', { class: 'small' },
        `${new Date(row.at).toLocaleString('ja-JP')} ／ ${row.name} ×${row.count}（${row.rank}・${row.tier}）`))) : null);
}
function draw() {
  if (!session.game?.party) { render(view, el('p', {}, '先にパーティーを作成してください。'), el('a', { href: 'party.html', class: 'btn' }, 'パーティーを作る')); return; }
  if (session.inDungeon || session.readOnly) { render(view, el('p', {}, session.inDungeon ? '町に帰ってから学習を記録できます。' : 'このセーブは読み取り専用です。'), el('a', { href: session.inDungeon ? 'dungeon.html' : 'index.html', class: 'btn' }, '戻る')); return; }
  const entries = journalOf(session.game).entries;
  const status = journalStatus(session.game, config);
  const cards = [['累計', status.total], ['今日', studyBuckets(entries, 'day', localDate(), 1)[0].minutes],
    ['今週', studyBuckets(entries, 'week', localDate(), 1)[0].minutes], ['今月', studyBuckets(entries, 'month', localDate(), 1)[0].minutes]];
  render(view, el('div', { class: 'study-journal' },
    el('h1', { class: 'chapter-title' }, '学習日誌'),
    el('p', { class: 'muted' }, '現実で学んだ時間を、冒険の力に。'),
    message ? el('p', { class: isError ? 'panel error' : 'panel', role: isError ? 'alert' : 'status' }, message) : null,
    el('div', { class: 'study-summary' }, cards.map(([label, minutes]) => el('div', { class: 'panel' }, el('small', {}, label), el('strong', {}, time(minutes))))),
    inputPanel(), chartPanel(entries), rewardPanel(status),
    el('section', { class: 'panel study-card' }, el('h2', {}, '学習履歴'),
      el('p', { class: 'small muted' }, '時間を減らすと未使用のガチャ回数も減ります。受取済み分を下回った場合は、今後の学習時間で調整します。'),
      [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, historyLimit).map(row =>
        el('div', { class: 'study-history-row' }, el('div', {}, el('strong', {}, `${row.date}　${row.category}`), el('small', {}, time(row.minutes))),
          el('div', { class: 'study-buttons' },
            el('button', { 'aria-label': `${row.date} ${row.category}を編集`, onclick: () => { form = { ...row }; draw(); document.getElementById('study-input').scrollIntoView({ block: 'start' }); } }, '編集'),
            el('button', { 'aria-label': `${row.date} ${row.category}を削除`, onclick: () => {
              if (window.confirm(`${row.date}の${row.category}（${time(row.minutes)}）を削除しますか？`)) act(game => {
                deleteStudy(game, row.id); return '記録を削除しました。';
              }, () => { if (form.id === row.id) form = { date: localDate(), category: form.category, minutes: 30 }; });
            } }, '削除')))),
      !entries.length ? el('p', { class: 'muted' }, 'まだ記録がありません。') : null,
      entries.length > historyLimit ? el('button', { onclick: () => { historyLimit += 20; draw(); } }, 'さらに20件表示') : null)));
}
(async () => {
  try {
    const [gd, rewards] = await Promise.all([loadGameData(), loadJson('study_rewards.json')]);
    data = gd; config = rewards.data;
    if (session.game && !session.readOnly && !session.inDungeon) normalizeGame(data, session.game, session.run);
    draw();
  } catch (error) { render(view, el('p', { class: 'error' }, `読み込みに失敗：${error.message}`)); }
})();
