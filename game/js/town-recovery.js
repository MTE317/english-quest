import { maxHp, maxMp } from './character.js?v=job-change-auto-equipment-2';

/** 町では無料で全員を完全回復する。進行中の遠征には適用しない。 */
export function recoverTownParty(data, game, run = null) {
  if (!game || run) return;
  if (game.facilities) delete game.facilities.inn;
  for (const member of game.party ?? []) {
    // 最大HPを下げる状態異常・旧宿泊効果を先に外してから上限を計算する。
    member.persist = [];
    delete member.persistState;
    delete member.room;
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
}
