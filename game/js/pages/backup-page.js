import { safeStorage } from '../storage.js?v=learning-variety-1';
import { backupFilename, makeBackup, inspectBackup, readBackupData, restoreBackup,
  backupStatus, markBackup, BACKUP_MAX_BYTES } from '../save-backup.js?v=collection-xp-d-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';

const view = document.getElementById('view');
const storage = safeStorage();
const fmt = ms => ms ? new Date(ms).toLocaleString('ja-JP') : 'なし';
let prepared = null, busy = false, message = null, dataPromise;
let fileToken = 0;

async function validateGame(state) {
  if (!state?.game) return;
  const [{loadGameData}, {normalizeGame}, {canResumePublicRun}] = await Promise.all([
    import('../gamedata.js?v=collection-xp-d-1'),
    import('../game-state.js?v=collection-xp-d-1'),
    import('../ui/current-run-view.js?v=d-route-1'),
  ]);
  if (state.run && !canResumePublicRun(state.run)) throw Error('この遠征は現行版で再開できません。');
  dataPromise ??= loadGameData({fixedEquipmentPublicRelease:true}).catch(error => { dataPromise=null; throw error; });
  // 通常のセーブ確認と同じ現行マスターでコピーだけを検査する。
  const copy = structuredClone(state);
  normalizeGame(await dataPromise, copy.game, copy.run);
}

function download() {
  try {
    const backup = makeBackup(storage);
    const json = JSON.stringify(backup);
    // 現行の形式として読めることを確認。過去の正本は勝手に変換しない。
    inspectBackup(json);
    const url = URL.createObjectURL(new Blob([json], {type:'application/json'}));
    const link = el('a', {href:url, download:backupFilename(backup.exportedAt)});
    document.body.append(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(()=>URL.revokeObjectURL(url), 60000); }
    const marked = markBackup(storage, backup.exportedAt);
    message = {ok:true, text:'バックアップファイルを出力しました。スマホの「ファイル」やダウンロード先に保存されたことを確認してください。' +
      (marked?'':'（出力日時を記録できませんでした。）')};
  } catch (error) { message={ok:false,text:error.message}; }
  draw();
}

async function choose(file) {
  const token = ++fileToken;
  prepared = null; message = null;
  if (!file) { busy=false; draw(); return; }
  busy=true; draw();
  try {
    if (file.size > BACKUP_MAX_BYTES) throw Error('バックアップファイルが大きすぎます。');
    const json = await file.text();
    const inspected = inspectBackup(json);
    await validateGame(inspected.game);
    if (token !== fileToken) return;
    // 確認画面で比較した端末データと異なる場合は復元を拒否する。
    prepared = {json,inspected,expected:readBackupData(storage)};
  } catch (error) {
    if (token === fileToken) message={ok:false,text:'ファイルを復元できません：'+error.message};
  } finally {
    if (token === fileToken) { busy=false; draw(); }
  }
}

async function restore() {
  if (!prepared || busy) return;
  if (!confirm('現在のゲーム進行・学習記録・設定を、選んだバックアップで上書きします。よろしいですか？')) return;
  busy=true;
  const candidate=prepared;
  draw();
  try {
    await restoreBackup(storage,candidate.json,candidate.expected,validateGame);
    // 取得日の古いファイルを復元しても、古さの通知を隠さない。
    markBackup(storage,candidate.inspected.backup.exportedAt);
    prepared=null;
    message={ok:true,text:'復元しました。町に戻ると、バックアップの続きから再開できます。'};
  } catch (error) {
    prepared=null; message={ok:false,text:error.message};
  } finally { busy=false; draw(); }
}

function preview() {
  const {backup,game,learning}=prepared.inspected;
  const g=game?.game;
  const levels=g?.party?.map(m=>m.name+' Lv'+m.lv).join('、');
  return el('section',{class:'panel','aria-label':'復元内容'},
    el('h2',{},'復元内容の確認'),
    el('p',{class:'small'},'バックアップ取得日時：'+fmt(backup.exportedAt)),
    el('p',{class:'small'},'ゲーム進行：'+(g?(game.run?'遠征・戦闘の途中':'町')+'（保存：'+fmt(game.savedAt)+'）':'なし')),
    g ? el('p',{class:'small'},'所持金：'+Number(g.gold).toLocaleString('ja-JP')+' G') : null,
    levels ? el('p',{class:'small'},levels) : null,
    el('p',{class:'small'},'単語の学習記録：'+Object.keys(learning?.words??{}).length+'語'),
    el('p',{class:'small'},'設定：'+(backup.data.settings===null?'なし':'あり')),
    el('p',{class:'small error'},'復元すると現在のゲーム進行・学習記録・設定が上書きされます。先に現在のバックアップを取ることをおすすめします。'),
    el('button',{class:'primary',type:'button',disabled:busy,onclick:restore},'このデータを復元'),
    el('button',{class:'ghost',type:'button',disabled:busy,onclick:()=>{prepared=null;draw();}},'キャンセル'));
}

function draw() {
  const status=backupStatus(storage);
  let hasData=false;
  try { hasData=Object.values(readBackupData(storage)).some(x=>x!==null); } catch {}
  const input=el('input',{type:'file',accept:'.json,application/json','aria-label':'バックアップファイル',
    disabled:busy,onchange:event=>choose(event.target.files?.[0])});
  render(view,
    el('section',{class:'panel'},
      el('h2',{},'バックアップを保存'),
      el('p',{class:'small'},'最終バックアップ出力：'+fmt(status.lastBackupAt)),
      status.overdue?el('p',{class:'small error',role:'status'},'7日以上バックアップを取っていません。'):null,
      el('p',{class:'small muted'},'ゲーム進行・学習履歴・設定を1つのJSONファイルとして端末に保存します。自動保存は今までどおりです。'),
      el('button',{type:'button',class:'primary',disabled:busy||!hasData,onclick:download},'バックアップを保存')),
    el('section',{class:'panel'},
      el('h2',{},'バックアップから復元'),
      el('p',{class:'small muted'},'保存したJSONファイルを選んでください。復元前に他のゲーム画面・タブを閉じてください。'),
      input),
    busy?el('p',{role:'status'},'確認・処理中…'):null,
    prepared?preview():null,
    message?el('p',{class:message.ok?'panel':'panel error',role:message.ok?'status':'alert'},message.text):null);
}
draw();
