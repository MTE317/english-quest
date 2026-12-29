import { equippedMagicStones } from '../magic-stone-state.js';
import { magicStoneCatalog, magicStoneCapacity, MAGIC_STONE_SLOTS } from '../magic-stone-catalog.js';
import { compareResistances, resistancePanel } from './gear-resistances.js?v=ally-grades-1';
import { equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { fixedDisplayName, fixedHandsLabel } from './fixed-gear-card.js?v=equipment-names-magic-1';
import { isFixedEquipmentGear } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { weaponStarFactor, armorStarFactor } from '../early-encounter-balance.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { SLOTS, SLOT_LABEL, gearDef } from '../character.js?v=perf-step8-1';
import { equipmentWeight, weightLabel } from '../equipment-weight.js?v=gear12-1';
import { equipmentStatChanges, rarityOf, rarityLabel } from '../equipment-picker-model.js?v=equipment-ui2-1';

const deltaText = row => {
  const delta = Math.round((row.to - row.from) * 100) / 100;
  return (delta > 0 ? '+' : '') + delta + row.unit;
};
const tone = row => row.to > row.from ? 'gain' : 'loss';

function statsTable(rows) {
  if (!rows.length) return el('p', { class: 'muted small' }, '表示上の能力値に変化はありません。');
  return el('table', { class: 'recommendation-stats' },
    el('thead', {}, el('tr', {}, ['能力', '変更前', '変更後', '増減'].map(label => el('th', { scope: 'col' }, label)))),
    el('tbody', {}, rows.map(row => el('tr', {},
      el('th', { scope: 'row' }, row.id === 'crit' ? 'クリティカル率' : row.label),
      el('td', {}, row.from + row.unit),
      el('td', {}, row.to + row.unit),
      el('td', { class: tone(row) }, deltaText(row))))));
}

function gearName(data, gear) {
  if (!gear) return '未装備';
  const def = gearDef(data, gear);
  if(isFixedEquipmentGear(gear))return fixedDisplayName(def.name)+' +'+gear.quality+'（★'+def.star+(fixedHandsLabel(def)?'・'+fixedHandsLabel(def):'')+'）';
  return def.name + (gear.enh ? ' +' + gear.enh : '') + '（★' + def.star + '・' + rarityLabel(data, rarityOf(gear)) + '）';
}

function stoneChanges(data,game,afterGame,memberId) {
  const old=equippedMagicStones(game,memberId), next=equippedMagicStones(afterGame,memberId);
  const capacity=magicStoneCapacity(game.party.find(m=>m.id===memberId).lv);
  const used=stones=>stones.reduce((n,s)=>n+(magicStoneCatalog.item(s.itemId)?.cost??0),0);
  const label=stone=>{
    if(!stone)return '未装着';
    const def=magicStoneCatalog.item(stone.itemId);
    return def?def.name+'（容量 '+def.cost+'・効果量 '+def.value+def.unit+'）':'不明な魔石';
  };
  const rows=Array.from({length:MAGIC_STONE_SLOTS},(_,slot)=>({
    slot,from:old.find(s=>s.slotIndex===slot),to:next.find(s=>s.slotIndex===slot),
  })).filter(row=>row.from?.uid!==row.to?.uid);
  return [el('h3',{},'魔石の変更'),el('p',{class:'recommendation-weight'},'魔石容量：'+used(old)+' / '+capacity+' → '+used(next)+' / '+capacity),
    rows.length?el('ul',{class:'recommendation-gear-list'},rows.map(({slot,from,to})=>el('li',{},
      el('strong',{},'魔石 '+(slot+1)+'枠'),el('div',{},el('span',{class:'muted'},label(from)),el('span',{class:'recommendation-arrow','aria-hidden':'true'},'→'),
      el('span',{},label(to)))))):el('p',{class:'small muted'},'魔石は変更しません。')];
}

function summaryContent(data, before, after, enabled, blocked, targetStar, game, afterGame=game, mode=null, skillChecks=[]) {
  const star = (member, slot) => member.equip[slot] ? gearDef(data, member.equip[slot]).star : 1;
  const factors = member => ({
    weapon: weaponStarFactor(targetStar, star(member, 'weapon')),
    armor: armorStarFactor(targetStar, star(member,'body'), star(member,'head'), star(member,'arm')),
  });
  const old = targetStar != null ? factors(before) : {}, next = targetStar != null ? factors(after) : {};
  const multiplier = value => Number(value.toFixed(2))+'倍';
  const warning = next.weapon < 1 || next.armor > 1 || next.weapon < old.weapon || next.armor > old.armor;
  const rows = equipmentStatChanges(data, structuredClone(before), structuredClone(after), { roundAttack: true });
  const changes = SLOTS.filter(slot => before.equip[slot]?.uid !== after.equip[slot]?.uid);
  const beforeWeight = equipmentWeight(data, before), afterWeight = equipmentWeight(data, after);
  return [
    el('p', { class: 'recommendation-member' }, after.name, el('span', { class: 'muted small' }, 'Lv ' + after.lv)),
    mode && el('p',{class:'small muted'},'変更対象：'+({equipment:'装備のみ',stones:'魔石のみ',both:'装備と魔石'}[mode]??'')),
    el('div', { class: 'recommendation-overview' },
      el('span', {}, '変更装備 ', el('strong', {}, changes.length + '枠')),
      el('span', { class: 'gain' }, '上昇 ', el('strong', {}, rows.filter(row => row.to > row.from).length)),
      el('span', { class: 'loss' }, '低下 ', el('strong', {}, rows.filter(row => row.to < row.from).length))),
    targetStar != null ? el('div',{class:warning?'equipment-warning small':'small'},
      el('strong',{},'対象★'+targetStar),
      el('p',{},'直接攻撃補正：'+multiplier(old.weapon)+' → '+multiplier(next.weapon)),
      el('p',{},'被ダメージ補正（胴・頭・腕）：'+multiplier(old.armor)+' → '+multiplier(next.armor)),
      warning ? el('p',{},'★不足・補正悪化に注意してください。回復魔法の威力には攻撃補正を適用しません。') : null) : null,
    blocked.length ? el('div', { class: 'equipment-warning', role: 'status' },
      el('strong', {}, '使えなくなる技能'), el('ul', {}, blocked.map(name => el('li', {}, name)))) : null,
    el('h3', {}, 'ステータスの変化'),
    statsTable(rows),
    game && before.equipmentSchema==='fixed-equipment-v1' ?
      resistancePanel(compareResistances(data,game,before,after,afterGame)) : null,
    afterWeight ? el('p', { class: afterWeight.ok ? 'recommendation-weight' : 'equipment-warning' },
      el('strong', {}, '装備重量'), '：' + weightLabel(beforeWeight) + ' → ' + weightLabel(afterWeight)) : null,
    mode ? [el('p',{class:'small muted'},'能力値欄は装備・常時能力の比較です。魔石の戦闘中の効果は下の変更内容をご確認ください。'),
      stoneChanges(data,game,afterGame,after.id),
      el('details',{},el('summary',{},'装着中スキルの使用可否（装備条件）'),
        skillChecks.length?el('ul',{class:'recommendation-gear-list'},skillChecks.map(check=>el('li',{},
          el('strong',{},check.name),el('div',{},el('span',{class:'muted'},check.before),el('span',{class:'recommendation-arrow','aria-hidden':'true'},'→'),el('span',{},check.after)))))
        :el('p',{class:'small muted'},'装着中のスキルはありません。'))] : null,
    enabled.length ? el('p', { class: 'gain small' }, '使えるようになる技能：' + enabled.join('、')) : null,
    changes.length ? [
      el('h3', {}, '変更装備'),
      el('ul', { class: 'recommendation-gear-list' }, changes.map(slot => {
        const from = gearName(data, before.equip[slot]), to = gearName(data, after.equip[slot]);
        const icon = gear => isFixedEquipmentGear(gear) ? equipmentIcon(gearDef(data,gear),data) : null;
        return el('li', {}, el('strong', {}, SLOT_LABEL[slot]), el('div', {},
          el('span', { class: 'muted' }, icon(before.equip[slot]), from), el('span', { class: 'recommendation-arrow', 'aria-hidden': 'true' }, '→'),
          el('span', {}, icon(after.equip[slot]), to + (from === to ? '（別個体）' : ''))));
      })),
    ] : null,
  ];
}

/** おまかせ装備の候補を確認し、確定できた場合のみ結果に切り替える。 */
export function openRecommendedEquipmentDialog({ data, game, before, after, enabled = [], blocked = [], source, focusAfter, onApply, onApplied, targetStar = null, afterGame = game, mode = null, skillChecks = [] }) {
  const scroll = { x: window.scrollX, y: window.scrollY };
  const oldOverflow = document.documentElement.style.overflow;
  let restored = false;
  function restore() {
    if (restored) return;
    restored = true;
    document.documentElement.style.overflow = oldOverflow;
    dialog.remove();
    const focus = source?.isConnected ? source : focusAfter?.();
    focus?.focus({ preventScroll: true });
    window.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' });
  }
  const close = () => { dialog.close(); restore(); };
  const heading = el('h2', { id: 'recommendation-result-title' }, onApply ? 'おまかせ装備の確認' : 'おまかせ装備の結果');
  const error = el('p', { class: 'error small', role: 'alert' });
  const body = el('div', { class: 'equipment-dialog-body recommendation-body' },
    summaryContent(data, before, after, enabled, blocked, targetStar, game,afterGame,mode,skillChecks), error);
  const closeButton = el('button', { type: 'button', onclick: close }, onApply ? 'キャンセル' : '閉じる');
  const applyButton = onApply ? el('button', { type: 'button', class: 'primary', onclick: () => {
    applyButton.setAttribute('disabled', '');
    let actual;
    try {
      actual = onApply();
    } catch (e) {
      error.textContent = e.message;
      applyButton.removeAttribute('disabled');
      return;
    }
    heading.textContent = 'おまかせ装備の結果';
    render(body, summaryContent(data, before, actual, enabled, blocked, targetStar, game,afterGame,mode,skillChecks));
    body.scrollTop = 0;
    closeButton.textContent = '閉じる';
    render(actions, closeButton);
    closeButton.focus({ preventScroll: true });
    // 保存後の画面更新エラーで、確定済みの装備を再適用しない。
    try { onApplied?.(); }
    catch (e) { body.append(el('p', { class: 'error small', role: 'alert' }, '装備は変更済みです。画面を再読み込みしてください：' + e.message)); }
  } }, mode==='stones'?'この魔石に変更する':mode==='both'?'この装備・魔石に変更する':'この装備に変更する') : null;
  const actions = el('footer', { class: 'equipment-dialog-actions' }, applyButton, closeButton);
  const dialog = el('dialog', { class: 'equipment-compare-dialog recommendation-dialog', 'aria-labelledby': heading.id, onclose: restore },
    el('header', { class: 'equipment-dialog-header' }, heading), body, actions);
  document.body.append(dialog);
  dialog.showModal();
  closeButton.focus({ preventScroll: true });
  document.documentElement.style.overflow = 'hidden';
}
