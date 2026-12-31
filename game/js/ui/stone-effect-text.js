import { displayEffectText, displayPercentPoints } from '../ui-number-format.js';
import { magicStoneCatalog as catalog } from '../magic-stone-catalog.js';

// 全体通常攻撃の武器詳細でのみ使用する補足。
export const sweepingProcText = '実HPを削った生存中の各対象に1回ずつ、補正後の付与率の30%で判定';

const effects = catalog.listEffects();
const statusName = target => effects.find(e=>e.exclusive==='proc'&&e.target===target)?.name??'能力低下';
const labels = {
  status_rate:'スキルの状態異常付与率',
  dot_power:'自身が付与した継続ダメージ',
  atk_normal:'通常攻撃の直接ダメージ',
  atk_weapon_skill:'武器依存スキルの直接ダメージ',
  atk_magic:'武器非依存の攻撃魔法の直接ダメージ',
  atk_weak:'弱点属性の直接ダメージ',
  atk_def_pierce:'物理防御無視率',
  atk_res_pierce:'魔法防御無視率',
  atk_crit:'会心ダメージ倍率',
  support_heal:'HP回復スキルの回復量',
  support_buff:'味方への能力上昇効果',
  support_shield:'吸収バリア量',
  support_mp:'スキルMP節約率',
  atk_hit:'命中率',
};

// 効果の種類と実際の数値のみを各魔石画面で共通表示する。
export function stoneEffectText(x) {
  const f=catalog.effect(x.effectId), amount=x.effectId==='atk_hit' ? displayPercentPoints(x.value) : displayEffectText(x.value+(x.unit==='倍率'?'倍':x.unit));
  if(x.exclusive==='element')return [
    '武器属性の'+amount+'を'+f.name+'に変換',
    '固定物理の'+displayPercentPoints(x.fixedPhysical)+'を'+f.name+'に変換／武器技・固定魔法の元の'+f.name+'属性ダメージ +'+displayPercentPoints(x.fixedMagicBonus)
  ];
  if(x.exclusive==='proc')return [f.name+'の追加付与率 '+amount];
  if(x.exclusive==='race')return [f.name.replace(/狩り$/,'')+'への直接ダメージ +'+amount];
  if(x.exclusive==='pursuit'){
    const names=f.targets.map(statusName).join('・');
    return [(f.id==='pursuit_lock'?'拘束中・直近に拘束した敵':'対象状態異常中の敵')+'への直接ダメージ +'+amount,
      '対象：'+names];
  }
  if(f.category==='物理属性強化')return [f.name+'属性ダメージ +'+amount];
  return [(labels[f.id]??f.effect.split('（')[0].replace(/(への|の)?(ポイント)?加算$/,''))+' +'+amount];
}
