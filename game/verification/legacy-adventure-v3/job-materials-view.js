import { el } from '../../js/dom.js?v=step9-debug-cleanup-1';
import { jobMaterials } from '../../js/job-materials.js?v=step9-debug-cleanup-1';

/** 支払欄だけを更新し、職業一覧のスクロール位置を保つ。 */
export function jobPaymentView(data, game, member, jobId, fee, exchangeUrl, submit, choice) {
  if (!fee) return el('p', { class: 'small' }, '転職費用なし');
  const payment = jobMaterials(data, game, member, jobId);
  const card = el('section', { class: 'temple-payment small', 'aria-label': '初回転職費用' },
    el('strong', {}, '初回転職費用'),
    el('div', { class: 'temple-price' }, 'ゴールド',
      el('span', { class: game.gold < fee ? 'error' : '' },
        fee.toLocaleString('ja-JP') + ' G ／ 所持 ' + game.gold.toLocaleString('ja-JP') + ' G')));
  if (!payment) return card;

  const breakdown = el('p', { role: 'status' });
  const update = () => {
    const { manaId, essenceId } = choice;
    const selected = jobMaterials(data, game, member, jobId, { manaId, essenceId });
    choice.expectedManaPayment = selected.manaPayment;
    choice.breakdown = selected.ready ? selected.costs.map(m => m.name + ' ×' + m.need).join('、') : '';
    breakdown.textContent = choice.breakdown ? '消費内訳　' + choice.breakdown : '';
    submit.disabled = game.gold < fee || !selected.ready;
    warning.textContent = selected.ready ? '' : '選択した素材が足りません。';
  };
  choice.manaId = payment.selected[0].id;
  choice.essenceId = payment.selected[1].id;
  const warning = el('div', { class: 'error', role: 'status' });
  const group = (key, title, rows, baseCount) =>
    el('fieldset', {}, el('legend', {}, title),
      rows.map(({ id, name, need, owned, available, enough }, index) =>
        el('label', {},
          rows.length > 1 ? el('input', { type: 'radio', name: key, value: id, checked: choice[key] === id,
            onchange: () => { choice[key] = id; update(); } }) : null,
          el('span', {}, name, index >= baseCount ? el('small', {}, ' 上位代用') : null),
          el('span', { class: enough ? '' : 'error' }, '×' + need + ' ／ 所持 ' + owned,
            available != null && available !== owned ? el('small', {}, '（合算 ' + available + '個分）') : null))));
  card.append(group('manaId', '魔素', payment.mana, 1),
    group('essenceId', 'エッセンスを1種類選択', payment.essences, 2),
    breakdown, warning, el('a', { href: exchangeUrl }, '道具屋でエッセンスを交換する →'));
  update();
  return card;
}
