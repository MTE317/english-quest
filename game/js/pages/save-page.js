import { safeStorage } from '../storage.js?v=step7-safe-learning-1';
import { normalizeGame, normalizeSessionGame } from '../game-state.js?v=expedition-save-1';
// セーブの確認と通常画面への移動。仮戦闘・仮の報酬付与は廃止。
import { GameSession, isRetiredTrialRun } from '../save.js?v=expedition-save-1';
import { LearningStore, isDebugPage } from '../storage.js?v=step7-safe-learning-1';
import { loadGameData } from '../gamedata.js?v=step7-load-1';
import { el, render } from '../dom.js?v=skill-growth-2';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
const learning = new LearningStore();
if (isDebugPage()) { const back=document.getElementById('save-back'); back.href='debug.html'; back.textContent='← 開発用メニュー'; }

let data;

const fmt = (ms) => (ms ? new Date(ms).toLocaleString('ja-JP') : '—');

function summary() {
  const g = session.game;
  const mats = Object.entries(g.storage.materials).map(([id, n]) => `${id}×${n}`).join('、') || 'なし';
  return el('div', { class: 'panel small' },
    el('div', {}, `お金：${g.gold}`),
    el('div', {}, `素材：${mats}`),
    el('div', {}, `所持品の装備：${g.storage.gear.length}個`),
    el('div', {}, `レベル：${g.party.map((m) => `${m.name} Lv${m.lv}`).join('、')}`),
  );
}

function draw() {
  const parts = [];
  if (session.loadStatus === 'broken') {
    parts.push(el('div', { class: 'panel error small' }, `セーブが壊れていたので読めなかった（${session.loadError}）。中身は別の場所に残してある。`));
  }
  if (session.loadStatus === 'newer') {
    parts.push(el('div', { class: 'panel error small' }, '新しい版のゲームで保存されたセーブなので、上書きしない。'));
  }
  parts.push(el('div', { class: 'panel small' },
    el('div', {}, session.hasSave ? `セーブあり（最後に保存：${fmt(session.state.savedAt)}）` : 'セーブなし'),
    el('div', { class: 'muted' }, `学習記録：${learning.size}語（全滅しても消えない）`),
  ));

  if (!session.hasSave || !session.game.party) {
    parts.push(el('a', { class: 'btn primary', href: 'party.html' }, 'パーティーを作ってはじめる'));
    return render(view, parts);
  }

  parts.push(el('h2', {}, '進み具合'), summary());
  if (session.state.lastWipe) {
    const w = session.state.lastWipe;
    parts.push(el('div', { class: 'muted small' }, `前回の全滅：${w.dungeonId ?? '挑戦'}（${fmt(w.at)}）`));
  }

  if (!session.inDungeon) {
    parts.push(el('a', { class: 'btn primary', href: 'index.html' }, '町へ'));
  } else if (isRetiredTrialRun(session.run)) {
    const error = el('p', { class: 'error small', role: 'alert', hidden: true });
    parts.push(
      el('p', {}, '廃止された仮戦闘が残っています。取り消すと開始直前のゲーム進行に戻り、学習記録は維持されます。'),
      el('button', { class: 'primary', disabled: session.readOnly, onclick: () => {
        if (!confirm('仮戦闘を取り消して、開始直前の状態に戻りますか？')) return;
        try {
          session.rollbackRun(town => normalizeGame(data, town));
          draw();
        } catch (e) { error.textContent = e.message; error.hidden = false; }
      } }, '仮戦闘を取り消す'),
      error,
    );
  } else if (session.run.training || (!session.run.challenge && !session.run.backpack)) {
    parts.push(el('p', {class:'error'}, 'この旧遠征は再開できません。セーブの中身を確認し、必要なら学習記録を残してセーブを消してください。'));
  } else {
    parts.push(el('a', { class: 'btn', href: session.run.challenge ? 'challenge.html' : 'dungeon.html' }, '冒険を再開'));
  }

  parts.push(
    el('h2', {}, '閉じて開き直す'),
    el('div', { class: 'muted small' }, '読み込み直すと、最後に保存した状態から始まる。戦闘の途中なら同じ戦闘の続きから。'),
    el('button', { onclick: () => location.reload() }, '読み込み直す'),
    el('details', { class: 'panel' },
      el('summary', {}, isDebugPage() ? 'セーブの中身' : 'ゲーム進行の初期化'),
      isDebugPage() ? el('pre', { class: 'json' }, JSON.stringify(session.state, null, 1)) : el('p', {class:'small muted'}, '英語学習の記録は保持します。ゲームの進行だけを消去します。'),
      el('div', { class: 'muted small' }, `大きさ：${session.store.byteSize()}文字`),
      el('button', {
        class: 'ghost error',
        onclick: () => { if (confirm('セーブを消します（学習記録は消えません）。よろしいですか？')) { if (!session.deleteSave()) alert('セーブを消せませんでした。学習記録と元のセーブを保持しています。'); draw(); } },
      }, 'セーブを消す'),
    ),
  );
  render(view, parts);
}

(async () => {
  try {
    data = await loadGameData();
    // 廃止・無効遠征は確認するだけで書き換えない。削除や取消は明示操作で保存する。
    const run = session.run;
    if (session.game && !session.readOnly && (!run || (run.challenge || run.backpack) && !run.training && !isRetiredTrialRun(run))) {
      normalizeSessionGame(data, session); session.save();
    }
    draw();
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`));
  }
})();


