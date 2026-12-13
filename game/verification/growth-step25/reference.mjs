// Frozen release baseline from main cc7068d (pre-rollout). Verification only.
export const ORIGINAL_XP_EXPR='37.5 * Lv^1.5';
export const SMOOTH_XP_EXPR='round(37.5 * Lv^1.5) * (1 - min(1, max(0, Lv - 9))) + max(round(37.5 * Lv^1.5) * 0.5, 1013 + 25 * (Lv - 9)) * min(1, max(0, Lv - 9))';
export function xpReference(data) {
 return {...data,balance:{...data.balance,player:{...data.balance.player,xp_to_next:ORIGINAL_XP_EXPR}}};
}
