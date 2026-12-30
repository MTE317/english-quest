import { showBlockedSave } from '../ui/save-access.js?v=final-step7-1';
import { canResumePublicRun } from '../ui/current-run-view.js?v=d-route-1';
import { safeStorage } from '../storage.js?v=step9-debug-cleanup-1';
import { normalizeGame } from '../game-state.js?v=enemy-redesign-runtime-2';
// セーブの確認と通常画面への移動。仮戦闘・仮の報酬付与は廃止。
import { GameSession } from '../save.js?v=enemy-redesign-runtime-2';
import { LearningStore } from '../storage.js?v=step9-debug-cleanup-1';
import { loadGameData } from '../gamedata.js?v=enemy-redesign-runtime-2';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
const learning = new LearningStore();

let data;
let progressError = null;

const fmt = (ms) => (ms ? new Date(ms).toLocaleString('ja-JP') : '—');

function summary() {
  const g = session.game;
  const mats = Object.entries(g.storage?.materials ?? {}).filter(([,n]) => Number.isSafeInteger(n) && n > 0);
  const count = mats.reduce((sum,[,n]) => sum+n,0);
  return el('div', { class: 'panel small' },
    el('div', {}, `お金：${Number(g.gold).toLocaleString('ja-JP')} G`),
    el('div', {}, `素材：${mats.length}種類・${count.toLocaleString('ja-JP')}個`),
    mats.length ? el('details', {},
      el('summary', {}, '所持素材の内訳'),
      el('ul', {}, mats.map(([id,n]) => el('li', {}, `${data.materials.get(id)?.name ?? id} ×${n.toLocaleString('ja-JP')}`)))) : null,
    el('div', {}, `所持品の装備：${g.storage?.gear?.length ?? 0}個`),
    el('div', {}, `レベル：${(g.party ?? []).map((m) => `${m.name} Lv${m.lv}`).join('、')}`),
  );
}

function draw() {
  const parts = [];
  if (showBlockedSave(view, session, {management:true})) return;
  parts.push(el('div', { class: 'panel small' },
    el('div', {}, session.hasSave ? `セーブあり（最後に保存：${fmt(session.state.savedAt)}）` : 'セーブなし'),
    el('div', { class: 'muted' }, `学習記録：${learning.size}語（全滅しても消えない）`),
  ));

  if (!session.hasSave || !session.game?.party) {
    parts.push(el('a', { class: 'btn primary', href: 'party.html' }, 'パーティーを作ってはじめる'));
    return render(view, parts);
  }

  parts.push(el('h2', {}, '進み具合'), summary());
  if (session.state.lastWipe) {
    const w = session.state.lastWipe;
    parts.push(el('div', { class: 'muted small' }, `前回の全滅：${w.dungeonId ?? '挑戦'}（${fmt(w.at)}）`));
  }

  if (progressError) {
    parts.push(el('p', {class:'error', role:'alert'}, progressError),
      el('p', {class:'small'}, '進行を再開できないため、元のセーブを保持しています。別の画面で保存した場合は、読み込み直してください。'));
  } else if (!session.inDungeon) {
    parts.push(el('a', { class: 'btn primary', href: 'index.html' }, '町へ'));
  } else if (!canResumePublicRun(session.run)) {
    parts.push(el('p', {class:'error'}, 'この旧遠征は再開できません。進み具合を確認し、必要なら学習記録を残してセーブを消してください。'));
  } else {
    parts.push(el('a', { class: 'btn', href: session.run.challenge ? 'challenge.html' : 'dungeon.html' }, '冒険を再開'));
  }

  parts.push(
    el('h2', {}, '閉じて開き直す'),
    el('div', { class: 'muted small' }, '読み込み直すと、最後に保存した状態から始まる。戦闘の途中なら同じ戦闘の続きから。'),
    el('button', { onclick: () => location.reload() }, '読み込み直す'),
    el('details', { class: 'panel' },
      el('summary', {}, 'ゲーム進行の初期化'),
      el('p', {class:'small muted'}, '英語学習の記録は保持します。ゲームの進行だけを消去します。'),
      el('div', { class: 'muted small' }, `大きさ：${session.store.byteSize()}文字`),
      el('button', {
        class: 'ghost error',
        onclick: () => { if (confirm('セーブを消します（学習記録は消えません）。よろしいですか？')) { if (!session.deleteSave()) alert('セーブを消せませんでした。学習記録と元のセーブを保持しています。'); else progressError = null; draw(); } },
      }, 'セーブを消す'),
    ),
  );
  render(view, parts);
}

(async () => {
  try {
    if (showBlockedSave(view, session, {management:true})) return;
    if (!session.game && !session.run) { draw(); return; }
    data = await loadGameData({fixedEquipmentPublicRelease:true});
    // 廃止・無効遠征は確認するだけで書き換えない。削除は明示操作で保存する。
    const run = session.run;
    if (session.game && !session.readOnly && (!run || canResumePublicRun(run))) {
      try {
        // Validate a copy; normal town entry can adopt its rules transactionally.
        // Merely inspecting a save neither migrates it nor changes savedAt.
        const snapshot = structuredClone(session.state);
        normalizeGame(data, snapshot.game, snapshot.run);
      } catch (error) { progressError = error.message; }
    }
    draw();
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`));
  }
})();


