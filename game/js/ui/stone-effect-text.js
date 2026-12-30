import { magicStoneCatalog as catalog } from '../magic-stone-catalog.js';

// 全体通常攻撃だけの倍率。全体攻撃スキルは主対象への判定を維持する。
export const sweepingProcText = '実HPを削った生存中の各対象に1回ずつ、補正後の付与率の30%で判定';

const effects = catalog.listEffects();
const effect = x => catalog.effect(x.effectId);

// Only direct attacks with an authored status can combine the two chances.
const MATCHING_STATUSES = new Set(['poison','toxic','bleed','burn','bind','blind','sleep','freeze','paralysis','stun','seal','silence','fear']);
export function stoneEffectText(x) {
  const f=effect(x), amount=x.value+(x.unit==='倍率'?'倍':x.unit);
  if(x.exclusive==='element')return ['武器属性の'+amount+'を'+f.name+'に変換',
    '固定物理は'+x.fixedPhysical+'%変換。武器技・固定魔法が元から持つ同属性の部分は威力 +'+x.fixedMagicBonus+'%。変換分は強化対象外。'];
  if(x.exclusive==='proc')return [f.name+'の追加付与率 '+amount,
    '正答時の通常攻撃・対象の直接攻撃で、実HPを削った生存中の主対象に1行動1回。全体通常攻撃は'+sweepingProcText+'。表示値は耐性・ボス補正前。'+
    (MATCHING_STATUSES.has(x.target)?'同じ異常を持つ対象技では、技の失敗率の'+amount+'を付与率に加算。':'')+
    ({taunt:'単体攻撃を自分に引き付ける。',curse:'HP回復を防ぐ。',doom:'3巡で戦闘不能。ボスには無効。'}[x.target]??'')];
  if(x.exclusive==='race')return [f.name.replace(/狩り$/,'')+'への直接ダメージ +'+amount];
  if(f.id==='pursuit_lock')return ['拘束した敵への直接ダメージ +'+amount,
    '睡眠・凍結・麻痺・スタン中、または味方が付与した次の巡まで有効。解除後も有効。攻撃開始時に判定。'];
  if(f.id==='atk_hit')return ['命中率 +'+amount,
    '通常攻撃と、命中判定のある武器依存・物理の直接攻撃スキルに適用。武器の命中上限まで。'];
  const targets=f.targets?.map(t=>effects.find(e=>e.exclusive==='proc'&&e.target===t)?.name??'能力低下');
  return [f.effect.split('（')[0].replace(/(への|の)?(ポイント)?加算$/,'')+' +'+amount,
    targets?'対象　'+targets.join('・'):f.note];
}
