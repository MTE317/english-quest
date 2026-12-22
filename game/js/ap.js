// APはキャラごとの共通残高。転職経験は残高と独立して保持する。
export function normalizeAp(data, member) {
  const legacy = member.ap && typeof member.ap === 'object' ? member.ap : null;
  member.visitedJobs = [...new Set([...(member.visitedJobs ?? []), ...Object.keys(legacy ?? {}), member.job].filter(Boolean))];
  if (member.apVersion !== 1) {
    const balance = legacy ? Object.values(legacy).reduce((sum, value) => sum + validAp(value), 0) : validAp(member.ap);
    // The retired base node cost one old common point. Do not re-create it as
    // unspent AP while translating saves that still use pre-AP balances.
    const spent = [...new Set(member.common ?? [])].reduce((sum, id) =>
      sum + (data.retiredCommonTree?.get(id)?.points ?? data.commonTree?.find(node => node.id === id)?.points ?? (id === 'mana_afterglow' ? 1 : 0)), 0);
    const remaining = Math.max(0, (member.lv ?? 1) - 1 - spent);
    member.ap = balance + remaining * (data.balance?.ap_system?.legacy_common_point_ap ?? 10);
    member.apVersion = 1;
  } else member.ap = validAp(member.ap);
  // 旧訓練のジョブ別小数も合算。整数になった分は一度だけ残高へ。
  const credit = member.trainingCredit;
  if (credit?.ap && typeof credit.ap === 'object') {
    const total = Object.values(credit.ap).reduce((sum, value) => sum + validAp(value), 0);
    const whole = Math.floor(total + 1e-9);
    member.ap += whole;
    credit.ap = Math.round((total - whole) * 1e6) / 1e6;
  }
  return member.ap;
}
// normalizeAp で消費済みの旧ポイントを差し引いてから、今回廃止した分を返す。
// 遠征中の正本と入場時の写しは独立した残高。各々の習得IDを消費して多重返還を防ぐ。
export function refundCommonPassives(data, member) {
  if (!data.retiredCommonTree || !member.common?.length) return 0;
  if (!Array.isArray(member.common)) throw new Error('共通パッシブの習得記録が不正です。');
  if (member.commonPassiveRefund) {
    member.common = [];
    return 0;
  }
  let refund = 0;
  for (const id of new Set(member.common)) {
    const node = data.retiredCommonTree.get(id);
    if (node && node.kind !== 'retired') refund += node.apToLearn;
  }
  if (refund) {
    gainAp(data, member, refund);
    member.commonPassiveRefund = { ap: refund, removed: [] };
  }
  member.common = [];
  return refund;
}

function validAp(value) { return Number.isFinite(value) && value >= 0 ? value : 0; }
export function availableAp(data, member) { return normalizeAp(data, member); }
export function gainAp(data, member, amount) {
  normalizeAp(data, member);
  member.ap += validAp(amount);
}
export function spendAp(data, member, amount) {
  const balance = availableAp(data, member);
  if (!Number.isFinite(amount) || amount < 0 || balance < amount) throw new Error('APが足りない');
  member.ap -= amount;
}
export function hasVisitedJob(member, job) {
  return member.job === job || (member.visitedJobs ?? []).includes(job)
    || Boolean(member.ap && typeof member.ap === 'object' && Object.hasOwn(member.ap, job));
}

