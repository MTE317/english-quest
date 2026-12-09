// 専用のテスト戦闘だけで使う。保存先はメモリ内に限定する。
import { createDebugBattleSession } from './debug-battle.js?v=battle-weakness-preview-1';

export function applyPartyDebugStatus(data, game, battle, statusId) {
  const status = statusId ? data.statusEffects.get(statusId) : null;
  if (statusId && !status) throw new Error('状態異常が見つかりません。');
  if (battle.allies.length !== game.party.length) throw new Error('パーティー人数が一致しません。');
  game.party.forEach((member, index) => {
    member.persist = [];
    delete member.persistState;
    // 敵から受けたときと同じデータ形式。耐性を無視して確実に付与する。
    battle.allies[index].statuses = status ? { [status.id]: { turns: status.turns, n: 1 } } : {};
  });
  battle.log.push(status ? `【デバッグ】全員を${status.name}にした` : '【デバッグ】全員の状態異常を解除した');
}

export function createStatusDebugSession(data, sourceGame, { dungeonId, stoneId, statusId = '', seed = 317 } = {}) {
  if (!sourceGame?.party?.length) throw new Error('先にパーティーを作ってください。');
  if (!data.dungeons.has(dungeonId)) throw new Error('ダンジョンが見つかりません。');
  if (statusId && !data.statusEffects.has(statusId)) throw new Error('状態異常が見つかりません。');
  const session = createDebugBattleSession(data, sourceGame, { dungeonId, stoneId, seed });
  applyPartyDebugStatus(data, session.game, session.run.battle, statusId);
  session.save();
  return session;
}


