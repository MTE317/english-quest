// 耐性などを反映した最終確率に掛ける倍率。全体攻撃スキルには適用しない。
export const sweepingProcText = '命中した各対象に1回ずつ、補正後の付与率の30%で判定';

export function stoneProcText(target) {
  const extra = {
    taunt: '単体攻撃を自分に引き付ける。',
    curse: 'HP回復を防ぐ。',
    doom: '3巡で戦闘不能。ボスには無効。',
  };
  return '正答した通常攻撃・対応する直接攻撃スキルで、主対象に1行動1回まで。'
    + '全体通常攻撃は' + sweepingProcText + '。表示値は耐性・ボス補正前。' + (extra[target] ?? '');
}
