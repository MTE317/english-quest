import { ensureLoadout, equipSkill } from './growth.js?v=enemy-redesign-runtime-1';
import { reconcileOffhand, gearDef } from './character.js?v=enemy-redesign-runtime-1';
import { recoverTownParty } from './town-recovery.js?v=enemy-redesign-runtime-1';

// 戦闘の actionSkills / ultimateSkills が読む配列だけを並び替える。
export function moveSkill(data, member, kind, id, step) {
  if (!['actions', 'ultimate'].includes(kind) || ![-1, 1].includes(step)) return false;
  const ids = ensureLoadout(data, member)[kind];
  const i = ids.indexOf(id), j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return true;
}

// 追加・交換・解除を同じ手順で検証する。交換途中の一時的なパッシブ不足で
// サブ武器を返さないよう、完成したセットにだけ二刀流の判定を適用する。
export function replaceSkills(data, game, member, kind, remove, incoming = null) {
  const draft = { ...member, loadout: structuredClone(member.loadout) };
  const ids = ensureLoadout(data, draft)[kind];
  if (!Array.isArray(ids) || remove.some(id => !ids.includes(id)) || ids.includes(incoming)) {
    throw new Error('スキルのセットを確認してください。');
  }
  const position = ids.findIndex(id => remove.includes(id));
  draft.loadout[kind] = ids.filter(id => !remove.includes(id));
  if (incoming) {
    equipSkill(data, draft, incoming);
    const next = draft.loadout[kind];
    if (next.at(-1) !== incoming) throw new Error('同じ種類のスキルを選んでください。');
    if (position >= 0) next.splice(position, 0, next.pop());
  }
  member.loadout = draft.loadout;
  const sub = member.equip?.offhand;
  if (kind === 'passives' && reconcileOffhand(data, game, member)) {
    return `${gearDef(data,sub).name}を所持品に戻しました（二刀流の条件を満たさなくなったため）。`;
  }
  return '';
}

export function saveLoadout(data, session, index, edit) {
  return session.transactTown(game => {
    const message = edit(game, game.party[index]);
    recoverTownParty(data, game);
    return message;
  });
}
