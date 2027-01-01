// 手動バックアップ専用。通常の自動保存先・保存形式は変更しない。
import { SAVE_KEY, SAVE_VERSION } from './save-format.js?v=save-v5-1';
import { LEARNING_KEY, withLearningLock } from './storage.js?v=learning-variety-1';
import { SaveStore } from './save.js?v=collection-xp-d-1';

// Settings is the third known storage key, deliberately allowlisted (see storage.js).
export const SETTINGS_KEY = 'englishQuest.settings.v1';
export const BACKUP_META_KEY = 'englishQuest.backup.v1';
export const BACKUP_INTERVAL = 7 * 86400000;
export const BACKUP_MAX_BYTES = 32 * 1024 * 1024;
const FORMAT = 'EnglishQuest.backup';
const FIELDS = { game: SAVE_KEY, learning: LEARNING_KEY, settings: SETTINGS_KEY };
const names = Object.keys(FIELDS);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const integer = x => Number.isSafeInteger(x);
const count = x => integer(x) && x >= 0;
const timestamp = x => count(x) && x > 0 && x <= 8640000000000000;
const textArray = x => Array.isArray(x) && x.every(id => typeof id === 'string');
const own = (x, key) => Object.hasOwn(x, key);

function requiredStorage(storage) {
  if (!storage) throw Error('端末の保存領域を利用できません。');
  return storage;
}
export function readBackupData(storage) {
  requiredStorage(storage);
  return Object.fromEntries(names.map(name => [name, storage.getItem(FIELDS[name])]));
}
const hasData = data => names.some(name => data[name] !== null);
const same = (a, b) => names.every(name => a[name] === b[name]);

// 内容の欠損や偶発的な編集を検出するためのチェックサム（認証・暗号化ではない）。
function checksum(at, data) {
  const raw = JSON.stringify([FORMAT, 1, at, ...names.map(name => data[name])]);
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
export function backupFilename(at) {
  const d = new Date(at);
  const pad = n => String(n).padStart(2, '0');
  return 'EnglishQuest_' + d.getFullYear() + pad(d.getMonth()+1) + pad(d.getDate()) + '_' +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.json';
}
export function makeBackup(storage, at = Date.now()) {
  const data = readBackupData(storage);
  if (!hasData(data)) throw Error('保存するデータがありません。');
  if (!timestamp(at)) throw Error('バックアップ日時が不正です。');
  return { format: FORMAT, version: 1, exportedAt: at, data, checksum: checksum(at, data) };
}
function parseRecord(raw, label) {
  if (raw === null) return null;
  let obj;
  try { obj = JSON.parse(raw); } catch { throw Error(label + 'が壊れています。'); }
  if (!record(obj)) throw Error(label + 'の形式が不正です。');
  return obj;
}

// 学習読み込みは後方互換のため不正な項目を無視することがある。
// 復元時は黙って捨てず、ファイル全体を拒否する。
function validateLearning(raw) {
  const l = parseRecord(raw, '単語学習記録');
  if (!l) return null;
  const fail = () => { throw Error('単語学習記録の形式が不正、または非対応です。'); };
  if (l.v !== 2 || !record(l.words)) fail();
  for (const a of Object.values(l.words)) {
    if (!Array.isArray(a) || ![9,10,12].includes(a.length) ||
        !a.slice(0,8).every(Number.isFinite) || ![1,2].includes(a[8]) ||
        (a.length >= 10 && a[9] !== null && ![1,2,3,4].includes(a[9])) ||
        (a.length === 12 && (!count(a[10]) || !integer(a[11])))) fail();
  }
  if (own(l,'everLearned') && !textArray(l.everLearned)) fail();
  if (own(l,'daily') && (!record(l.daily) || Object.entries(l.daily).some(([day,a]) =>
    !integer(Number(day)) || !Array.isArray(a) || a.length !== 2 || !a.every(count) || a[1] > a[0]))) fail();
  if (own(l,'introduced') && (!record(l.introduced) || Object.entries(l.introduced).some(([day,ids]) =>
    !integer(Number(day)) || !textArray(ids)))) fail();
  if (own(l,'resetAt') && !count(l.resetAt)) fail();
  if (own(l,'read') && !textArray(l.read)) fail();
  for (const key of ['awakened','exams']) if (own(l,key) && !record(l[key])) fail();
  if (own(l,'answerReceipts') && (!Array.isArray(l.answerReceipts) || l.answerReceipts.some(r =>
    !record(r) || typeof r.id !== 'string' || typeof r.wordId !== 'string' ||
    typeof r.correct !== 'boolean' || !Number.isFinite(r.time)))) fail();
  if (own(l,'questionOrder')) {
    const q = l.questionOrder;
    if (!record(q) || !integer(q.revision) || q.revision < 1 || !integer(q.day) ||
        !count(q.asked) || !count(q.mixCredit) || q.mixCredit > 199 || !Array.isArray(q.lastAskedAt) ||
        q.lastAskedAt.some(pair => !Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' ||
          !integer(pair[1]) || pair[1] < 1 || pair[1] > q.asked)) fail();
  }
  return l;
}
function readGame(raw) {
  if (raw === null) return null;
  const original = parseRecord(raw, 'ゲーム進行');
  if (original.version !== SAVE_VERSION) throw Error('現行v5以外のセーブは復元できません。');
  // SaveStore は圧縮UID・魔石など現行の形式を検証する。破損控えは隔離したメモリにだけ書く。
  const staged = new Map([[SAVE_KEY, raw]]);
  const store = new SaveStore({ getItem:k=>staged.get(k)??null, setItem:(k,v)=>staged.set(k,v) });
  const result = store.read();
  if (result.status === 'ok') return result.data;
  if (result.status === 'none' && original.game === null && original.run === null && record(original.learningCarry))
    return original;
  throw Error(result.error || 'ゲーム進行の形式が不正です。');
}

/** 現行保存先の3項目を欠落させず、別アプリ/旧版/破損ファイルを拒否する。 */
export function inspectBackup(json) {
  if (typeof json !== 'string' || json.length > BACKUP_MAX_BYTES) throw Error('バックアップファイルが大きすぎます。');
  const b = parseRecord(json, 'バックアップファイル');
  if (!b || b.format !== FORMAT || b.version !== 1 || !timestamp(b.exportedAt) ||
      !record(b.data) || Object.keys(b.data).length !== names.length ||
      !names.every(name => own(b.data,name) && (b.data[name] === null || typeof b.data[name] === 'string')) ||
      !hasData(b.data)) throw Error('English Questの現行バックアップ形式ではありません。');
  if (b.checksum !== checksum(b.exportedAt, b.data)) throw Error('バックアップの内容が破損または変更されています。');
  const game = readGame(b.data.game);
  const learning = validateLearning(b.data.learning);
  parseRecord(b.data.settings, '設定');
  return { backup:b, game, learning };
}

function applyValue(storage, name, raw) {
  const key = FIELDS[name];
  if (raw === null) storage.removeItem(key);
  else storage.setItem(key, raw);
}
function orderedChanges(from, to) {
  // 容量を解放する変更を先に行う。書込失敗時の巻き戻しにも同じ順序を利用。
  return names.filter(name => from[name] !== to[name]).sort((a,b) =>
    ((to[a]?.length??0)-(from[a]?.length??0))-((to[b]?.length??0)-(from[b]?.length??0)));
}

/** validateGame は公開マスターを用いて、隔離した読込済み進行を検証する。 */
export async function restoreBackup(storage, json, expected, validateGame, at = Date.now()) {
  const inspected = inspectBackup(json);
  if (inspected.game?.game) {
    if (typeof validateGame !== 'function') throw Error('ゲーム進行の検証が必要です。');
    await validateGame(inspected.game);
  }
  // Promise rejection is raised after releasing the cross-tab learning mutex.
  const result = await withLearningLock(() => {
    try {
      const before = readBackupData(storage);
      if (!same(before, expected)) throw Error('確認後にセーブが更新されました。ファイルを選び直してください。');
      // 将来版の正本は機能追加前の保存契約どおり上書きしない。
      if (before.game !== null) {
        let version;
        try { version = JSON.parse(before.game)?.version; } catch {}
        if (version > SAVE_VERSION) throw Error('端末に新しいバージョンのセーブがあるため復元できません。');
      }
      const next = {...inspected.backup.data};
      // 復元前のタブに古い学習記録を合流させない（既存の学習リセット境界を利用）。
      if (next.learning !== null || before.learning !== null) {
        const learning = inspected.learning ?? {v:2, words:{}, daily:{}, introduced:{}, everLearned:[]};
        let previousReset = 0;
        try { const n=JSON.parse(before.learning)?.resetAt; previousReset=count(n)?n:0; } catch {}
        next.learning = JSON.stringify({...learning, resetAt:Math.max(at, previousReset+1, (learning.resetAt??0)+1)});
      }
      // セーブの内容・元の保存日時は維持し、古い画面の上書き判定だけ区別する。
      if (next.game !== null) next.game = JSON.stringify({...JSON.parse(next.game), restoredAt:at});
      try {
        for (const name of orderedChanges(before,next)) applyValue(storage,name,next[name]);
        if (!same(readBackupData(storage),next)) throw Error('保存結果を確認できませんでした。');
      } catch (error) {
        try {
          const partial = readBackupData(storage);
          for (const name of orderedChanges(partial,before)) applyValue(storage,name,before[name]);
          if (!same(readBackupData(storage),before)) throw Error('巻き戻し結果が一致しません。');
        } catch {
          throw Error('復元と巻き戻しに失敗しました。バックアップファイルを保管し、保存領域を確認してください。');
        }
        throw Error('復元できませんでした。元のセーブは保持しています（' + (error.message??error) + '）。');
      }
      return {ok:true};
    } catch (error) { return {ok:false,error}; }
  });
  if (!result.ok) throw result.error;
  return inspected;
}

function readMeta(storage) {
  try {
    const m = JSON.parse(storage?.getItem(BACKUP_META_KEY)??'null');
    return record(m) ? m : {};
  } catch { return {}; }
}
function writeMeta(storage, value) {
  try { storage.setItem(BACKUP_META_KEY, JSON.stringify(value)); return true; }
  catch { return false; }
}
/** ゲーム・学習記録がある端末だけ起算。設定だけの端末には通知しない。 */
export function backupStatus(storage, now = Date.now()) {
  try {
    const data = readBackupData(storage);
    const active = data.game !== null || data.learning !== null;
    const m = readMeta(storage);
    const last = timestamp(m.lastBackupAt) && m.lastBackupAt <= now ? m.lastBackupAt : null;
    let first = timestamp(m.firstSeenAt) && m.firstSeenAt <= now ? m.firstSeenAt : null;
    if (active && first === null && last === null) {
      first = now;
      writeMeta(storage, {...m,firstSeenAt:first});
    }
    const anchor = last ?? first;
    return { active, lastBackupAt:last, overdue:active && anchor !== null && now-anchor >= BACKUP_INTERVAL };
  } catch { return { active:false, lastBackupAt:null, overdue:false }; }
}
export function markBackup(storage, at = Date.now()) {
  return writeMeta(storage, {...readMeta(storage), lastBackupAt:at});
}
