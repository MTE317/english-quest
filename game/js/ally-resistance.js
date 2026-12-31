import { roundDisplay } from './ui-number-format.js';
// 味方の属性ダメージ・状態異常付与率に共通の表示基準。敵の相性表とは別。
export const ALLY_RESISTANCE = Object.freeze([
  { symbol:'×', label:'大弱点', kind:'vulnerable', hint:'25%以上増加' },
  { symbol:'▲', label:'弱点', kind:'weak', hint:'10%以上増加' },
  { symbol:'-', label:'標準', kind:'normal', hint:'増加10%未満・軽減25%未満' },
  { symbol:'○', label:'耐性', kind:'resist', hint:'25%以上軽減' },
  { symbol:'◎', label:'強耐性', kind:'strong', hint:'50%以上軽減' },
  { symbol:'★', label:'完全無効', kind:'immune', hint:'100%軽減' },
]);

export function allyResistanceGrade(multiplier) {
  if (multiplier <= 0) return ALLY_RESISTANCE[5];
  if (multiplier <= .5) return ALLY_RESISTANCE[4];
  if (multiplier <= .75) return ALLY_RESISTANCE[3];
  if (multiplier >= 1.25) return ALLY_RESISTANCE[0];
  if (multiplier >= 1.1) return ALLY_RESISTANCE[1];
  return ALLY_RESISTANCE[2];
}

// 判定は丸める前の値を使用。境界の直前で表示だけが次の段階にならないようにする。
export function resistanceValue(multiplier) {
  const grade = allyResistanceGrade(multiplier);
  if (multiplier <= 0) return { ...grade, rate:'無効', effect:'' };
  const rounded = roundDisplay(multiplier, 2);
  const crossed = allyResistanceGrade(rounded) !== grade || (rounded === 1 && multiplier !== 1);
  const suffix = crossed ? (multiplier > rounded ? '超' : '未満') : '';
  const rate = '×' + rounded.toFixed(2) + suffix;
  const amount = roundDisplay(Math.abs(1 - rounded) * 100);
  const effect = multiplier === 1 ? '等倍' :
    (crossed ? (amount === 0 ? '1%未満' : amount + '%未満') : amount + '%') +
    (multiplier < 1 ? '軽減' : '増加');
  return { ...grade, rate, effect };
}
