// 表示専用。戦闘・マスター・保存データには丸めを適用しない。
export function roundDisplay(value, digits = 0) {
  const factor = 10 ** digits;
  const scaled = Math.abs(value) * factor;
  // 1.155 のような二進浮動小数の境界を四捨五入し、負数も対称に扱う。
  const rounded = Math.round(scaled + Number.EPSILON * scaled) / factor;
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}
export const displayPercentPoints = value => roundDisplay(value) + '%';
export const displayPercent = rate => displayPercentPoints(rate * 100);
export const displayMultiplier = value => roundDisplay(value, 2) + '倍';
export function displaySignedPoints(value, unit = '%', { zeroSign = '', plus = '+', minus = '-' } = {}) {
  const amount = roundDisplay(value);
  return (amount > 0 ? plus : amount < 0 ? minus : zeroSign) + Math.abs(amount) + unit;
}

// 既存の説明文はマスターを書き換えず表示時に数値単位だけ整形する。
export function displayEffectText(text) {
  return String(text)
    .replace(/((?:命中(?:率|補正)?|会心(?:率|補正)?)(?:が|を|の)?[＋+−-]?\s*)(\d+(?:\.\d+)?)(?:pt|ポイント)/g,
      (_, prefix, value) => prefix + displayPercentPoints(Number(value)))
    .replace(/\d+\.\d+(?:%|％|倍|pt|ポイント)/g, token => {
      const match = token.match(/^(\d+\.\d+)(.+)$/);
      const [, value, unit] = match;
      if (unit === '倍' && value.split('.')[1].length <= 2) return token;
      return roundDisplay(Number(value), unit === '倍' ? 2 : 0) + unit;
    });
}
