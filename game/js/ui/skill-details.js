import { displayPercent as percent, displayMultiplier as multiplier, displaySignedPoints, displayEffectText } from '../ui-number-format.js';
import { expansionLabels } from './skill-upgrade.js?v=collection-xp-d-1';
import { skillConditions } from './skill-conditions.js?v=skill-fixed-1';
import {design, RACE_PASSIVE_CAP} from '../f2.js';
import { jobEffectRows } from './job-effect-rows.js?v=collection-xp-d-1';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { effectiveSkill, learnedSkillLevel, skillWeaponBlock } from '../growth.js?v=collection-xp-d-1';
import { battleSkillMp } from '../battle.js?v=collection-xp-d-1';
import { enemyStatusDuration, playerAuthoredRate, statusBaseRateFor, statusRateCap } from '../status-balance.js';
import { ACTIVE_COVER_ATTACK_BONUS } from '../job-combat.js?v=collection-xp-d-1';
import { skillSummary, healingSkillReference } from '../skill-effects.js?v=skill-copy-2-skill-fixed-1';
import { skillCategory, skillCostLabel, skillWeaponText } from './skill-presentation.js?v=collection-xp-d-1';
import { skillEffectCategory } from '../skill-display-order.js?v=collection-xp-d-1';
import { skillIcon } from './skill-icons.js?v=collection-xp-d-1';

const stats = {
  luk: '運', mag: '魔力', crt: '会心率', crit_dmg: '会心ダメージ', counter_power: '反撃ダメージ',
  hp: '最大HP', mp: '最大MP', str: '力', def: '防御力', res: '魔法防御力',
  mnd: '精神力', spd: '素早さ', dex: '器用さ', healp: '回復量', eva: '回避率', accuracy: '命中率',
};

// 未習得なら習得直後、習得済みなら実際に発動する性能。強化画面のLv1比とは区別する。
export function skillDetails(data, member, skill, battle = null) {
  const current = effectiveSkill(data, member, skill);
  const e = current.effect, r = e.rules ?? {};
  const rows = [];
  const add = (label, value, tone = '') => rows.push({ label, value: displayEffectText(value), tone });
  function change(label, rate, unit = '%', cost = false) {
    if (!rate) return;
    const signed = displaySignedPoints(rate * 100, unit === 'pt' && /命中|会心(?!ダメージ)/.test(label) ? '%' : unit);
    add(label, signed, cost ? 'loss' : 'gain');
  }
  function statChanges(values, prefix = '', debuff = false) {
    for (const [key, value] of Object.entries(values ?? {})) {
      if (key === 'cut') change('被ダメージ', -value);
      else if (key === 'pcut') change('物理被ダメージ', -value);
      else if (key === 'mcut') change('魔法被ダメージ', -value);
      else if (key === 'down:def') change('防御力', -value, '%', true);
      else if (stats[key]) change(prefix + stats[key], debuff ? -value : value,
        ['eva', 'accuracy', 'crt'].includes(key) ? 'pt' : '%', value < 0);
    }
  }
  if (e.m != null) {
    if (e.hits?.length > 1) {
      const total = e.hits.reduce((sum, part) => sum + part, 0);
      add('基礎威力（全段合計）', multiplier(e.m * total));
      add('連撃の内訳', e.hits.every(part => part === e.hits[0])
        ? multiplier(e.m * e.hits[0]) + ' × ' + e.hits.length + '回'
        : e.hits.map(part => multiplier(e.m * part)).join(' ＋ '));
    } else add(['heal','heal_all'].includes(skill.kind) ? '基礎回復量' : '基礎威力', multiplier(e.m));
  }
  if (skill.kind !== 'passive') {
    const mp = battleSkillMp(data, member, skill, { battle, actor: battle?.turn?.i });
    add('消費MP', mp);
    if (mp !== current.mp) add('補正前の消費MP', current.mp);
  }
  if (skill.isFinal) add('発動条件', '奥義ゲージ満タン');
  if (e.defign) add('防御無視率', percent(e.defign));
  change('会心率', e.crt, 'pt');
  if(typeof r.expansion==='number'){
    const v=r.expansion;
    add(expansionLabels[current.job],current.job==='thief'?displaySignedPoints(v):
      ['gambler','white_mage','paladin'].includes(current.job)?multiplier(v):percent(v));
  }else if(r.expansion&&current.kind==='passive'){
    const fixed={monk:'通常攻撃1回',dark_knight:'軽減25% ／ 回復量−25%',astrologer:'追加MP2 ／ HP50%以下・90%以上',alchemist:'複合強化＋30%'};
    add('固有効果',fixed[current.job]);
  }
  if(r.thirdPower)add('反復三段階',multiplier(r.thirdPower));
  if(r.sleepPower)add('睡眠時の威力',multiplier(r.sleepPower));
  if(e.hitPoints)add('命中補正',e.hitPoints.map(v=>displaySignedPoints(v, '%', { zeroSign:'±', plus:'＋' })).join(' ／ '));
  else change('命中率', e.accuracy, 'pt');
  if(current.id==='V2-gunner-A09')add('未行動時の威力',multiplier(e.m*r.skill_multiplier_when.m)+'（同条件は最大のみ）');
  if(current.id==='V2-ninja-A02'&&r.substitute?.save)add('影替わりで回避後','直後の風遁・霧遁のMP−20%');
  if(current.id==='V2-sword_saint-U01')add('反復3回', '7.00倍・反復を消費');
  if(current.id==='V2-overlord-A09'&&battle?.turn?.side==='ally'){
    const a=battle.allies[battle.turn.i];
    add('味方の攻撃', (a.sovereignFormation??0)+'回 ／ 今巡の他の攻撃者 '+battle.allies.filter(x=>x!==a&&x.attackedRound===battle.round).length+'人');
  }
  statChanges(e.mod);
  if (e.mod?.mp_regen) add('ダンジョン勝利時（生存時）', '自分の最大MPの' + percent(e.mod.mp_regen) + 'を回復');
  statChanges(e.buff);
  statChanges(r.attack_self_buff?.values, '自分の');
  if (r.attack_after) {
    statChanges(r.attack_after.debuff, '敵の', true);
    add('弱体の基本成功率', percent(r.attack_after.rate));
  }
  const fear = r.garden?.beastFear?.rate ?? r.legendFirst?.fear ?? r.horizon_pet_fear;
  const status = fear ? { id:'fear', rate:fear, turns:r.garden?.beastFear?.turns ?? data.statusEffects.get('fear').turns }
    : e.st ? { id:e.st[0], rate:e.st[1], turns:e.status_turns }
    : r.normal_hit_status ?? (r.selected_normal_bleed && { id:'bleed', ...r.selected_normal_bleed });
  if (status) {
    const name = (r.garden?.beastFear ? '獣化時の' : '') + data.statusEffects.get(status.id).name;
    const rate = playerAuthoredRate(status.id, status.rate, current);
    add(name + 'の基本付与率', percent(rate));
    const adjusted = statusBaseRateFor(data, status.id, rate);
    const cap = statusRateCap(status.id, false);
    if (adjusted !== rate) add('状態異常補正後（耐性なし）', percent(Math.min(cap, adjusted)));
    if (cap < 1) add('付与率上限（通常敵／ボス）', percent(cap) + '／' + percent(statusRateCap(status.id, true)));
    if (status.turns) {
      const turns = enemyStatusDuration(status.id, false, false, status.turns);
      if (status.id === 'petrify') add('基本持続', '解除されるまで');
      else if (turns === status.turns) add('基本持続', turns + '行動');
      else {
        add('恐怖の持続（通常敵）', turns + '行動');
        add('恐怖の持続上限（ボス）', enemyStatusDuration(status.id, true, false, turns) + '行動');
      }
    }
  }
  for (const rule of r.status_rate ?? []) change(data.statusEffects.get(rule.statuses[0]).name + 'の付与率補正', rule.rate);
  for (const rule of r.condition_damage ?? []) {
    if (rule.when === 'target_type') {
      const names = rule.types.map(id => data.monsterTypes.get(id).name).join('・');
      change(names + 'への与ダメージ', rule.rate);
      if (current.kind === 'passive') add('種族特効パッシブの合計上限', '＋' + percent(RACE_PASSIVE_CAP) + '（技・装備は別枠）');
    } else change('条件成立時の与ダメージ', rule.rate);
  }
  for (const rule of r.condition_target_crit ?? []) change('条件成立時の会心率', rule.rate, 'pt');
  for (const rule of r.condition_cut ?? []) change('被ダメージ', -rule.rate);
  for (const rule of r.mp_save ?? []) change('対象スキルの消費MP', -rule.rate);
  change('弓装備時の武器技消費MP', - (r.bow_skill_mp_save??0));
  if(current.id==='V2-necromancer-A06')add('魂保持時の基本付与率',percent(.90));
  if(current.id==='V2-pirate-A04')add('初巡の弱体基本成功率',percent(.90));
  if(current.id==='V2-summoner-U01'){add('土の障壁倍率',multiplier(2.1));add('水の回復倍率',multiplier(2.5));}
  change('通常攻撃ダメージ', r.selected_normal_damage);
  change('初巡の素早さ', r.first_spd);
  change('弱点属性のダメージ', r.weak_attribute_damage);
  if (!e.additional) change('弱点・大弱点へのダメージ', r.weak_damage);
  const nextDamageLabel = r.next_damage?.weaponOnly ? '次の武器攻撃ダメージ'
    : r.next_damage?.tag === 'gunshot' ? '次の銃技ダメージ' : '次の攻撃ダメージ';
  change(nextDamageLabel, r.next_damage?.rate ?? r.encourage?.rate);
  change('標的へのダメージ', r.party_target_damage?.rate);
  change('魔法ダメージ', r.mp_boost?.damage);
  change('追加消費MP', r.mp_boost?.mp_ratio, '%', true);
  change('与ダメージ', -r.outgoing_damage_penalty, '%', true);
  if (r.tag_hp_cost) add('HP消費', '最大HPの' + percent(r.tag_hp_cost.rate), 'loss');
  if (r.normal_weak_mp) add('MP回復量', '最大MPの' + percent(r.normal_weak_mp));
  if (r.normal_follow_up) add('追撃威力', multiplier(r.normal_follow_up.multiplier));
  if (r.counter) add('反撃威力', multiplier(r.counter.m));
  if (r.covered_attack_bonus) {
    add('護衛中の基礎威力', multiplier(e.m * (1 + ACTIVE_COVER_ATTACK_BONUS)));
    add('護衛直後の基礎威力', multiplier(e.m + r.covered_attack_bonus));
  }
  if (r.cover) add('かばう確率', percent(r.cover.rate));
  change('護衛時の被ダメージ', -r.cover_damage_cut);
  if (r.on_cover) {
    change('護衛1回ごとの防御力', r.on_cover.def);
    change('防御力（最大）', r.on_cover.def * r.on_cover.max);
  }
  if (r.endure) add('生存時のHP', '最大HPの' + percent(r.endure.hp_frac));
  if (r.combo) {
    change('連携1段階のダメージ', r.combo.step);
    change('連携ダメージ（最大）', r.combo.step * r.combo.max);
  }
  change('連携ダメージ（最大）', r.combo_finish);
  if (r.cure_limit) add('治療できる状態異常', r.cure_limit + '種類');
  if (e.frac) add('蘇生時のHP', '最大HPの' + percent(e.frac));
  if (r.regen) add('継続回復（1回分）', multiplier(r.regen.m));
  change('瀕死の味方への回復量', r.low_hp_healing?.rate);
  change('回復後の被ダメージ', -r.on_target_healing?.cut);
  if (r.cure_heal_frac) add('治療時の回復量', '最大HPの' + percent(r.cure_heal_frac));
  if (r.song_end) add('終曲の回復量', multiplier(r.song_end.heal));
  if (r.song_finale_heal) add('歌終了時の回復量', '最大HPの' + percent(r.song_finale_heal));
  if (r.song_extend) {
    add('歌の持続', '+' + r.song_extend + '巡', 'gain');
    add('歌の継続回復', '+' + r.song_extend + '回', 'gain');
  }
  change('歌の効果', r.song_power ?? r.instrument?.song ?? r.song_combo?.rate);
  change('継続回復量', r.regen_power);
  jobEffectRows(data, current, { add, change, multiplier, percent });
  const hasStatus = Boolean(status || r.garden?.status || r.stagecraft?.statusAll ||
    r.stagecraft?.lure || r.tactics_designate?.taunt || r.tactics_gun_normal_paralysis);
  const description = skillSummary(data, current, learnedSkillLevel(member, skill) || 1, battle);
  const plan=design(current);
  if(plan?.fav)add('得意武器',plan.fav.join('・')+(plan.fav.includes('全種')?'':' 100% ／ その他 90%'));
  if(plan?.type)add('属性の扱い',plan.type+(plan.fixed?'・'+plan.fixed.map(el=>data.elements.get(el)?.name??el).join('／'):''));
  if (plan) f2Details(data, current, {add, change});
  const conditions = [];
  const { extra, cures } = plan ? skillConditions(data, current, battle, {
    add: (label, value) => conditions.push({ label, value: displayEffectText(value) }), percent,
  }) : { extra: [], cures: [] };
  return { rows, conditions, extra:extra.map(displayEffectText), cures, status: hasStatus, description, reference: healingSkillReference(data, current, battle) };
}

function valuesSection(title, rows) {
  if (!rows.length) return null;
  return [el('h3', {}, title), el('dl', { class: 'skill-details-values' }, rows.map(row =>
    [el('dt', {}, row.label), el('dd', { class: row.tone }, row.value)]))];
}

export function openSkillDetails(data, member, skill, opener, battle = null) {
  const category = skillEffectCategory(data, skill);
  const heading = [data.jobsById.get(skill.job).name, ...(skill.isFinal || skill.kind === 'passive' ? [skillCategory(skill), category] : [category]), skillCostLabel(skill),
    learnedSkillLevel(member, skill) ? '習得済み' : '未習得・習得時の性能'];
  const { rows, conditions, extra, cures, status, description, reference } = skillDetails(data, member, skill, battle);
  const equipment = skillWeaponText(data, skill);
  const blocked = skillWeaponBlock(data, member, skill);
  const dialog = el('dialog', { class: 'skill-details', 'aria-labelledby': 'skill-details-title' },
    el('header', {}, skillIcon(data, skill, member),
      el('div', {}, el('h2', { id: 'skill-details-title' }, skill.name),
        el('p', { class: 'small muted' }, heading.join('・'))),
      el('button', { type: 'button', autofocus: true, onclick: () => dialog.close() }, '閉じる')),
    el('div', { class: 'skill-details-body' },
      el('p', {}, description),
      valuesSection('効果と消費', rows),
      status ? el('p', { class: 'small muted' }, '付与率や持続は敵の耐性や種類で変わります。') : null,
      reference ? el('p', { class: 'small muted' }, reference.replace('MND', '精神力').replace('MAG', '魔力')) : null,
      valuesSection('条件と持続', conditions),
      extra.length ? el('ul', { class: 'skill-notes' }, extra.map(note => el('li', {}, note))) : null,
      cures.length ? [el('h3', {}, '治療できる状態異常'), el('p', { class: 'small' }, cures.join('・'))] : null,
      equipment !== '条件なし' ? el('p', { class: 'small muted' }, '装備条件　' + equipment) : null,
      blocked ? el('p', { class: 'small error' }, '現在の装備では発動できません。') : null));
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    opener.focus({ preventScroll: true });
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

// 条件付きの加算は、常時の数値やLvで変動する値と分けて表示する。
function f2Details(data, skill, {add, change}) {
  const e = skill.effect, r = e.rules ?? {};
  if (e.select_targets) {
    const n = e.target_limit;
    add('対象の選択', e.allow_partial_targets ? `1〜${n}体を選択` : `${n}体以下なら全員、超える場合は1〜${n}体を選択`);
  }
  if (r.enchantedMpDiscount) add('紋の付与中の消費MP', '−' + r.enchantedMpDiscount, 'gain');
  if (r.repeatMpDiscount) add('連続使用時の消費MP', '−' + r.repeatMpDiscount, 'gain');
  if (r.stagecraft?.puppetRestore) add('人形の耐久回復', '最大耐久の' + percent(r.stagecraft.puppetRestore));
  if (r.garden_passive?.firstSeedGrowth) add('種まきの初回回復時', '成長＋' + r.garden_passive.firstSeedGrowth + '段階');
  if (r.firstOrderSave) change('戦闘中最初の指揮の軽減率', r.firstOrderSave, 'pt');
  if (r.garden?.markedStatusBonus) add('自分の呪印がある場合の基本付与率', percent(r.garden.status.rate + r.garden.markedStatusBonus));
  if (skill.id === 'V2-warrior_monk-A01') change('次の武器技の消費MP', -r.next_mp_save.rate);
  if (r.kaguraCure) add('神楽中の治療', '生存中の味方1人・1種類');
  if (r.preserveStatus) {
    const name = data.statusEffects.get(r.preserveStatus).name;
    add(name + 'の維持', '敵ごとに味方全員で1回。ボス無効');
    add('維持の条件', '本体でHPを削ったとき。持続は延長しない');
    add('次のダメージ', '追撃を含め通常どおり解除');
  }
  if (e.dual_wield_types) add('二刀流の条件', '片手用の武器');
  if (skill.id === 'V2-dragoon-A03') change('防御力上昇中の敵への雷部分', .30);
  if (skill.id === 'V2-dragoon-A05') add('竜への追加倍率', '1.12倍');
  if (r.f2SelfWard || r.f2Rescue) add('生存時のHP', 1);
  if (r.f2Extra) change(data.statusEffects.get(r.f2Extra).name + 'の追加耐性', .25, 'pt');
  if (r.f2Dark) change('残りMP75%以上の闇部分', .12);
  if (r.f2Stance) change('構え中の雷部分への加算', .15, 'pt');
  if (r.f2Soul) change('魂1個ごとの闇部分', .05);
  if (r.f2Forecast) add('最初の予兆の消費MP', '−' + r.f2Forecast);
  if (r.legendFirst?.doom) add('死の宣告の持続', data.statusEffects.get('doom').turns + '行動');
  if (r.cover?.target === 'selected') {
    add('護衛の持続', '対象の' + r.cover.turns + '行動');
    add('護衛の上限', '敵の1行動につき1回');
  }
  change('未行動の敵への会心率', r.unactedCritBonus, 'pt');
  if (r.familiarMultiplier) add('使い魔がいるときの威力', multiplier(e.m * r.familiarMultiplier));
  change('初巡の武器攻撃の威力', r.f2First);
  change('銃装備時の命中率', r.f2GunHit, 'pt');
  change('障壁の受取量', r.f2Shield);
  change('超過回復の障壁変換率', r.f2Overheal);
  change('蘇生時のHP割合への加算', r.f2Revive, 'pt');
  change('料理で受ける回復量', r.f2Meal);
  change('囮展開中の回避率', r.f2Decoy, 'pt');
  change('予約攻撃の威力', r.f2Star);
  change('相棒の攻撃の威力', r.f2Pet);
  change('人形の最大耐久', r.f2Puppet);
  change('号令の効果', r.f2Order);
  change('仲間の初巡の素早さ', r.f2PartySpeed);
  switch (skill.id) {
    case 'V2-knight-A05': change('かばったときの追加軽減', .05); break;
    case 'V2-monk-A05': change('回避後の次の武器技', .15); break;
    case 'V2-gladiator-A09': change('次の直接被ダメージ', -.20); break;
    case 'V2-black_mage-A03': add('未行動の敵への威力', multiplier(e.m * 1.25)); break;
    case 'V2-dancer-A04': add('攻撃の舞直後の回復量', multiplier(e.m * 1.35)); break;
    case 'V2-saint-A01': add('HP30%以下の味方への回復量', multiplier(e.m * 1.3)); break;
    case 'V2-saint-A03': add('蘇生・治療直後の威力', multiplier(e.m * 1.35)); break;
    case 'V2-saint-A05': add('瀕死の味方が2人以上の回復量', multiplier(e.m * 1.25)); break;
    case 'V2-knight-A07': change('護衛中の弱体成功率', .10, 'pt'); break;
    case 'V2-monk-A06':
      change('別の武器技直後・同じ敵の素早さ', -.10);
      change('別の武器技直後・別の敵への命中率', .10, 'pt'); break;
    case 'V2-monk-A08': change('治療対象への耐性（2行動）', .20, 'pt'); break;
    case 'V2-shrine_maiden-A12': change('死の宣告耐性（2行動）', 1, 'pt'); break;
    case 'V2-shrine_maiden-A09': change('蘇生後の異常耐性（2行動）', .25, 'pt'); break;
    case 'V2-saint-A06': change('蘇生後の直接被ダメージ（1回）', -.30); break;
    case 'V2-bounty_hunter-A03': change('追跡札の対象への束縛付与率', .20, 'pt'); break;
    case 'V2-assassin-A06': change('出血中の敵への防御無視率加算', .20, 'pt'); break;
    case 'V2-gladiator-A04': change('指名中の敵への防御無視率加算', .15, 'pt'); break;
    case 'V2-druid-A06': add('育成中の即時回復量', multiplier(.25)); break;
    case 'V2-druid-A05': change('継続回復中の束縛付与率', .20, 'pt'); break;
    case 'V2-dancer-A02': change('別系統の舞直後の攻撃強化', r.support_refresh.nextDamage + .15); break;
    case 'V2-sword_saint-A08': change('同じ武器技を連続使用後の被ダメージ', -r.legendFirst.cut - .15); break;
    case 'V2-overlord-A04': change('初巡の被ダメージ', -e.buff.cut - .15); break;
    case 'V2-archaeologist-A04': add('分析済みの敵に対する障壁', multiplier(r.industry.shield * 1.3 / .85)); break;
    case 'V2-necromancer-A08': change('魂1個ごとの被ダメージ（3個まで）', -.05, 'pt'); break;
    case 'V2-spellblade-A09': add('基本威力の配分', '武器1/2、炎・氷・雷は各1/6'); break;
  }
}
