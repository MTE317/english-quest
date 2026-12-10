// 見積もりだけ。所持金や道具、状態異常、セーブを書き換えない。
import { maxHp, maxMp } from './character.js?v=difficulty-equipment-1';
import { cureCost } from './temple.js?v=difficulty-equipment-1';
import { feeTier, reviveCost } from './town.js?v=difficulty-equipment-1';

export function townRecoveryQuote(data, game) {
  const down = game.party.filter(member => member.hp <= 0);
  const afflicted = game.party.filter(member => member.persist?.length);
  // 復活だけでHP・MPは戻る。別に宿を使うのは既に生きている仲間に消耗がある場合だけ。
  const rest = game.party.some(member => member.hp > 0
    && (member.hp < maxHp(data, member) || member.mp < maxMp(data, member)));
  const revival = down.reduce((sum, member) => sum + reviveCost(data, member), 0);
  const treatment = afflicted.length ? cureCost(data, game) * afflicted.length : 0;
  const lodging = rest ? data.economy.get(feeTier(data, game)).inn_cheap : 0;
  const total = revival + treatment + lodging;
  return { down: down.length, afflicted: afflicted.length, revival, treatment, lodging, total,
    shortfall: Math.max(0, total - game.gold) };
}
