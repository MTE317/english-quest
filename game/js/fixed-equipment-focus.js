// One stable key per target. Keep the physical subtype for icons and saved gear.
const cloakGroup = {
  cloak_balanced:'mobility', cloak_fast:'mobility', cloak_dodge:'mobility',
  cloak_single:'single', cloak_null:'single', cloak_multi:'multi', cloak_status:'status',
};
export const FOCUS_LABELS = Object.freeze({
  mobility:'旅・機動', single:'単属性・無属性', multi:'複数属性', status:'状態異常耐性',
  acc_stat:'能力上昇', acc_trade:'代償', acc_res:'属性耐性', acc_status:'状態異常耐性', acc_special:'特殊能力',
  small_shield:'小盾', shield:'標準盾・魔法盾', great_shield:'大盾',
  light:'軽装', medium:'中装', heavy:'重装',
});
export function focusSubtype(row) {
  if(row.category==='cloak')return cloakGroup[row.fixed.kind];
  if(row.category==='accessory')return row.fixed.kind;
  return row.subtype;
}

export function matchesDropFocus(row,focus) {
  return row.category===focus.category && (focus.mode==='category'
    || (focusSubtype(row)===focus.subtype && (focus.slot===undefined||row.slot===focus.slot)));
}
