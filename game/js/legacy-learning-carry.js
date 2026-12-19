// 旧ゲームの進行は読み込まない。初回のv5作成時だけ、旧保存内の
// 学習日誌（報酬使用履歴込み）と詠唱学習を取り出す。
import { reportStorageError } from './storage.js?v=adventure-learning-1';

const V2 = 'englishQuest.save.v2';
const V4 = 'englishQuest.save.v4';
const CHANTS = 'englishQuest.chantBackup.v2';
const BACKUPS = ['beforeV4', 'beforeEquipmentWeight', 'beforeCombatGeneration', 'beforeEquipmentGeneration'].map(s => V2 + '.' + s);
const KEYS = [V4, V2, ...BACKUPS, CHANTS];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function learningCarry(game) {
  const carry = {};
  for (const key of ['chants', 'studyJournal']) {
    if (game?.[key] == null) continue;
    if (!record(game[key])) throw new Error('学習記録の形式を確認できません。元の保存を保持しています。');
    carry[key] = structuredClone(game[key]);
  }
  return carry;
}

export function hasLegacyGame(storage) {
  return KEYS.some(key => storage?.getItem(key) != null);
}

export function readLegacyLearning(storage) {
  const slots = new Map(KEYS.map(key => [key, storage?.getItem(key) ?? null]));
  const parse = key => {
    const raw = slots.get(key);
    if (raw == null) return null;
    const d = JSON.parse(raw);
    if (!record(d) || !Number.isSafeInteger(d.version) || d.version < 1 || d.version > 4 || !record(d.game))
      throw new Error('旧セーブ内の学習記録を確認できません。元の保存を保持しています。');
    return d;
  };
  let old = parse(slots.get(V4) != null ? V4 : V2);
  if (!old || old.retiredSaveSlot) {
    // 正本がすでにないときだけ、残っている移行控えから学習の記録を救う。
    // 正本が破損しているときには古い控えで黙って上書きしない。
    const backups = BACKUPS.filter(key => slots.get(key) != null).map(parse).filter(d => !d.retiredSaveSlot);
    old = backups.sort((a,b) => (Number(b.savedAt)||0) - (Number(a.savedAt)||0))[0] ?? null;
    if (!old && slots.get(V2) != null && parse(V2)?.retiredSaveSlot)
      throw new Error('旧セーブの正本が見つからず学習記録を確認できません。元の保存を保持しています。');
  }
  const carry = learningCarry(old?.game);
  if (carry.chants == null && slots.get(CHANTS) != null) {
    const chants = JSON.parse(slots.get(CHANTS));
    if (chants != null) Object.assign(carry, learningCarry({chants}));
  }
  return {carry, slots};
}

// 旧タブの直近の書込みを消さない。新しい正本の保存成功後だけ実行。
// 破損控え、単語学習、設定、その他のキーは一切対象にしない。
export function retireLegacySlots(storage, slots) {
  for (const [key, raw] of slots) {
    if (raw == null) continue;
    try {
      if (storage.getItem(key) === raw) storage.removeItem(key);
    } catch (error) { reportStorageError('retired-game-storage', error); }
  }
}
