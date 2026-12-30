import { monsterNameParts } from './monster-type-icons.js';
import { AFFIX_V4_GROUP_NAMES } from '../affix-design-v4.js';
import { openSkillDetails } from './skill-details.js?v=enemy-redesign-runtime-2';
import { playerSupport, roundDurationLabel } from '../player-support-rules.js?v=player-support-1';
import { battleItemCategory } from '../alchemy-v2.js?v=step9-save-1';
import { readCombatFormula } from '../combat-formula.js';
import { itemIcon } from './item-icons.js?v=unique-materials-1';
import { skillEquipmentBlock } from '../skill-equipment.js?v=shield-skills-1';
import { usesSkillRefresh } from '../skill-refresh.js';
import { skillCuresPetrify } from '../skill-cure-targets.js';
// 戦況を表示したまま、下段をコマンド・対象の案内・問題・結果に切り替える。
import { battleEnemyArt, prepareEntranceEnemyArt } from './enemy-sprite.js?v=enemy-redesign-runtime-1';
import { prepareEntranceCssArt } from './battle-entrance-visuals.js?v=battle-entrance-layout-1';
import { cancelBattleQuestion } from '../battle-question.js?v=battle-cancel-1';
import { newAnswerId, withLearningLock } from '../storage.js?v=step9-debug-cleanup-1';
import { battleCheckpoint } from '../battle-checkpoint.js';
import { QuestionPicker, REASON_LABEL } from '../picker.js?v=step9-debug-cleanup-1';
import { makePracticeQuestion, questionDirection, questionSpeech, DIRECTION } from '../quiz.js?v=quiz-choice-v2';
import { speak, canSpeak, stopSpeech } from '../speech.js?v=final-bgm-1';
import { battleMaxHp, canAct, nextTurn, actionOptions, setPending, prepareQuizAction, resolvePending, targetKind, expandedChoices, skillMp, skillAffinityTargets, collectBattleHits as collectHits, enemyIntent, enemyCanAct, forcedTauntTarget, ENEMY_TACTIC_NAMES } from '../battle.js?v=enemy-redesign-runtime-2';
import { skillMaxLevel, learnedSkillLevel, effectiveSkill } from '../growth.js?v=enemy-redesign-runtime-2';
import { maxHp, maxMp } from '../character.js?v=enemy-redesign-runtime-2';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { expeditionBattleScene } from './scenery.js?v=astraea-1';
import { monsterKnowledge } from '../monster-knowledge.js?v=enemy-redesign-runtime-1';
import { monsterBattleVisibility } from '../monster-catalog.js?v=job-arena-1';
import { battleEnemyDetail } from './battle-enemy-detail.js?v=enemy-redesign-runtime-2';
import { visibleEnemyMechanics, pendingEnemyMechanic, enemyAppearanceLabel, enemyFieldLayout } from './enemy-redesign-view.js?v=enemy-redesign-runtime-1';
import { affinityView } from './enemy-affinity-view.js?v=enemy-redesign-runtime-2';
import { startBattleMusic } from '../battle-music.js?v=final-bgm-1';
import { afterDungeonEntrance } from './dungeon-entrance.js?v=battle-entrance-art-1';
import { unlockBattleSound, playBattleHitSound, playBattleRecoverySound, playBattleEvadeSound } from '../battle-sound.js?v=victory-overlay-1';
import { portraitIcon } from './portrait.js?v=step9-debug-cleanup-1';
import { ultimateGauge } from './skill-presentation.js?v=enemy-redesign-runtime-2';
import { skillIcon } from './skill-icons.js?v=enemy-redesign-runtime-2';
import { skillSummary } from '../skill-effects.js?v=skill-copy-2';
import { ownedBlessing, passiveRules, activeDuel, prayerRule, prayerStage } from '../job-combat.js?v=enemy-redesign-runtime-2';
import { statusIconId, buffIconId, effectIcon, JOB_EFFECT_ICON } from './effect-icons.js?v=step9-debug-cleanup-1';
import { chargeForbidden } from '../enemy-actions-v2.js?v=enemy-redesign-runtime-1';

const TARGET_PROMPT = {
  enemy: null,
  ally: '対象の味方を選ぶ',
  ko_ally: '倒れた味方を選ぶ',
};
const AFFINITY_LABELS = { weak: '弱点', resist: '耐性' };
const SPLIT_AFFINITY_LABELS = { strongWeak: '大弱点！', weak: '弱点！', resist: '耐性あり', immune: '無効' };
function affinityLabelFor(battle, tag) {
  const rule = readCombatFormula(battle);
  return (rule && rule.affinityMode !== 'legacy' ? SPLIT_AFFINITY_LABELS : AFFINITY_LABELS)[tag];
}

/** 状態異常に加え、残っている障壁と次の行動に有効な準備を表示する。 */
export function battleConditionLabels(data, unit, battle = null) {
  const names = Object.keys(unit.statuses ?? {}).map((id) => data.statusEffects.get(id)?.name ?? id);
  for(const mark of Object.values(unit.curseMarks??{}))if(mark.remaining>0&&mark.uses>0)
    names.push(`${data.skills.get(mark.skillId)?.name??'呪印'} ${mark.uses}回・残り${mark.remaining}行動`);
  if (unit.hp != null && unit.hp <= 0) return names;
  if(battle && unit.redesignGuard?.through>=battle.round)names.push('防御中');
  if(battle)for(const e of Object.values(unit.masterDebuffs??{}))if(Number.isInteger(e.roundThrough))
    names.push(buffText(data,'down:'+e.stat,e.value)+'（'+roundDurationLabel(e.roundThrough,battle.round)+'）');
  if(battle)for(const [key,state] of Object.entries(unit.debuffs??{}))if(Number.isInteger(state[2])&&key.startsWith('support:eres:'))
    names.push(buffText(data,'down:'+key.slice('support:'.length),state[0])+'（'+roundDurationLabel(state[2],battle.round)+'）');
  if(battle)for(const e of Object.values(unit.industryResists??{}))if(Number.isInteger(e.roundThrough))
    names.push(buffText(data,'down:eres:'+e.element,e.rate)+'（'+roundDurationLabel(e.roundThrough,battle.round)+'）');
  if(unit.hp!=null)for(const [key,e] of Object.entries(unit.alchemyEffects??{}))names.push(buffText(data,'down:'+key,e.value)+'（'+(battle&&Number.isInteger(e.roundThrough)?roundDurationLabel(e.roundThrough,battle.round):'残り'+e.turns+'行動')+'）');
  const [barrier, turns] = unit.buffs?.barrier ?? [];
  if (Number.isFinite(barrier) && barrier > 0 && turns > 0) names.push(`障壁 ${barrier} HP`);
  for(const [key,e] of Object.entries(unit.masterEffects??{}))if(key.startsWith('enemy:')&&e.label&&e.remaining>0)
    names.push(`${e.label}・残り${e.remaining}行動`);
  if (unit.buffs?.coreOutput?.[0]>0) names.push(`炉心出力 ${unit.buffs.coreOutput[0]}/2`);
  if (unit.normalSkillReady) names.push('次の攻撃技能を強化');
  if (unit.anger > 0) names.push(`怒気 ${unit.anger}/3`);
  const blessing=unit.masterEffects?.blessing;
  if (blessing?.shield>0) names.push(`加護 ${blessing.shield}・残り${blessing.remaining}行動`);
  const shield=Object.values(unit.masterEffects??{}).reduce((sum,effect)=>sum+(!effect.blessing?(effect.shield??0):0),0);
  if (shield>0) names.push(`防護 ${shield}`);
  return names;
}

const BUFF_NAMES = {
  str: 'STR', dex: 'DEX', mag: 'MAG', mnd:'MND',hit:'命中率', def: 'DEF', res: 'RES', spd: 'SPD', luk: 'LUK',
  atk: '攻撃力', dmg: '与ダメージ', cut: '被ダメージ軽減', pcut: '物理ダメージ軽減',
  mcut: '魔法ダメージ軽減', eva: '回避率', crt: '会心率', crit: '会心率',
  regen: 'HP継続回復', mp_regen: 'MP継続回復', immune: '状態異常無効',
  barrier: '障壁', heal: '回復効果', healp: '回復効果', receive_heal: '受けるHP回復量',
};

export const JOB_EFFECT_SECTIONS = Object.freeze({
  party: '全体の強化・弱化',
  ongoing: 'ジョブの固有継続効果',
  special: 'その他の特殊効果',
});

// 付与元の職名ではなく、実際に保持している効果の性質で分類する。
function jobEffectSection(skill, effect) {
  if (effect.statusResist?.uses > 0||effect.supportPrevention?.charges>0) return JOB_EFFECT_SECTIONS.special;
  const continuous = Object.values(effect.values ?? {}).some(value => value !== 0)
    || effect.shield > 0 || effect.regen || effect.statusResist || effect.lifesteal || effect.weaponDamage || effect.mpSave?.length
    || effect.qigongDamage || effect.magicDamage || effect.cloneEvasion;
  if (!continuous && (effect.nextDamage || effect.nextMpSave || effect.nextHpCost || effect.nextAccuracy || effect.targetCrit || effect.nextMagicEcho
    || effect.nextTargetDamage || effect.nextMarkedIgnore || effect.nextJumpDamage)) return JOB_EFFECT_SECTIONS.special;
  if (effect.shield > 0 || effect.blessing) return JOB_EFFECT_SECTIONS.ongoing;
  if (effect.party || effect.song || skill?.kind === 'party_buff'
    || skill?.kind === 'ally_buff' && skill.effect?.tgt === 'all') return JOB_EFFECT_SECTIONS.party;
  return JOB_EFFECT_SECTIONS.ongoing;
}
function adventureEffectText(data,x) {
  const attack=x.key.startsWith('odmg:');
  const name=attack ? {physical:'物理ダメージ',magic:'魔法ダメージ',weak:'弱点ダメージ'}[x.target]
    : (x.key.startsWith('eres:')?data.elements.get(x.target)?.name:AFFIX_V4_GROUP_NAMES[x.target])+'耐性';
  return name+' +'+Math.round(x.value*100)+(attack?'%':'pt')+'（踏破まで）';
}
function buffText(data, key, value) {
  const down = key.startsWith('down:');
  const name = down ? key.slice(5) : key;
  const label = name.startsWith('eres:') ? `${data.elements.get(name.slice(5))?.name ?? name.slice(5)}耐性`
    : name.startsWith('sres:') ? `${name.slice(5)}の状態異常耐性`
    : name.startsWith('odmg:') ? ({physical:'物理与ダメージ',magic:'魔法与ダメージ',weak:'弱点与ダメージ'}[name.slice(5)] ?? name)
    : BUFF_NAMES[name] ?? name;
  if (name === 'barrier') return `${label} ${Math.round(value)} HP`;
  const number = Math.round((down ? -value : value) * 1000) / 10;
  return `${label} ${number > 0 ? '+' : ''}${number}%`;
}

export function allyEffectEntries(data, game, battle, index) {
  const member = game.party[index], ally = battle.allies[index];
  const entry = (label, icon = JOB_EFFECT_ICON) => ({ label, icon });
  const duration = value => Number.isFinite(value) ? `（残り${value}）` : '';
  const effectDuration = effect => {
    if (effect.nextDamage?.weaponOnly) return '（残り1回）';
    return Number.isInteger(effect.roundThrough) ? '（'+roundDurationLabel(effect.roundThrough,battle.round)+'）'
      : `（残り${effect.remaining}行動）`;
  };
  const timedBuffs = (buffs, commonIcon = false) => Object.entries(buffs ?? {}).flatMap(([key, state]) => {
    if (!Array.isArray(state) || !(state[1] > 0) || !state[0]) return [];
    return [entry(buffText(data, key, state[0]) + duration(state[1]), commonIcon ? JOB_EFFECT_ICON : buffIconId(key, state[0]))];
  });
  const statuses = Object.entries(ally.statuses ?? {}).map(([id, state]) =>
    entry(`${data.statusEffects.get(id)?.name ?? id}${state.n > 1 ? ' ×' + state.n : ''}${duration(state.turns)}`, statusIconId(id)));
  if (member.hp <= 0) statuses.unshift(entry('戦闘不能', null));

  const party = timedBuffs(battle.partyBuffs, true), ongoing = [], special = [];
  const guard=ally.redesignGuard;
  if(member.hp>0 && guard?.through>=battle.round)
    special.push(entry(`防御：被害-${Math.round(guard.cut*100)}%${guard.statusCut?'・異常／弱体付与率-'+Math.round(guard.statusCut*100)+'%':''}（${roundDurationLabel(guard.through,battle.round)}）`,buffIconId('cut',guard.cut)));
  if (member.hp > 0) for (const x of battle.incense ?? []) party.push(entry(
    x.untilClear ? adventureEffectText(data,x) : `${data.items.get(x.itemId)?.name ?? x.itemId}：${buffText(data, x.key, x.value)}（残り${x.battles}戦）`));
  if(member.hp>0 && battle.field?.remaining>0 && game.party[battle.field.source]?.hp>0)
    party.push(entry(`${data.elements.get(battle.field.element)?.name??battle.field.element}の場：直接ダメージ +${Math.round(battle.field.rate*100)}%（${game.party[battle.field.source].name}・残り${battle.field.remaining}行動）`));
  const groups = { [JOB_EFFECT_SECTIONS.party]: party, [JOB_EFFECT_SECTIONS.ongoing]: ongoing, [JOB_EFFECT_SECTIONS.special]: special };
  const passives = passiveRules(data, member);
  for (const [key, effect] of Object.entries(ally.masterEffects ?? {})) {
    if (effect.remaining <= 0) continue;
    const id = effect.skillId ?? key.replace(/:(mp|damage)$/, '');
    const skill = data.skills.get(id);
    const name = skill?.name ?? (effect.blessing ? '加護' : key);
    const values = Object.entries(effect.values ?? {}).filter(([, value]) => value !== 0).map(([stat, value]) => buffText(data, stat, value));
    if (effect.consumeDirect) values.push('次の直接攻撃1行動まで・自身の次の行動開始で失効');
    if (effect.shield > 0) values.push(`防護 ${effect.shield} HP`);
    if (effect.blessing) values.push('加護');
    if (effect.regen) values.push(`HP継続回復 ${Math.round(effect.regen.amount ?? 0)}`);
    if (effect.statusResist) values.push(`状態異常耐性：${(effect.statusResist.statuses ?? []).map(id => data.statusEffects.get(id)?.name ?? id).join('・') || '対象状態異常'} ${Math.round(effect.statusResist.rate * 100)}%`);
    if (effect.statusResist?.uses > 0) values.push(`残り${effect.statusResist.uses}判定`);
    if (effect.supportPrevention?.charges>0) values.push(`状態異常予防：残り${effect.supportPrevention.charges}回`);
    if (effect.preventCharges) values.push(`次の新規状態異常を${effect.preventCharges}回防ぐ`);
    if (effect.nextDamage) values.push(`次の${effect.nextDamage.weaponOnly ? "通常攻撃・武器技" : "攻撃"}ダメージ +${Math.round(effect.nextDamage.rate * 100)}%`);
    if (effect.nextMpSave) values.push(`次のスキル消費MP -${Math.round(effect.nextMpSave.rate * 100)}%・残り${effect.nextMpSave.uses ?? 1}回`);
    for (const save of effect.mpSave ?? []) values.push(`スキル消費MP -${Math.round(save.rate * 100)}%`);
    if (effect.nextHpCost) values.push(`次のスキルのHP消費 -${Math.round((1 - effect.nextHpCost.rate) * 100)}%・残り1回`);
    if (effect.lifesteal) values.push(`HP吸収 ${Math.round(effect.lifesteal * 100)}%`);
    if (effect.weaponDamage) values.push(`武器ダメージ +${Math.round(effect.weaponDamage * 100)}%`);
    if (effect.nextAccuracy) values.push(`次の通常武器技の命中 +${Math.round(effect.nextAccuracy.rate*100)}ポイント`);
    if (effect.nextTargetDamage && battle.enemies[effect.nextTargetDamage.target]?.hp>0) values.push(`対象 ${battle.enemies[effect.nextTargetDamage.target].name}・暗闇／恐怖／束縛なら次の通常武器技を強化`);
    if (effect.nextMarkedIgnore && ally.mark?.remaining>0 && battle.enemies[ally.mark.target]?.hp>0) values.push(`標的 ${battle.enemies[ally.mark.target].name}・次の通常武器技が防御を貫く`);
    if (effect.nextJumpDamage) values.push('次の跳躍の着地攻撃を強化');
    if (effect.markedPartyDamage && battle.enemies[effect.markedPartyDamage.target]?.hp>0) values.push(`対象 ${battle.enemies[effect.markedPartyDamage.target].name}への通常攻撃・技能を強化`);
    if (effect.targetCrit && battle.enemies[effect.targetCrit.target]?.hp>0) values.push(`対象 ${battle.enemies[effect.targetCrit.target].name}・HP${Math.round(effect.targetCrit.threshold*100)}%以下で次の通常武器技の会心 +${Math.round(effect.targetCrit.rate*100)}ポイント`);
    if (effect.nextMagicEcho) values.push('次の通常攻撃魔法で主対象に追撃1回');
    if (effect.qigongDamage) values.push(`気功ダメージ +${Math.round(effect.qigongDamage*100)}%`);
    if (effect.cloneEvasion) values.push(`分身の回避補助 +${Math.round(effect.cloneEvasion*100)}ポイント`);
    if (effect.magicDamage) values.push(`${effect.magicDamage.elements.map(id=>data.elements.get(id)?.name??id).join('・')}の通常攻撃魔法 +${Math.round(effect.magicDamage.rate*100)}%`);
    if (effect.momentum) values.push(`次の武器技ダメージ +${Math.round(effect.momentum.rate*100)}%`);
    if (effect.gunAccuracy) values.push(`次の銃技命中 +${Math.round(effect.gunAccuracy*100)}ポイント`);
    if (effect.gunCrit) values.push(`次の銃技会心 +${Math.round(effect.gunCrit*100)}ポイント`);
    if (effect.enchantGuard) values.push(`${data.elements.get(effect.enchantGuard.element)?.name??effect.enchantGuard.element}攻撃軽減 ${Math.round(effect.enchantGuard.rate*100)}%`);
    if (effect.switchMp) values.push(`次の付与対応技MP -${Math.round(effect.switchMp.rate*100)}%`);
    if (effect.enchantWeaponDamage) values.push(`付与対応技ダメージ +${Math.round(effect.enchantWeaponDamage*100)}%`);
    if (effect.fieldGuard) values.push(`${data.elements.get(effect.fieldGuard.element)?.name??effect.fieldGuard.element}の被害 -${Math.round(effect.fieldGuard.rate*100)}%`);
    if(effect.industryWeak)values.push(`判明した弱点への攻撃 +${Math.round(effect.industryWeak*100)}%`);
    if(effect.industrySpecies)values.push(`分析対象への攻撃 +${Math.round(effect.industrySpecies.rate*100)}%`);
    if(effect.industryAccuracy)values.push(`分析対象への命中 +${Math.round(effect.industryAccuracy.rate*100)}pt`);
    if(effect.sovereignWeaponDamage)values.push(`武器ダメージ +${Math.round(effect.sovereignWeaponDamage*100)}%`);
    if(effect.sovereignMagicMp)values.push(`魔法MP消費 -${Math.round(effect.sovereignMagicMp*100)}%`);
    if(effect.sovereignHealReceived)values.push(`受ける回復量 +${Math.round(effect.sovereignHealReceived*100)}%`);
    if(effect.sovereignPhysicalCut)values.push(`物理被害 -${Math.round(effect.sovereignPhysicalCut*100)}%`);
    if(effect.sovereignNextPen)values.push(`次の武器攻撃のDEF貫通 +${Math.round(effect.sovereignNextPen*100)}pt`);
    if (effect.conditionalMagic) values.push(`次の${effect.conditionalMagic.elements.map(id=>data.elements.get(id)?.name??id).join('・')}魔法 +${Math.round(effect.conditionalMagic.rate*100)}%`);
    const coverRule = passives.find(rule => rule.skill.id === id)?.on_cover;
    if (coverRule && ally.coverStages > 0) values.push(`守勢 ${Math.min(coverRule.max, ally.coverStages)}/${coverRule.max}段階`);
    groups[jobEffectSection(skill, effect)].push(entry(`${name}${effectDuration(effect)}${values.length ? '：' + values.join('・') : ''}`));
  }

  const anger = passives.find(rule => rule.anger)?.anger;
  if (member.hp > 0 && (anger || ally.anger > 0)) ongoing.push(entry(`怒気 ${Math.min(anger?.max ?? 3, Math.max(0, ally.anger ?? 0))}/${anger?.max ?? 3}`));
  const combo = passives.find(rule => rule.combo)?.combo;
  if (member.hp > 0 && combo) ongoing.push(entry(`連携 ${Math.min(combo.max, Math.max(0, ally.comboStage ?? 0))}/${combo.max}段階`));
  if (member.hp > 0 && ally.stance) {
    const values = {...ally.stance.values};
    if (ally.stance.mode === 'guard') values.res = (values.res ?? 0) + passives.reduce((sum,p)=>sum+(p.guard_stance_res??0),0);
    ongoing.push(entry(`${data.skills.get(ally.stance.skillId)?.name ?? '構え'}：${Object.entries(values).filter(([,value])=>value!==0).map(([key,value])=>buffText(data,key,value)).join('・')}`));
  }
  const duel = activeDuel(game, battle, index);
  if (duel) ongoing.push(entry(`決闘の指名${duration(duel.remaining)}：相手 ${battle.enemies[duel.target].name}・武器ダメージ +${Math.round(duel.damage*100)}%・被ダメージ +${Math.round(duel.received*100)}%${passives.some(p=>p.duel_focus_bonus)?'・集中'+(duel.focus?'継続':'解除'):''}`));
  if (member.hp > 0 && ally.distance?.remaining > 0 && battle.enemies[ally.distance.target]?.hp > 0) {
    ongoing.push(entry(`間合いの支配${duration(ally.distance.remaining)}：${battle.enemies[ally.distance.target].name}からの攻撃に回避率 +${Math.round(ally.distance.evasion*100)}%`));
  }
  const prayer = prayerRule(data, member);
  if (member.hp > 0 && prayer) ongoing.push(entry(`祈念 ${prayerStage(data,game,battle,index)}/${prayer.max}`));
  const clones=(ally.clones??[]).filter(clone=>clone.remaining>0);
  if (member.hp>0 && ally.mark?.remaining>0 && battle.enemies[ally.mark.target]?.hp>0) {
    const pursuit=passives.find(rule=>rule.pursuit)?.pursuit;
    ongoing.push(entry(`追跡札${duration(ally.mark.remaining)}：標的 ${battle.enemies[ally.mark.target].name}${pursuit?`・追跡 ${Math.min(pursuit.max,ally.pursuit??0)}/${pursuit.max}段階`:''}`));
  }
  const jump=ally.jump??ally.landingReady;
  if (member.hp>0 && jump) special.push(entry(`${ally.jump?'跳躍中：次の行動開始まで空中':'着地攻撃の予約'}・対象 ${battle.enemies[jump.target]?.name??'生存敵へ変更'}${jump.boost>0?'・踏み切り強化を予約済み':''}`));
  if (member.hp>0 && clones.length) ongoing.push(entry(`分身 ${clones.length}/3体：${clones.map(clone=>'残り'+clone.remaining+'行動').join('・')}`));
  if (member.hp>0 && ally.breathReady) special.push(entry('整息：次の通常の気功を強化・別の行動やスキップで解除'));
  if (member.hp>0 && ally.substitute) special.push(entry('影替わり：単体攻撃1行動を身代わりで防ぐ・次の行動開始まで'));
  const traps = new Map();
  for (const trap of battle.masterTraps ?? []) {
    if (trap.actor !== index || member.hp <= 0 || !(battle.enemies?.[trap.target]?.hp > 0)) continue;
    const id = trap.skill.id;
    if (!traps.has(id)) traps.set(id, []);
    traps.get(id).push(battle.enemies[trap.target].name);
  }
  for (const [id, targets] of traps) {
    const skill = data.skills.get(id);
    const limit = skill && effectiveSkill(data, member, skill).effect.rules?.trap?.limit_total;
    ongoing.push(entry(`${skill?.name ?? '罠'}：設置${targets.length}${limit ? '/' + limit : ''}個・対象 ${targets.join('・')}`));
  }

  if (ally.imbue) special.push(entry(`武器属性：${data.elements.get(ally.imbue)?.name ?? ally.imbue}`));
  if (member.hp>0 && (member.job==='gunner' || (ally.loaded??0)>0)) ongoing.push(entry(`装填 ${ally.loaded??0}/3`));
  if (member.hp>0 && ally.weaponEnchant?.remaining>0) ongoing.push(entry(`武器付与：${data.elements.get(ally.weaponEnchant.element)?.name??ally.weaponEnchant.element}${duration(ally.weaponEnchant.remaining)}`));
  if(member.hp>0 && ally.familiar?.uses>0)ongoing.push(entry(`使い魔：${ally.familiar.mode==='pursuit'?'追撃型':'悪戯型'}・残り${ally.familiar.uses}回${duration(ally.familiar.remaining)}`));
  if(member.hp>0 && (member.job==='necromancer'||(ally.soul??0)>0))ongoing.push(entry(`魂 ${ally.soul??0}/3`));
  if(member.hp>0 && ally.soulGhost?.turns>0) ongoing.push(entry(`亡霊：攻撃に追撃・残り${ally.soulGhost.turns}行動`));
  if(member.hp>0 && ally.soulMark?.turns>0 && battle.enemies[ally.soulMark.target]?.hp>0)
    ongoing.push(entry(`追跡札：${battle.enemies[ally.soulMark.target].name}・対象の残り${ally.soulMark.turns}行動`));
  if(member.hp>0 && ally.soulAim) ongoing.push(entry('射線固定：次の射撃を強化'));
  if(member.hp>0 && ally.ghost?.remaining>0)ongoing.push(entry(`亡霊：指示残り${ally.ghost.charges}回${duration(ally.ghost.remaining)}`));
  if(member.hp>0 && (member.job==='onmyoji'||(ally.seals??0)>0))ongoing.push(entry(`調和符 ${ally.seals??0}/2${ally.lastPolarity?'・直前'+(ally.lastPolarity==='light'?'光':'闇'):''}`));
  if(member.hp>0 && ally.mysticNext)ongoing.push(entry(`符の転回：次の光・闇魔法 +${Math.round(ally.mysticNext.bonus*100)}%${duration(ally.mysticNext.remaining)}`));
  if(member.hp>0 && ally.mysticDark)ongoing.push(entry(`魂の余韻：次の闇魔法 +${Math.round(ally.mysticDark.bonus*100)}%${duration(ally.mysticDark.remaining)}`));
  if(member.hp>0 && ally.mysticGuard)ongoing.push(entry(`両儀の守り：光・闇の被害 -${Math.round(ally.mysticGuard.cut*100)}%${duration(ally.mysticGuard.remaining)}`));
  if(member.hp>0&&ally.machine?.industry&&ally.machine.hp>0)
    ongoing.push(entry(`機械：耐久${ally.machine.hp}/${ally.machine.maxHp}${duration(ally.machine.remaining)}${ally.machine.guard?'・護衛中':''}`));
  if(member.hp>0&&ally.industryPrep)ongoing.push(entry('反応準備：次の複合魔法を強化'));
  if(member.hp>0&&ally.industryReplace)ongoing.push(entry(`反応組み替え：${data.elements.get(ally.industryReplace)?.name??''}`));
  if(member.hp>0 && ally.companion?.hp>0)ongoing.push(entry(`相棒：耐久${ally.companion.hp}/${ally.companion.maxHp}${duration(ally.companion.remaining)}`));
  if(member.hp>0 && ally.puppet?.hp>0)ongoing.push(entry(`人形：${ally.puppet.stance==='guard'?'防御型':'攻撃型'}・耐久${ally.puppet.hp}/${ally.puppet.maxHp}${duration(ally.puppet.remaining)}`));
  if(member.hp>0 && ally.decoy?.hp>0)ongoing.push(entry(`囮：${game.party[ally.decoy.target]?.name??'味方'}を保護・耐久${ally.decoy.hp}/${ally.decoy.maxHp}・残り${ally.decoy.uses}回`));
  if(member.hp>0 && ally.strategistOrder)ongoing.push(entry(`号令：${ally.strategistOrder.type==='guard'?'次の被害を軽減':ally.strategistOrder.type==='flank'?'指定敵への通常攻撃を強化':'次の直接攻撃を強化'}${duration(ally.strategistOrder.remaining)}`));
  if(member.hp>0 && ally.strategistUltimate)ongoing.push(entry(`天下布陣：攻撃${ally.strategistUltimate.damage!=null?'待機中':'使用済み'}・防護${ally.strategistUltimate.guard!=null?'待機中':'使用済み'}${duration(ally.strategistUltimate.remaining)}`));
  if(member.hp>0 && ally.comebackTickets>0)ongoing.push(entry(`再起札 ${ally.comebackTickets}/2`));
  if(member.hp>0 && ally.insurance)ongoing.push(entry(`保険札：失敗倍率 +${ally.insurance.rate.toFixed(2)}${duration(ally.insurance.remaining)}`));
  if(member.hp>0 && ally.winCrit)ongoing.push(entry(`勝ちの勢い：次の堅実な攻撃 会心 +${Math.round(ally.winCrit.rate*100)}ポイント${duration(ally.winCrit.remaining)}`));
  if(member.hp>0 && (member.job==='merchant'||ally.supply>0))ongoing.push(entry(`補給札 ${ally.supply??0}/3`));
  if(member.hp>0 && ally.dish)ongoing.push(entry(`料理：${{meat:'肉',vegetable:'野菜',soup:'スープ'}[ally.dish.taste]}・${ally.dish.preparing?'仕込み中':'完成'}・残り${ally.dish.portions}取り分${duration(ally.dish.remaining)}`));
  if(member.hp>0 && ally.relic)ongoing.push(entry(`遺物：${ally.relic.mode==='attack'?'攻撃型':'防護型'}・エネルギー${ally.relic.energy}/2${duration(ally.relic.remaining)}`));
  if(member.hp>0 && ally.contract)ongoing.push(entry(`契約：${{fire:'炎',earth:'土',water:'水'}[ally.contract.element]}・残り${ally.contract.charges}回${duration(ally.contract.remaining)}`));
  if(member.hp>0 && ally.seeds?.length)ongoing.push(entry(`種：${ally.seeds.map(s=>`成長${s.growth}/3・残り${s.remaining}行動`).join('／')}`));
  if(member.hp>0 && ally.beast)ongoing.push(entry(`獣化${duration(ally.beast.remaining)}`));
  if(member.hp>0 && ally.forecasts?.length)ongoing.push(entry(`予兆：${ally.forecasts.map(f=>`${f.name} 残り${f.remaining}行動`).join('／')}`));
  // The refreshed legendary jobs no longer read the historical miracle/haki
  // resources or the old elemental memory object. Show the actual V2 state,
  // including when the relevant skill has been inherited by another job.
  const refreshedSovereign=usesSkillRefresh(data,member)&&member.skillRefreshVersion>=15;
  if(member.hp>0 && refreshedSovereign) {
    const equipped=[...(member.loadout?.actions??[]),...(member.loadout?.passives??[]),...(Array.isArray(member.loadout?.ultimate)?member.loadout.ultimate:[])];
    const hasHistory=member.job==='sage'||equipped.some(id=>{
      const r=data.skills.get(id)?.effect?.rules;
      return r?.sovereign?.combine||r?.sovereign?.alternating||r?.sovereign_passive?.historyResist||r?.sovereign_passive?.alternating||r?.sovereign_passive?.paidMpRefund;
    });
    if(hasHistory)ongoing.push(entry(`直前の自発攻撃魔法：${ally.sovereignLastMagic?.map(id=>data.elements.get(id)?.name??id).join('・')||'なし'}`));
    if(ally.sovereignNextElement)special.push(entry(`術式転換：次の攻撃魔法を${data.elements.get(ally.sovereignNextElement)?.name??ally.sovereignNextElement}属性に変更`));
    if(member.job==='overlord'||equipped.includes('V2-overlord-A09'))
      ongoing.push(entry(`味方の攻撃回数 ${ally.sovereignFormation??0}/5`));
  } else {
    if(member.hp>0 && member.job==='sage')ongoing.push(entry(`術式記憶：${ally.sageMemory?`${data.elements.get(ally.sageMemory.element)?.name??ally.sageMemory.element}・Lv${ally.sageMemory.level}`:'なし'}`));
    if(member.hp>0 && member.job==='saint')ongoing.push(entry(`奇跡 ${ally.saintMiracles??0}/3`));
    if(member.hp>0 && member.job==='overlord')ongoing.push(entry(`覇気 ${ally.overlordHaki??0}/3`));
  }
  if(member.hp>0 && ally.sageWard)ongoing.push(entry(`術式の防護：${data.elements.get(ally.sageWard.element)?.name??ally.sageWard.element}${duration(ally.sageWard.remaining)}`));
  if(member.hp>0 && ally.saintWard)ongoing.push(entry(`命の護符${duration(ally.saintWard.remaining)}`));
  if(member.hp>0 && ally.overlordMarch)ongoing.push(entry(`進軍の支援：残り${ally.overlordMarch.uses}回${duration(ally.overlordMarch.remaining)}`));
  if(member.hp>0 && ally.civicTransfer)ongoing.push(entry(`弱点の転写：${battle.enemies[ally.civicTransfer.enemy]?.name??'対象'}へ+${Math.round(ally.civicTransfer.rate*100)}%${duration(ally.civicTransfer.remaining)}`));
  if(member.hp>0){const inspected=(battle.enemies??[]).flatMap(enemy=>enemy.civicMarks?.[index]&&enemy.hp>0?[`${enemy.name}：${data.elements.get(enemy.civicMarks[index].element)?.name??enemy.civicMarks[index].element}`]:[]);if(inspected.length)ongoing.push(entry(`鑑定印 ${inspected.join('・')}`));}
  if(member.hp>0 && (member.job==='dancer'||(ally.rhythm??0)>0))ongoing.push(entry(`律動 ${ally.rhythm??0}/2`));
  if (ally.normalSkillReady) special.push(entry('次の攻撃技能を強化'));
  const barrier = ally.buffs?.barrier;
  if (barrier?.[0] > 0 && barrier[1] > 0) special.push(entry(buffText(data, 'barrier', barrier[0]) + duration(barrier[1])));
  if (ally.masterCounter?.remaining > 0 && (ally.masterCounter.target == null || battle.enemies[ally.masterCounter.target]?.hp > 0)) {
    const counter = ally.masterCounter;
    special.push(entry((data.skills.get(counter.skillId)?.name ?? '反撃の構え') + duration(counter.remaining)
      + (counter.target != null ? `：対象 ${battle.enemies[counter.target].name}` : '')));
  }
  if (member.hp > 0 && ally.readGuard) special.push(entry(`見切りの間：${data.elements.get(ally.readGuard.element)?.name ?? ally.readGuard.element}の物理攻撃1回を${Math.round(ally.readGuard.rate*100)}%軽減・次の行動開始まで`));
  // 回数を持たない護衛（身代わりの誓いなど）は、次に引き受けるまで続く。
  const activeCover = cover => cover && (cover.remaining == null || cover.remaining > 0);
  const coverDuration = cover => cover.remaining == null ? '（次の1回）' : duration(cover.remaining);
  for (const cover of [ally.masterCover, ally.masterUltimateCover]) if (activeCover(cover)) {
    const target = cover.target === 'selected' ? game.party[cover.targetIndex]?.name ?? '味方' : '味方全員';
    special.push(entry(`${target}をかばう${coverDuration(cover)}`));
  }
  battle.allies.forEach((other, source) => {
    if (source === index) return;
    for (const cover of [other.masterCover, other.masterUltimateCover]) if (activeCover(cover)
      && game.party[source].hp > 0 && (cover.target === 'all' || cover.targetIndex === index)) {
      special.push(entry(`${game.party[source].name}がかばう${coverDuration(cover)}`));
    }
  });
  return [
    ['状態異常', statuses], ['自身の強化・弱化', [...timedBuffs(Object.fromEntries(Object.entries(ally.buffs ?? {}).filter(([key]) => key !== 'barrier'))),...Object.entries(ally.alchemyEffects??{}).map(([key,e])=>entry(buffText(data,key,e.value)+'（'+(Number.isInteger(e.roundThrough)?roundDurationLabel(e.roundThrough,battle.round):'残り'+e.turns+'行動')+'）',buffIconId(key,e.value)))]],
    [JOB_EFFECT_SECTIONS.party, party], [JOB_EFFECT_SECTIONS.ongoing, ongoing], [JOB_EFFECT_SECTIONS.special, special],
  ];
}

// 文字列を使う既存の呼び出しにも同じ詳細を提供する。
export function allyEffectSections(data, game, battle, index) {
  return allyEffectEntries(data, game, battle, index)
    .map(([title, entries]) => [title, entries.map(entry => entry.label)]);
}

// 表示位置だけを変える。配列・DOMの順番は攻撃対象と演出のために維持する。
export function enemyDisplayOrders(enemies) {
  const order = enemies.map((_, i) => i);
  if (order.length > 5) return order;
  const authored=enemies.map(enemy=>enemy.formationDisplayOrder);
  if (new Set(authored).size===order.length && authored.every(i=>Number.isInteger(i)&&i>=0&&i<order.length)) return authored;
  const boss = enemies.findIndex(enemy => enemy.bountyUniqueMaterial || (enemy.boss && !enemy.bounty));
  if (boss < 0) return order;
  order.splice(boss, 1);
  order.splice(Math.floor((enemies.length - 1) / 2), 0, boss);
  return enemies.map((_, i) => order.indexOf(i));
}

// 希少種の区別は発光と図鑑に任せ、戦闘画面の頭上には逃走時だけ文字を出す。
export function battleEnemyMark(enemy) {
  if (enemy.rare) return enemy.fled ? '逃走' : '';
  return enemy.eliteId ? '◆' : '';
}

export function upcomingBattleActors(data, game, battle) {
  if (battle.result) return [];
  const blocked = (unit) => Object.keys(unit.statuses ?? {}).some((id) =>
    ['skip_until_hit', 'skip_once', 'petrify'].includes(data.statusEffects.get(id)?.kind));
  // 次の巡の順番には乱数が入るため、現在の行動列とこの巡の終わりに動く敵だけを表示する。
  const stunned = new Set();
  const upcoming = battle.queue.filter(({ side, i }) => {
    if (side === 'ally') return canAct(game, battle, i) && !blocked(battle.allies[i]);
    const enemy = battle.enemies[i];
    if (!enemyCanAct(enemy) || enemy.redesignCharge) return false;
    const kinds = Object.keys(enemy.statuses ?? {}).map(id => data.statusEffects.get(id)?.kind);
    if (kinds.includes('skip_until_hit') || kinds.includes('petrify')) return false;
    if (kinds.includes('skip_once') && !stunned.has(i)) {
      stunned.add(i); // 1行動だけ消費し、同じ敵の追加枠は残す。
      return false;
    }
    return true;
  });
  for (const [i, enemy] of battle.enemies.entries()) {
    const charge = enemy.redesignCharge;
    if (charge && charge.round <= battle.round && enemyCanAct(enemy) && !blocked(enemy) && !chargeForbidden(enemy, charge.skill)) {
      upcoming.push({ side: 'enemy', i });
    }
  }
  return upcoming.slice(0, 3);
}

// 保存中の戦闘ログに残っている旧形式の予告も短い描写で表示する。
function battleLogText(line) {
  return line
    .replace(/(は(?:力をためている|魔力を集めている|地中に潜った))（対象：[^）]*）$/, '$1')
    .replace(/^(.+?)は地中からの噛み砕きをため始めた（次の巡の終わり）$/, '$1は地中に潜った')
    .replace(/^(.+?)は.+をため始めた（次の巡の終わり）$/, '$1は力をためている')
    .replace(/^(.+?)が力をためている！ 次の巡に.+$/, '$1は力をためている')
    .replace('（次の巡から全体攻撃が強化）', '');
}

export function createBattleView({ view, data, lex, scheduler, store, session, onDefeat, onEnd: finishBattle, settings = {}, floorLabel = null, freshBattle = false }) {
  const run = session.run;
  const b = run.battle;
  const g = session.game;
  const picker = new QuestionPicker({
    lex, store, scheduler, stoneId: run.quiz?.stoneId ?? run.stoneId ?? lex.stones[0].id,
    nowMs: Date.now(), state: run.quiz ?? null,
  });
  const entranceArtFallbacks = new Set();
  const enemies = el('div', { class: `battle-enemies${b.enemies.length <= 5 ? ' single-row' : ''}`, 'data-count': b.enemies.length, 'aria-label': '敵', role: 'group' });
  const party = el('div', { id: 'battle-party', class: 'battle-party', 'data-count': g.party.length, 'aria-label': `味方${g.party.length}人`, role: 'group' });
  const latest = el('span', { id: 'battle-log-latest', class: 'battle-log-latest' });
  const history = el('ul', { class: 'battle-history' });
  const logDialog = el('dialog', { class: 'battle-encyclopedia battle-log-dialog', 'aria-labelledby': 'battle-log-title' },
    el('div', { class: 'battle-encyclopedia-body' },
      el('h3', { id: 'battle-log-title' }, '戦闘ログ'),
      history,
      el('button', { onclick: () => logDialog.close(), autofocus: true }, '閉じる')));
  logDialog.addEventListener('click', (event) => { if (event.target === logDialog) logDialog.close(); });
  const log = el('button', { class: 'battle-log', 'aria-label': '戦闘ログの履歴を開く', 'aria-describedby': latest.id,
    'aria-haspopup': 'dialog', onclick: () => {
      render(history, b.log.map(line => el('li', {}, battleLogText(line))));
      logDialog.showModal();
    } }, latest);
  const panel = el('section', { class: 'battle-controls', 'aria-labelledby': 'battle-controls-title' });
  const encyclopedia = el('dialog', { class: 'battle-encyclopedia battle-enemy-dialog', 'aria-labelledby': 'battle-monster-name' });
  encyclopedia.addEventListener('click', (event) => { if (event.target === encyclopedia) encyclopedia.close(); });
  const allyDialog = el('dialog', { class: 'battle-encyclopedia battle-ally-dialog', 'aria-labelledby': 'battle-ally-state-title' });
  allyDialog.addEventListener('click', event => { if (event.target === allyDialog) allyDialog.close(); });
  const upcomingList = el('ol', { class: 'battle-upcoming-list', 'aria-label': '次の行動' });
  const upcomingEmpty = el('span', { class: 'battle-upcoming-empty' }, '次の巡で更新');
  const upcoming = el('div', { class: 'battle-upcoming' },
    el('div', { class: 'battle-upcoming-label', 'aria-hidden': 'true' }, '次の行動'), upcomingList, upcomingEmpty);
  const progressLabel = run.challenge ? `${(run.battlesDone ?? 0) + 1}戦目` : floorLabel;
  const screen = el('div', { class: `battle-screen scene-${expeditionBattleScene(run.dungeonId, run.challenge)}` },
    el('section', { class: 'battle-stage', 'aria-label': '戦場' },
      el('div', { class: 'battle-stage-header' },
        el('div', { class: 'battle-location' },
          el('h2', {}, run.label ?? data.dungeons.get(run.dungeonId).name),
          progressLabel ? el('span', { class: 'battle-floor' }, progressLabel) : null),
        upcoming),
      enemies),
    log,
    panel,
    party,
    encyclopedia, logDialog, allyDialog);
  screen.addEventListener('click', unlockBattleSound, { capture: true });

  let defeatSaved = false;
  const persistentBattle = run.worldVersion === 2 || run.jobArenaVersion === 1;
  function pauseForSave(error, retry, stale = false) {
    stopSpeech();
    drawField(null);
    panel.inert = false;
    showPanel('保存を確認してください', [
      el('p', { role: 'alert' }, stale ? '別の画面で進行が更新されました。最後に保存された状態を読み直してください。' : error.message),
      (stale || !retry) ? el('button', { class: 'primary', onclick: () => location.reload() }, '再読み込み')
        : el('button', { class: 'primary', onclick: retry }, '保存を再試行'),
    ]);
  }
  function checkpoint(next, beforeSave) {
    // Retry only the save/settlement, never the action that produced it.
    return battleCheckpoint({
      persist: () => {
        if (defeatSaved) return true;
        beforeSave?.();
        if ((persistentBattle || b.result) && !session.save()) return false;
        if (b.result === 'lose' && onDefeat) {
          onDefeat();
          defeatSaved = true;
        }
        return true;
      },
      isCurrent: () => defeatSaved || session.store.isCurrent(),
      next, onFailure: pauseForSave,
    });
  }

  async function loop(previousHits = []) {
    stopSpeech();
    const enemyActions = [];
    const nextHits = !b.pending && !b.turn && !b.result
      ? collectBattleHits(b, () => nextTurn(data, g, b, {
        onEnemyAction: (index, name) => enemyActions.push({ index, name }),
      }))
      : [];
    const hits = Array.isArray(previousHits) ? [...previousHits, ...nextHits] : nextHits;
    return checkpoint(async () => {
      if (b.result) {
        stopQuestionFit?.();
        stopQuestionFit = null;
        cancelAnimationFrame(panelFocusFrame);
        if (hits.length || enemyActions.length) {
          drawField(null);
          panel.inert = true;
          const popups = [...playHits(hits), ...playEnemyActions(enemyActions)];
          await Promise.allSettled(popups.flatMap((popup) =>
            popup.getAnimations().map((animation) => animation.finished)));
        }
        if (screen.isConnected) return finishBattle(b.result);
        return;
      }
      if (b.pending) return showQuestion();
      showCommand();
      playHits(hits);
      playEnemyActions(enemyActions);
    });
  }

  function playEnemyActions(actions) {
    const orderByEnemy = new Map();
    return actions.map(({ index, name }) => {
      const order = orderByEnemy.get(index) ?? 0;
      orderByEnemy.set(index, order + 1);
      const label = el('span', {
        class: 'battle-enemy-action',
        'aria-hidden': 'true',
        style: `--battle-action-order: ${order}`,
        onanimationend: () => label.remove(),
      }, name);
      enemies.children[index]?.append(label);
      return label;
    });
  }

  function playHits(hits) {
    // 同時に表示する複数の回避は効果音を重ねない。
    if (hits.some(hit => hit.evaded)) playBattleEvadeSound();
    const cardFor = ({ side, i }) => (side === 'ally' ? party : enemies).children[i];
    const recoveries = new Map();
    for (const hit of hits) {
      if (!(hit.recovery > 0)) continue;
      const card = cardFor(hit.target);
      if (!card) continue;
      const amounts = recoveries.get(card) ?? { HP: 0, MP: 0 };
      amounts[hit.resource] += hit.recovery;
      recoveries.set(card, amounts);
    }
    const recoveryPopups = Array.from(recoveries, ([card, amounts]) => {
      card.classList.add('battle-recovering');
      const popup = el('span', {
        class: 'battle-hit-number battle-recovery-number',
        role: 'status',
        onanimationend: () => { popup.remove(); card.classList.remove('battle-recovering'); },
      }, Object.entries(amounts).filter(([, amount]) => amount > 0)
        .map(([resource, amount]) => el('span', {}, `${resource} +${amount}`)));
      card.append(popup);
      return popup;
    });
    if (recoveryPopups.length) playBattleRecoverySound();
    const impacts = new Map();
    for (const { target, source, damage, effectiveness } of hits) {
      if (!(damage > 0) && effectiveness !== 'immune') continue;
      const card = cardFor(target);
      // 二刀流や連続した敵の攻撃は、受けたカードごとに合計して表示する。
      const impact = impacts.get(card) ?? { damage: 0, effects: new Set() };
      impact.damage += damage;
      if (source) {
        cardFor(source).classList.add('battle-striking');
        impact.effects.add(effectiveness);
      }
      impacts.set(card, impact);
    }
    const played = new Set();
    return recoveryPopups.concat(Array.from(impacts, ([card, { damage, effects }]) => {
      const fromAttack = effects.size > 0;
      const effect = ['strongWeak', 'weak', 'resist'].find(tag => effects.has(tag)) ?? (!damage && effects.has('immune') ? 'immune' : 'normal');
      const label = affinityLabelFor(b, effect);
      card.classList.add('battle-hit');
      if (fromAttack) card.classList.add('battle-attack-hit');
      if (fromAttack) card.dataset.impact = effect;
      const popup = el('span', {
        class: 'battle-hit-number',
        'aria-hidden': 'true',
        onanimationstart: fromAttack ? () => {
          for (const category of effects) {
            if (played.has(category)) continue;
            playBattleHitSound(category === 'strongWeak' ? 'weak' : category === 'immune' ? 'resist' : category, played.size * 0.06);
            played.add(category);
          }
        } : null,
        onanimationend: () => {
          popup.remove();
          card.classList.remove('battle-hit', 'battle-attack-hit');
          delete card.dataset.impact;
        },
      }, fromAttack && label ? el('small', {}, label) : null, damage > 0 ? `−${damage}` : null);
      card.append(popup);
      return popup;
    }));
  }

  function resource(label, value, max, cls) {
    const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
    return el('span', { class: `battle-resource ${cls}` },
      el('span', { class: 'battle-resource-name' }, label),
      el('span', { class: 'battle-resource-value' }, `${value}/${max}`),
      el('span', { class: 'battle-meter', 'aria-hidden': 'true' },
        el('span', { style: `width:${percent}%` })));
  }

  function conditions(names, reserveSpace = false) {
    return names.length || reserveSpace ? el('span', { class: 'battle-conditions' }, names.join('・')) : null;
  }

  function unitCard(className, chosen, label, select, inspect, ...children) {
    const cls = `${className}${select ? ' targetable' : ''}${chosen ? ' chosen' : ''}`;
    return el('button', { type: 'button', class: cls, 'aria-label': label,
      'aria-haspopup': select ? null : 'dialog', onclick: select ?? inspect }, children);
  }

  function inspectAlly(index) {
    const member = g.party[index];
    render(allyDialog, el('div', { class: 'battle-encyclopedia-body' },
      el('h3', { id: 'battle-ally-state-title', tabindex: '-1' }, `${member.name}の状態`),
      resource('HP', member.hp, battleMaxHp(data,g,b,index), 'hp'),
      resource('MP', member.mp, maxMp(data, member), 'mp'),
      allyEffectEntries(data, g, b, index).map(([title, lines]) => el('section', { class: 'battle-effect-section' },
        el('h4', {}, title),
        lines.length ? el('ul', { class: 'battle-effect-list' }, lines.map(line => el('li', { class: 'battle-effect-row' },
          effectIcon(line.icon), el('span', { class: 'battle-effect-copy' }, line.label)))) : el('p', { class: 'muted small' }, 'なし'))),
      el('button', { onclick: () => allyDialog.close() }, '閉じる')));
    allyDialog.showModal();
    allyDialog.querySelector('h3').focus({ preventScroll: true });
    allyDialog.scrollTop = 0;
  }

  function inspectEnemy(enemy) {
    const detail=battleEnemyDetail(data,g,enemy,b.round);
    const locked=key=>`未解放（${detail.count}/${detail.thresholds[key]}）`;
    const lockText=key=>el('span',{class:'enemy-detail-locked'},locked(key));
    const section=(title,...children)=>el('section',{class:'enemy-detail-section'},el('h4',{},title),children);
    const actionRows=detail.actions.map(action=>el('li',{},
      el('span',{class:'enemy-detail-action-name'},action.name,action.basic?el('small',{},'通常攻撃'):null),
      el('span',{class:'enemy-detail-action-attribute'},[action.kind,action.type,action.attribute==='—'?'':action.attribute,action.target].filter(Boolean).join('・'),
        action.effect||action.statuses.length?el('small',{},[action.effect,action.statuses.length?action.statuses.join('・')+'付与':''].filter(Boolean).join('・')):null)));
    const visibleStateRows=detail.mechanisms.map(state=>el('li',{},
      el('strong',{},state.label),
      el('small',{},[state.description,state.remaining!=null?'残り'+state.remaining+'巡':'',
        state.count!=null?'回数：'+state.count:''].filter(Boolean).join('・'))));
    if(detail.specialPending)visibleStateRows.unshift(el('li',{},
      el('strong',{},detail.specialPending.label),
      el('small',{},[
        detail.specialPending.targetNames.length?'対象：'+detail.specialPending.targetNames.join('・'):'',
        detail.specialPending.round!=null?'第'+detail.specialPending.round+'巡':''
      ].filter(Boolean).join('・'))));
    if(detail.appearance&&!detail.mechanisms.some(state=>state.label===detail.appearance))visibleStateRows.unshift(el('li',{},el('strong',{},detail.appearance)));
    const passiveRows=detail.passives.map(p=>el('li',{},el('strong',{},p.name),
      p.description?el('small',{},p.description):null));
    const hiddenResource=(label,key)=>el('div',{class:'enemy-detail-resource-locked'},el('span',{},label),lockText(key));
    render(encyclopedia,el('div',{class:'battle-encyclopedia-body enemy-detail-body'},
      el('header',{class:'enemy-detail-header'},battleEnemyArt(run.dungeonId,enemy),
        el('h3',{id:'battle-monster-name',class:'catalog-monster-title'},monsterNameParts(data,enemy,detail)),
        el('div',{class:'enemy-detail-type'},detail.types?(enemy.types??[]).map(id=>data.monsterTypes.get(id)?.name??id).join('・'):lockText('types'))),
      el('div',{class:'enemy-detail-resources'},
        detail.hp?resource('HP',enemy.hp,enemy.maxHp,'hp'):hiddenResource('HP','hp'),
        enemy.maxMp!=null?(detail.mp?resource('MP',enemy.mp,enemy.maxMp,'mp'):hiddenResource('MP','mp')):null),
      section('属性相性',affinityView(data,detail.groups,detail.allAffinities,'element'),
        detail.allAffinities?null:lockText('affinities')),
      section('状態異常相性',detail.statuses?affinityView(data,detail.statusGroups,true,'status'):lockText('statuses')),
      visibleStateRows.length?section('現在の特殊状態',el('ul',{class:'enemy-detail-mechanics-list'},visibleStateRows)):null,
      passiveRows.length?section('確認した特殊能力',el('ul',{class:'enemy-detail-mechanics-list'},passiveRows)):null,
      section('使用技',actionRows.length?el('ul',{class:'enemy-detail-action-list'},actionRows):null,
        el('div',{class:'enemy-detail-locked'},actionRows.length?'未確認の技は非表示':'？？？（技を確認すると解放）')),
      el('button',{class:'enemy-detail-close',onclick:()=>encyclopedia.close(),autofocus:true},'閉じる')));
    encyclopedia.showModal();
    encyclopedia.scrollTop=0;
  }

  // 同じ表示のカードはDOMを維持し、画像・レイアウトを毎回作り直さない。
  // 対象選択中のボタンは同じ見た目でもコールバックが変わるので必ず更新する。
  function renderCards(root, cards) {
    cards.forEach((card, index) => {
      const old = root.children[index];
      if (!old) root.append(card);
      else if (card.classList.contains('targetable') || !old.isEqualNode(card)) {
        // 最初の行動でHP・予告・手番などが変化しても、準備済みの敵画像や仲間の肖像は使い回す。
        const oldArt = old.querySelector('.battle-enemy-icon, .battle-ally-icon');
        const newArt = card.querySelector('.battle-enemy-icon, .battle-ally-icon');
        if (oldArt && newArt && oldArt.isEqualNode(newArt)) newArt.replaceWith(oldArt);
        old.replaceWith(card);
      }
    });
    while (root.children.length > cards.length) root.lastElementChild.remove();
  }

  function drawUpcoming() {
    const actors = upcomingBattleActors(data, g, b);
    upcoming.hidden = Boolean(b.result);
    upcomingList.hidden = actors.length === 0;
    upcomingEmpty.hidden = actors.length !== 0;
    renderCards(upcomingList, actors.map(({ side, i }) => {
      const isAlly = side === 'ally';
      const unit = (isAlly ? g.party : b.enemies)[i];
      const label = !isAlly && unit.boss ? unit.name.replace(/^三位一体の守護者・/, '') : unit.name;
      return el('li', { class: 'battle-upcoming-actor', 'data-side': side,
        'aria-label': `${isAlly ? '味方' : '敵'}、${unit.name}`, title: unit.name },
        el('span', { class: 'battle-upcoming-name' }, label));
    }));
  }

  function drawField(actor, { kind, indices = [], select, previewAction } = {}, action = null) {
    if (encyclopedia.open) encyclopedia.close();
    drawUpcoming();
    const selectedKind = action ? targetKind(data, action, g.party[actor], b) : null;
    const previewIndices = !action ? indices : action.targets
      ?? (selectedKind === 'enemies' ? b.enemies.map((_, index) => index)
        : selectedKind === 'enemy' ? [action.target] : []);
    const affinities = skillAffinityTargets(data, g, b, actor, previewAction, previewIndices);
    const layout = enemyFieldLayout(b.enemies,enemyDisplayOrders);
    const displayOrders = layout.orders;
    enemies.setAttribute('data-count',layout.count);
    enemies.classList.toggle('single-row',layout.count<=5);
    const fixed = run.route?.find(row=>row.floor===run.floor)?.worldFixedEncounter;
    const midbossId = fixed ? (fixed.label==='中ボス' ? fixed.boss : null)
      : data.worldRoutes?.nodes.find(node => node.id === run.dungeonId && node.bossKind === '中ボス')?.bossId;
    renderCards(enemies, b.enemies.map((enemy, index) => {
      if (displayOrders[index]<0) return el('button',{class:'battle-enemy redesign-retired',type:'button',
        hidden:true,disabled:true,'aria-hidden':'true',tabindex:'-1'});
      const targetable = kind === 'enemy' && indices.includes(index);
      const chosen = selectedKind === 'enemy' && action.target === index;
      const visible = enemy.redesignDerived ? battleEnemyDetail(data,g,enemy,b.round) : monsterBattleVisibility(data,g,enemy);
      const label = enemy.name + (enemy.rare ? (enemy.fled?'、逃走済み':'、希少種') : '') + (enemy.boss ? '、ボス' : '') + (enemy.eliteId ? '、エリート' : '')
        + (visible.hp ? '、HP ' + enemy.hp + '/' + enemy.maxHp : '')
        + (visible.mp && enemy.maxMp != null ? '、MP ' + enemy.mp + '/' + enemy.maxMp : '');
      const known = monsterKnowledge(data, g, enemy);
      const intent = enemyIntent(data, enemy, b.round);
      const pendingEnemyTurn = b.queue?.some(turn => turn.side === 'enemy' && turn.i === index)
        || (b.turn?.side === 'enemy' && b.turn.i === index);
      const intentCue = enemy.hp > 0 && (intent.warning || (intent.sweep && pendingEnemyTurn))
        ? intent.cue : '';
      const specials=visibleEnemyMechanics(enemy,b.round).map(s=>s.label);
      const specialPending=pendingEnemyMechanic(enemy);
      const appearance=enemyAppearanceLabel(enemy);
      const urgent=specials.filter(label=>/反射|吸収|障壁|護衛/.test(label));
      const specialLabels=[...new Set([...urgent,appearance,...specials].filter(Boolean))];
      const compactSpecial=specialLabels.length>1?specialLabels[0]+' ＋'+(specialLabels.length-1):specialLabels[0];
      const affinity = affinities.get(index);
      const affinityLabel = affinityLabelFor(b, affinity);
      const art = battleEnemyArt(run.dungeonId, enemy, { fallbackOnly: entranceArtFallbacks.has(index) });
      const mark = battleEnemyMark(enemy);
      return el('button', {
        style: `order: ${displayOrders[index]}`,
        class: `battle-enemy${enemy.rare?' rare-species':''}${enemy.boss ? (enemy.monsterId === midbossId ? ' boss midboss' : ' boss') : ''}${enemy.hp <= 0 ? ' down' : ''}${targetable ? ' targetable' : ''}${chosen ? ' chosen' : ''}`,
        'aria-label': [label, intentCue, specialPending?.label, ...specialLabels, affinityLabel, targetable ? '対象に選ぶ' : '図鑑を開く'].filter(Boolean).join('、'),
        'aria-haspopup': targetable ? null : 'dialog',
        onclick: targetable ? () => select(index) : () => inspectEnemy(b.enemies[index]),
      },
        affinityLabel ? el('span', { class: 'battle-enemy-affinity-art', 'aria-hidden': 'true' }, art,
          el('span', { class: 'battle-skill-affinity', 'data-affinity': affinity }, affinityLabel)) : art,
        targetable ? null : el('span', { class: 'battle-inspect', 'aria-hidden': 'true' }, '図鑑'),
        el('span', { class: 'battle-unit-name' }, enemy.name),
        mark ? el('span', { class: 'battle-enemy-marks', 'aria-hidden': 'true', title: enemy.rare ? null : 'エリート（保存済みの戦闘）' }, mark) : null,
        visible.hp ? resource('HP', enemy.hp, enemy.maxHp, 'hp') : null,
        visible.mp && enemy.maxMp != null ? resource('MP', enemy.mp, enemy.maxMp, 'mp') : null,
        enemy.tactics ? el('span', { class: 'battle-intent' }, ENEMY_TACTIC_NAMES[enemy.tactics]) : null,
        intentCue ? el('span', { class: 'battle-intent' }, intentCue) : null,
        specialPending?el('span',{class:'battle-intent redesign-special-cue'},specialPending.label):null,
        compactSpecial?el('span',{class:'battle-special-state',title:specialLabels.join('・')},compactSpecial):null,
        conditions(battleConditionLabels(data, enemy, b)),
        known.weak.length ? el('span', { class: 'battle-known-weak' }, '弱点 ' + known.weak.join('・')) : null);
    }));
    renderCards(party, g.party.map((member, index) => {
      const hp = battleMaxHp(data,g,b,index);
      const mp = maxMp(data, member);
      const targetable = (kind === 'ally' || kind === 'ko_ally') && indices.includes(index);
      const chosen = (selectedKind === 'ally' || selectedKind === 'ko_ally') && action.target === index;
      const classes = `battle-ally${index === actor ? ' active' : ''}${member.hp <= 0 ? ' down' : ''}`;
      const conditionNames = battleConditionLabels(data, { ...b.allies[index], hp: member.hp }, b);
      const gauge = ultimateGauge(data, member);
      const status = member.hp <= 0 ? '戦闘不能' : `HP ${member.hp}/${hp}、MP ${member.mp}/${mp}、EX ${gauge.value}/${gauge.max}`;
      const label = [member.name, index === actor ? '行動中' : '', status, ...conditionNames, targetable ? '対象に選ぶ' : '状態を見る'].filter(Boolean).join('、');
      return unitCard(classes, chosen, label, targetable ? () => select(index) : null, () => inspectAlly(index),
        el('span', { class: 'battle-ally-icon', 'aria-hidden': 'true' }, portraitIcon(member.icon, { small: true })),
        el('span', { class: 'battle-ally-info' },
          el('span', { class: 'battle-unit-name', title: member.name }, member.name),
          resource('HP', member.hp, hp, 'hp'),
          resource('MP', member.mp, mp, 'mp'),
          resource('EX', gauge.value, gauge.max, `ultimate${gauge.ready ? ' ready' : ''}`)),
        conditions(conditionNames, true));
    }));
    render(latest, b.log.slice(-3).map(line => el('span', { class: 'battle-log-line' }, battleLogText(line))));
    return affinities;
  }

  let stopQuestionFit;
  function watchQuestionFit(answers) {
    const answersBottom = () => answers.getBoundingClientRect().bottom + window.scrollY;
    function update() {
      if (!panel.isConnected) {
        stop();
        return;
      }
      screen.classList.remove('answering-compact');
      // ページ上端から選択肢までが、スクロールせず収まるかを確認する。
      const normalBottom = answersBottom();
      if (normalBottom <= window.innerHeight) return;
      screen.classList.add('answering-compact');
      if (answersBottom() >= normalBottom) screen.classList.remove('answering-compact');
    }
    const observer = new ResizeObserver(update);
    function stop() {
      observer.disconnect();
      window.removeEventListener('resize', update);
      screen.classList.remove('answering-compact');
    }
    update();
    observer.observe(panel);
    window.addEventListener('resize', update);
    return stop;
  }

  let panelFocusFrame;
  function focusPanel(node, answers = null) {
    cancelAnimationFrame(panelFocusFrame);
    panelFocusFrame = requestAnimationFrame(() => {
      if (!node.isConnected) return;
      node.focus({ preventScroll: true });
      if (answers && answers.getBoundingClientRect().bottom > window.innerHeight) {
        panel.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function showPanel(title, content, { back, backLabel = '← 戻る', detail, question = false, focus = true } = {}) {
    cancelAnimationFrame(panelFocusFrame);
    stopQuestionFit?.();
    screen.classList.toggle('answering', question);
    const heading = el('h3', { id: 'battle-controls-title', tabindex: '-1' }, title);
    render(panel,
      el('div', { class: 'battle-controls-head' }, heading, detail,
        back ? el('button', { class: 'battle-back', onclick: back }, backLabel) : null),
      content);
    const answers = question ? panel.querySelector('.battle-answers') : null;
    stopQuestionFit = answers ? watchQuestionFit(answers) : null;
    if (focus) focusPanel(heading, answers);
  }

  function setCommandAvailability(button, label, detail, disabled = false) {
    button.disabled = disabled;
    button.setAttribute('aria-label', disabled && detail ? `${label}：${detail}` : label);
    button.title = detail ? `${label}：${detail}` : label;
  }

  function command(icon, label, onclick, { detail, disabled = false, showLabel = false } = {}) {
    const button = el('button', { type: 'button', class: 'battle-command', onclick },
      el('span', { class: 'battle-command-icon', 'data-command-icon': icon, 'aria-hidden': 'true' }),
      showLabel ? el('span', { class: 'battle-command-copy' }, label, detail ? el('small', {}, detail) : null) : null);
    setCommandAvailability(button, label, detail, disabled);
    return button;
  }

  // 入場中も通常のコマンドそのものを配置できる。手番・保存が確定するまでは操作を受け付けない。
  function mainCommandBar(choose, fleeReason = '') {
    const ready = handler => () => {
      if (panel.inert || !b.turn || b.pending || b.result) return;
      handler();
    };
    return el('div', { class: 'battle-commands' },
      command('attack', '攻撃', ready(() => choose({ type: 'attack' }))),
      command('guard', '防御', ready(() => choose({ type: 'redesignGuard' })), {detail:playerSupport(b)?'次巡終了まで、正解：被害60%・異常／弱体付与率50%軽減、不正解：被害30%・付与率25%軽減':'次巡終了まで直接被害を軽減'}),
      command('skill', 'スキル', ready(() => showCommand('skill'))),
      command('ultimate', '奥義', ready(() => showCommand('ultimate'))),
      command('item', '道具', ready(() => showCommand('item'))),
      command('flee', '逃亡', ready(() => choose({ type: 'flee' })), { detail: fleeReason, disabled: !!fleeReason }));
  }

  let entranceCommands = null;
  function prepareEntranceCommands() {
    if (b.pending || b.result) return;
    panel.inert = true;
    entranceCommands = mainCommandBar(action => chooseTarget(action, null));
    showPanel('戦闘開始', entranceCommands, {focus: false});
  }

  const battleMp = skill => skillMp(data, g.party[b.turn.i], skill, { battle: b, actor: b.turn.i });

  let selectedItemCategory='all';
  function showCommand(sub = null, message = null) {
    const actor = b.turn.i;
    const member = g.party[actor];
    const opts = actionOptions(data, g, b, actor);
    drawField(actor);
    const choose = (action) => chooseTarget(action, sub);
    const back = () => showCommand();
    const notice = message ? el('p', { class: 'battle-notice', role: 'status' }, message) : null;
    if (entranceCommands) {
      const prepared = entranceCommands;
      entranceCommands = null;
      // 初回の手番を確定した後、暗転中に配置したボタンと高さをそのまま維持する。
      // 保存失敗や特殊コマンドに遷移した場合は通常の描画経路へ戻す。
      if (prepared.parentElement === panel && !opts.landing && !sub && !notice) {
        const heading = panel.querySelector('#battle-controls-title');
        heading.textContent = `${member.name}の番`;
        const flee = prepared.querySelector('[data-command-icon="flee"]').closest('button');
        setCommandAvailability(flee, '逃亡', opts.flee.reason, !!opts.flee.reason);
        panel.inert = false;
        focusPanel(heading);
        return;
      }
      panel.inert = false;
    }
    if (opts.landing) {
      showPanel(`${member.name}の番`,[notice,el('p',{class:'battle-notice'},'跳躍から着地して攻撃する。追加のMP消費なし。'),
        el('div',{class:'battle-commands battle-commands-single'}, command('skill', '着地攻撃', () => ask(opts.landing), {
          detail: b.enemies[opts.landing.target].name, showLabel: true,
        }))]);
      return;
    }

    if (sub === 'skill' || sub === 'ultimate' || sub === 'item') {
      const isItem = sub === 'item';
      const isUltimate = sub === 'ultimate';
      const skillEntries = isUltimate ? opts.ultimates : opts.skills;
      const choices = isItem
        ? opts.items.filter(({item,reason})=>!reason&&(selectedItemCategory==='all'||battleItemCategory(item)===selectedItemCategory)).map(({ item, count }) => listChoice(item.name, `×${count}`, item.description,
          () => choose({ type: 'item', itemId: item.id }), '', itemIcon(item)))
        : skillEntries.map(entry => {
          const skill = effectiveSkill(data, member, entry.skill);
          const level = skillMaxLevel(entry.skill) > 1 ? ` Lv${learnedSkillLevel(member, entry.skill)}` : '';
          const costs = [isUltimate ? `EX ${entry.gauge}/${entry.max}` : '', `消費MP ${battleMp(entry.skill)}`,
            entry.hpCost ? `HP ${entry.hpCost}` : ''].filter(Boolean).join('・');
          const detail = [skillSummary(data, skill, skill.level, b), entry.reason].filter(Boolean).join(' ／ ');
          const title=['V2-white_mage-A10','V2-white_mage-A13'].includes(skill.id)?'特殊治療・'+skill.name:skill.name;
          const use = listChoice(title + level, costs, detail, () => chooseSkill(entry), entry.reason, skillIcon(data, skill, member));
          if (!data.jobsById?.has(skill.job)) return use;
          return el('div', { class: 'battle-skill-row' }, use,
            el('button', { type: 'button', 'aria-label': skill.name + 'の詳細', 'aria-haspopup': 'dialog',
              onclick: event => openSkillDetails(data, member, entry.skill, event.currentTarget, b) }, '詳細'));
        });
      const empty = isItem ? '道具を持っていません。' : isUltimate ? '奥義を装備していません。' : '使えるスキルがありません。';
      showPanel(isItem ? '道具' : isUltimate ? '奥義' : 'スキル', [
        notice,
        ...(isItem?[el('div',{class:'row'},[['all','すべて'],['heal','回復'],['other','その他']].map(([id,label])=>el('button',{type:'button','aria-pressed':String(selectedItemCategory===id),onclick:()=>{selectedItemCategory=id;showCommand('item');}},label)))]:[]),
        choices.length
          ? el('div', { class: 'battle-action-list' }, choices)
          : el('p', { class: 'battle-notice' }, empty),
      ], { back, detail: isItem ? null : el('span', { class: 'battle-panel-detail' }, `MP ${member.mp}`) });
      return;
    }

    showPanel(`${member.name}の番`, [notice, mainCommandBar(choose, opts.flee.reason)]);
  }

  function listChoice(name, amount, detail, onclick, reason, icon = null) {
    return el('button', { class: `battle-list-choice${icon ? ' battle-skill-choice' : ''}`, onclick, disabled: !!reason },
      el('strong', {}, name), el('span', { class: 'battle-list-amount' }, amount),
      detail ? el('small', {}, detail) : null,
      icon ? el('span', { class: 'battle-list-icon', 'aria-hidden': 'true' }, icon) : null);
  }

  function chooseSkill(entry) {
    if (!entry?.skill || entry.reason) return;
    const skill = entry.skill;
    const action = { type: 'skill', skillId: skill.id };
    const elements = entry.elements ?? skill.effect.rules?.choose_element ?? skill.effect.rules?.choose_mode ?? [];
    const sub = skill.isFinal ? 'ultimate' : 'skill';
    const back = () => showCommand(sub);
    const chooseBoost = (selected, resourceTargets) => {
      const reasons = { ...entry.targetReasons, ...resourceTargets, ally: entry.allyTargetReasons };
      if ((skill.effect.rules?.trio_items||skill.effect.rules?.civic_items) && !selected.itemId) return showPanel(`${skill.name}の品物`,[
        el('div',{class:'battle-action-list'},[...entry.itemChoices,...entry.civicItems].map(item=>listChoice(item.name,`×${item.count}`,data.items.get(item.id)?.effect==='revive_pct'?data.items.get(item.id).description:null,
          ()=>chooseBoost({...selected,itemId:item.id})))),
      ],{back});
      if (entry.optionalClone && selected.consumeClone==null) return showPanel(`${skill.name}の分身`,[
        el('p',{class:'battle-notice'},'分身1体を使うと、今回の一撃が強まります。'),
        el('div',{class:'battle-action-list'},
          listChoice('分身を残す',`MP ${battleMp(skill)}`,null,()=>chooseBoost({...selected,consumeClone:false})),
          listChoice('分身を使う',`MP ${battleMp(skill)}`,null,()=>chooseBoost({...selected,consumeClone:true}))),
      ],{back});
      if (entry.optionalBlessing && selected.consumeBlessing == null) return showPanel(`${skill.name}の加護`,[
        el('p',{class:'battle-notice'},'自分の加護を消費すると、今回の直接ダメージが増えます。'),
        el('div',{class:'battle-action-list'},
          listChoice('加護を残す',`MP ${battleMp(skill)}`,null,()=>chooseBoost({...selected,consumeBlessing:false})),
          listChoice('加護を消費する',`MP ${battleMp(skill)}`,'威力が上がる',()=>chooseBoost({...selected,consumeBlessing:true}))),
      ],{back});
      if (!entry.boost) return chooseTarget(selected, sub, reasons);
      const baseMp = battleMp(skill);
      const extraMp = entry.boost.mp;
      showPanel(`${skill.name}のMP投入`, [
        el('p', { class: 'battle-notice' }, skillSummary(data, skill, skill.level, b)),
        el('div', { class: 'battle-action-list' },
          listChoice('通常の威力', `MP ${baseMp}`, null, () => chooseTarget(selected, sub, reasons)),
          listChoice('追加MPを投入', `MP ${baseMp + extraMp}`, '威力が上がる',
            () => chooseTarget({ ...selected, boost: true }, sub, reasons), g.party[b.turn.i].mp < baseMp + extraMp ? 'MPが足りない' : '')),
      ], { back });
    };
    const chooseResource = selected => {
      if (!entry.natureChoices?.length) return chooseBoost(selected);
      return showPanel(`${skill.name}の対象`,[el('div',{class:'battle-action-list'},entry.natureChoices.map(resource=>
        listChoice(resource.label,'',null,()=>chooseBoost({...selected,resourceIndex:resource.index},resource.targetReasons))))],{back});
    };
    const options=expandedChoices(data,g,b,b.turn.i,effectiveSkill(data,g.party[b.turn.i],skill));
    if(options){
      if(!options.length)return showCommand(sub,'選べる対象がいません。');
      return showPanel(skill.name,[el('div',{class:'battle-action-list'},options.map(o=>{
        const next={...action,...o.fields};
        const needed=o.cost+(o.fields.variant==='split'?1:0);
        return listChoice(o.label,'MP '+o.cost,null,()=>o.complete?ask(next):chooseResource(next),
          g.party[b.turn.i].mp<needed?'MPが足りない':'');
      }))],{back});
    }
    if(skill.effect.rules?.industry?.repair){
      const names={machine:'機械',puppet:'人形',companion:'相棒'};
      const list=b.allies.flatMap((ally,t)=>Object.keys(names).filter(k=>g.party[t].hp>0&&ally[k]?.remaining>0&&ally[k].hp>0&&ally[k].hp<ally[k].maxHp)
        .map(k=>listChoice(g.party[t].name+'・'+names[k],ally[k].hp+'/'+ally[k].maxHp,null,()=>ask({...action,target:t,device:k}))));
      return showPanel('修復する随伴物',[el('div',{class:'battle-action-list'},list)],{back});
    }
    if (!elements.length) return chooseResource(action);
    showPanel(`${skill.name}の${skill.effect.rules?.gamble?'勝負':skill.effect.rules?.puppet_quick_stance?'構え':'属性'}`, [
      el('p', { class: 'battle-notice' }, skillSummary(data, skill, skill.level, b)),
      el('div', { class: 'battle-action-list' }, elements.map(element => listChoice(
         ({pursuit:'追撃型',mischief:'悪戯型',attack:'攻撃型',durability:'耐久型',guard:'防御型',safe:'堅実',risk:'大勝負',meat:'肉料理',vegetable:'野菜料理',soup:'スープ'}[element] ?? data.elements.get(element)?.name ?? element), `MP ${battleMp(skill)}`, null,
        () => chooseResource({ ...action, element })))),
    ], { back });
  }

  function chooseTarget(action, sub, targetReasons = {}) {
    const member = g.party[b.turn.i];
    const skill = action.type === 'skill' ? effectiveSkill(data, member, data.skills.get(action.skillId)) : null;
    const defaultKind = targetKind(data, action, member, b);
    const enemyIndices = b.enemies.flatMap((enemy, index) => enemyCanAct(enemy) ? [index] : []);
    const displayOrders = enemyFieldLayout(b.enemies,enemyDisplayOrders).orders;
    const inDisplayOrder = indices => [...indices].sort((a, b) => displayOrders[a] - displayOrders[b]);
    const selectTargets = skill?.effect.select_targets;
    const magicPrimary=skill && !skill.isFinal && skill.kind==='attack' && skill.effect.base==='mag'
      && Object.values(b.allies[b.turn.i].masterEffects??{}).some(effect=>effect.nextMagicEcho)
      && defaultKind==='enemies' && !selectTargets;
    const confirmLoneEnemy = !magicPrimary && enemyIndices.length === 1
      && (selectTargets || (skill?.kind === 'attack' && defaultKind === 'enemies'));
    const kind = magicPrimary || confirmLoneEnemy ? 'enemy' : defaultKind;
    const rule=skill?.effect.rules??{};
    if(rule.civic_transfer && action.sourceTarget==null){
      const indices=g.party.flatMap((m,index)=>m.hp>0&&!b.allies[index].statuses.petrify?[index]:[]);
      const select=sourceTarget=>chooseTarget({...action,sourceTarget},sub,targetReasons);
      drawField(b.turn.i,{kind:'ally',indices,select});
      showPanel(skill.name,[el('p',{class:'battle-target-prompt'},'次の攻撃を強化する味方を選ぶ')],{back:()=>showCommand(sub)});
      return;
    }
    if(rule.proxy_attack && action.sourceTarget==null){
      const indices=g.party.flatMap((m,index)=>m.hp>0&&(!rule.tactics_proxy||index!==b.turn.i&&m.equip.weapon)&&!['petrify','sleep','freeze','stun','paralysis','confusion','charm'].some(id=>b.allies[index].statuses[id])?[index]:[]);
      const select=sourceTarget=>chooseTarget({...action,sourceTarget},sub,targetReasons);
      drawField(b.turn.i,{kind:'ally',indices,select});
      showPanel(skill.name,[el('p',{class:'battle-target-prompt'},'連携する味方を選ぶ')],{back:()=>showCommand(sub)});
      return;
    }
    if(rule.orders_party){
      const indices=g.party.flatMap((m,index)=>m.hp>0&&!b.allies[index].statuses.petrify?[index]:[]);
      const count=Math.min(rule.orders_party.count,indices.length),selected=new Set();
      const select=index=>{if(selected.has(index))selected.delete(index);else if(selected.size<count)selected.add(index);drawSelection();};
      const drawSelection=()=>{drawField(b.turn.i,{kind:'ally',indices,select});
        showPanel(skill.name,[el('p',{class:'battle-target-prompt'},`味方を${count}人選ぶ（${selected.size}/${count}）`),
          el('div',{class:'battle-targets'},indices.map(index=>el('button',{'aria-pressed':String(selected.has(index)),onclick:()=>select(index)},`${selected.has(index)?'✓ ':''}${g.party[index].name}`))),
          el('button',{disabled:selected.size!==count,onclick:()=>ask({...action,targets:[...selected]})},'この対象に号令する')],{back:()=>showCommand(sub)});};
      return drawSelection();
    }
    if(rule.decoy_ultimate && action.secondaryTarget==null){
      const indices=g.party.flatMap((m,index)=>m.hp>0&&!b.allies[index].statuses.petrify?[index]:[]);
      const select=secondaryTarget=>chooseTarget({...action,secondaryTarget},sub,targetReasons);
      drawField(b.turn.i,{kind:'ally',indices,select});
      showPanel(skill.name,[el('p',{class:'battle-target-prompt'},'強化囮の保護先を選ぶ')],{back:()=>showCommand(sub)});
      return;
    }
    if (skill?.effect.rules?.move_blessing && action.sourceTarget == null) {
      const indices=g.party.flatMap((m,index)=>m.hp>0&&!b.allies[index].statuses.petrify&&ownedBlessing(b,b.turn.i,index)?[index]:[]);
      if (!indices.length) return showCommand(sub,'移せる自分の加護がありません。');
      const select=sourceTarget=>chooseTarget({...action,sourceTarget},sub,targetReasons);
      if (indices.length===1) return select(indices[0]);
      drawField(b.turn.i,{kind:'ally',indices,select});
      showPanel(skill.name,[el('p',{class:'battle-target-prompt'},'移動する加護が付いた味方を選ぶ')],{back:()=>showCommand(sub)});
      return;
    }
    if (selectTargets && !confirmLoneEnemy) {
      const indices=enemyIndices;
      const limit=Math.min(skill.effect.target_limit,indices.length);
      if (!limit) return showCommand(sub,'選べる敵がいません。');
      if (limit===indices.length && !skill.effect.allow_partial_targets) return ask({...action,targets:indices});
      const selected=new Set();
      const select=index=>{if(selected.has(index))selected.delete(index);else if(selected.size<limit)selected.add(index);drawSelection();};
      const drawSelection=()=>{
        drawField(b.turn.i,{kind:'enemy',indices,select,previewAction:action});
        showPanel(skill.name,[el('p',{class:'battle-target-prompt'},`敵を最大${limit}体選ぶ（${selected.size}/${limit}）`),
          el('div',{class:'battle-targets'},inDisplayOrder(indices).map(index=>el('button',{'aria-pressed':String(selected.has(index)),
            disabled:!selected.has(index)&&selected.size>=limit,onclick:()=>select(index)},`${selected.has(index)?'✓ ':''}${b.enemies[index].name}`))),
          el('button',{disabled:!selected.size,onclick:()=>ask({...action,targets:[...selected]})},'この対象で攻撃する'),
        ],{back:()=>showCommand(sub)});
      };
      return drawSelection();
    }
    if(kind==='ko_allies'){
      const indices=g.party.flatMap((target,index)=>target.hp<=0&&!b.allies[index].statuses?.petrify?[index]:[]);
      const selected=new Set();const select=index=>{if(selected.has(index))selected.delete(index);else if(selected.size<2)selected.add(index);drawSelection();};
      const drawSelection=()=>{drawField(b.turn.i,{kind:'ko_ally',indices,select});
        showPanel(skill.name,[el('p',{class:'battle-target-prompt'},`蘇生する味方を最大2人選ぶ（${selected.size}/2）`),
          el('div',{class:'battle-targets'},indices.map(index=>el('button',{'aria-pressed':String(selected.has(index)),onclick:()=>select(index)},`${selected.has(index)?'✓ ':''}${g.party[index].name}`))),
          el('button',{disabled:!selected.size,onclick:()=>ask({...action,targets:[...selected]})},'この味方を蘇生する')],{back:()=>showCommand(sub)});};
      return drawSelection();
    }
    if (!Object.hasOwn(TARGET_PROMPT, kind)) return ask({ ...action, target: null });

    let indices;
    if (kind === 'enemy') {
      const forced=forcedTauntTarget(data,b,b.turn.i,action,member);
      if(forced!=null) targetReasons={...targetReasons,...Object.fromEntries(enemyIndices.filter(i=>i!==forced).map(i=>[i,'挑発中']))};
      indices = enemyIndices.filter(index => !targetReasons[index]);
    } else if (kind === 'ko_ally') {
      indices = g.party.flatMap((target, index) => target.hp <= 0 && !b.allies[index].statuses?.petrify ? [index] : []);
    } else {
      indices = g.party.flatMap((target, index) => target.hp > 0
        && !targetReasons.ally?.[index]
        && !(skill?.effect.master && b.allies[index].statuses?.petrify && !skillCuresPetrify(data,skill))
        && (!(skill?.effect.rules?.order_front||skill?.effect.rules?.order_speed)||b.queue.some(u=>u.side==='ally'&&u.i===index))
        && !(skill?.effect.rules?.decoy_move && b.allies[b.turn.i].decoy?.target===index)
        && !(skill?.effect.rules?.move_blessing && index===action.sourceTarget)
        && !(skill?.effect.rules?.cover?.target === 'selected' && index === b.turn.i) ? [index] : []);
    }

    const select = target => {
      if (confirmLoneEnemy) return ask(selectTargets ? { ...action, targets: [target] } : { ...action, target: null });
      if(rule.proxy_attack)return ask({...action,target,secondaryTarget:target});
      if(rule.order?.enemy){
        const enemies=b.enemies.flatMap((enemy,index)=>enemy.hp>0?[index]:[]);
        const pickEnemy=secondaryTarget=>ask({...action,target,secondaryTarget});
        drawField(b.turn.i,{kind:'enemy',indices:enemies,select:pickEnemy});
        showPanel(skill.name,[el('p',{class:'battle-target-prompt'},'対象の敵を選ぶ')],{back:()=>chooseTarget(action,sub,targetReasons)});
        return;
      }
      if (!skill?.effect.rules?.kill_followup) return ask({...action,target});
      const others=b.enemies.flatMap((enemy,index)=>enemy.hp>0&&index!==target?[index]:[]);
      const pickSecondary=secondaryTarget=>ask({...action,target,secondaryTarget});
      if (others.length<=1) return pickSecondary(others[0]??null);
      drawField(b.turn.i,{kind:'enemy',indices:others,select:pickSecondary});
      showPanel(skill.name,[
        el('p',{class:'battle-target-prompt'},'とどめを刺した後の追撃先を選ぶ'),
        el('div',{class:'battle-targets'},inDisplayOrder(others).map(index=>el('button',{onclick:()=>pickSecondary(index)},b.enemies[index].name))),
      ],{back:()=>chooseTarget(action,sub,targetReasons)});
    };
    if (!indices.length && kind === 'ko_ally' && action.type === 'skill'
      && data.skills.get(action.skillId)?.effect.rules?.revive && data.skills.get(action.skillId)?.kind === 'heal_all') return ask({ ...action, target: null });
    if (indices.length === 0) return showCommand(sub, '選べる対象がいません。');
    if (indices.length === 1 && kind !== 'enemy') return select(indices[0]);

    const affinities = drawField(b.turn.i, { kind, indices, select, previewAction: kind === 'enemy' ? action : null });
    const enemyTargets = kind === 'enemy' ? el('div', { class: 'battle-targets' }, inDisplayOrder(enemyIndices).map(index => {
      const enemy = b.enemies[index];
      const reason = targetReasons[index];
      const tag = affinities.get(index);
      const affinity = affinityLabelFor(b, tag);
      return el('button', { disabled: !!reason, 'aria-label': affinity ? `${enemy.name}、${affinity}` : null,
        onclick: () => select(index) }, `${enemy.name}${reason ? `・${reason}` : ''}`,
        affinity ? el('span',{class:'battle-target-affinity','data-affinity':tag},affinity) : null);
    })) : null;
    const prompt = skill?.effect.rules?.move_blessing ? '加護の移動先を選ぶ'
      : magicPrimary ? '魔法追撃の主対象を選ぶ' : TARGET_PROMPT[kind];
    showPanel(actionLabel(action), [
      prompt ? el('p', { class: 'battle-target-prompt' }, prompt) : null,
      enemyTargets,
    ], { back: () => showCommand(sub), focus: !!enemyTargets });
    if (!enemyTargets) screen.querySelector('button.targetable').focus({ preventScroll: true });
  }

  let asking = false;
  function ask(action) {
    if (asking) return;
    asking = true;
    panel.inert = true;
    // Disarm target choices as soon as an action is selected, not after waiting for another tab.
    drawField(null);
    return withLearningLock(() => {
      asking = false;
      panel.inert = false;
      if (persistentBattle && !session.store.isCurrent()) return pauseForSave(new Error(), null, true);
      return prepareQuestion(action);
    }).catch(error => { asking = false; panel.inert = false; pauseForSave(error, null, !session.store.isCurrent()); });
  }
  function prepareQuestion(action) {
    if (action.type === 'skill' && action.skillId) {
      const skill = data.skills.get(action.skillId);
      if (!skill) return showCommand(null, 'このスキルは使えません');
      const reason = skillEquipmentBlock(data, g.party[b.turn.i], skill);
      if (reason) return showPanel('装備条件', [el('p', {}, `現在の装備では使用できません：${reason}`)], {
        back: () => showCommand(skill.isFinal ? 'ultimate' : 'skill'),
      });
    }
    let ready;
    const hits = collectBattleHits(b, () => { ready = prepareQuizAction(data, g, b); });
    if (!ready) return loop(hits);
    let question = b.reservedQuestion;
    const newlyDrawn = !question;
    if (!question) {
      const review = run.questionPool?.length ? run.questionPool : null;
      let next = review?.length
        ? { word: lex.wordsById.get(review[(run.challengeQuestions ?? 0) % review.length]), reason: 'practice' }
        : picker.next(Date.now());
      if (review?.length) run.challengeQuestions = (run.challengeQuestions ?? 0) + 1;
      // 教材の更新で項目がなくなった・選んだ教材が空の場合も、戦闘を止めずに別の英語を出す。
      if (!next?.word) next = { word: fallbackWord(), reason: 'practice' };
      const dir = questionDirection(run.direction ?? settings.direction ?? DIRECTION.EN_JA);
      const q = makePracticeQuestion(next.word, lex, { direction: dir, format: run.challenge ? 'meaning' : settings.format ?? 'meaning' });
      question = {
        answerId: newAnswerId(), wordId: next.word.id, reason: next.reason, format: q.format, deadline: run.timeLimit ? Date.now() + 1000 * run.timeLimit : null, direction: q.direction, prompt: q.prompt, choices: q.choices, answerIndex: q.answerIndex,
      };
    }
    setPending(b, action, question);
    delete b.reservedQuestion;
    run.quiz = picker.toState();
    // A save failure before the first display must not cost the player time.
    // A reserved or restored question keeps its original deadline.
    return checkpoint(() => { showQuestion(); playHits(hits); },
      newlyDrawn && run.timeLimit ? () => { question.deadline = Date.now() + 1000 * run.timeLimit; } : undefined);
  }

  function actionLabel(action) {
    if (action.type === 'attack') return '攻撃';
    if (action.type === 'landing') return '跳躍槍・着地攻撃';
    if (action.type === 'redesignGuard') return '防御';
    if (action.type === 'flee') return '逃亡';
    if (action.type === 'skill') return [data.skills.get(action.skillId)?.name ?? '廃止されたスキル',
      action.element ? `（${data.elements.get(action.element)?.name ?? action.element}）` : '', action.boost ? '・MP投入' : ''].join('');
    return data.items.get(action.itemId)?.name ?? '廃止された道具';
  }

  function fallbackWord() {
    const words = [...lex.wordsById.values()];
    return words[Math.floor(Math.random() * words.length)];
  }

  function showQuestion() {
    const { actor, action, question: q } = b.pending;
    if (!q.answerId) {
      q.answerId = newAnswerId();
      return checkpoint(showQuestion);
    }
    const word = lex.wordsById.get(q.wordId);
    if (!word) {
      // 保存された問題の項目が教材から消えていたら、同じ行動のまま問題だけ選び直す。
      b.pending = null;
      delete b.reservedQuestion;
      return ask(action);
    }
    const isEn = q.direction === DIRECTION.EN_JA;
    const example = word.battleExample;
    const showExampleInQuestion = example && isEn && (q.format == null || q.format === 'meaning');
    const exampleSentence = () => el('div', { class: 'battle-example', lang: 'en' },
      example.parts.map((part, index) => index % 2 ? el('strong', {}, part) : part));
    const voice = questionSpeech(q);
    const instruction = q.format === 'cloze' ? '空欄に入る英語を選ぶ' : q.format === 'situation' ? '場面に合う英語を選ぶ'
      : isEn ? '日本語の意味を選ぶ' : '英語を選ぶ';
    const title = `${g.party[actor].name}の${actionLabel(action)}`;
    const speechStatus = el('span', { class: 'battle-speech-status small', role: 'status' });
    const speechOptions = {
      onStart: () => { speechStatus.textContent = ''; },
      onError: error => {
        if (!speechStatus.isConnected) return;
        speechStatus.textContent = error === 'not-allowed'
          ? '🔊を押すと英語音声を再生します。'
          : '英語音声を再生できませんでした。🔊で再試行できます。端末の英語音声設定も確認してください。';
      },
    };
    drawField(actor, { previewAction: action }, action);

    let timeout;
    let active = true;
    function cancel() {
      if (!active || b.pending?.question !== q || !panel.isConnected) return;
      if (q.deadline && Date.now() >= q.deadline) return answer(-1);
      if (!cancelBattleQuestion(b)) return;
      active = false;
      clearTimeout(timeout);
      stopSpeech();
      checkpoint(showCommand);
    }
    function answer(index, existing = null) {
      if (!active || b.pending?.question !== q || !panel.isConnected) return;
      active = false;
      clearTimeout(timeout);
      stopSpeech();
      const time = Date.now();
      const timedOut = index < 0 || (q.deadline && Date.now() >= q.deadline);
      const attempt = existing ?? { id:q.answerId, correct:!timedOut && index===q.answerIndex,
        time, index:timedOut ? -1 : index };
      panel.inert = true;
      function commit() {
        return withLearningLock(() => {
          if (persistentBattle && !session.store.isCurrent()) {
            pauseForSave(new Error(), null, true);
            return;
          }
          // If the combat checkpoint failed and the page was reopened, the
          // durable learning receipt preserves the original answer.
          let receipt;
          try { receipt = store.reviewAnswer(word.id, scheduler, attempt); }
          catch (error) { pauseForSave(error, commit); return; }
          commitAnswer(receipt);
        }).catch(error => pauseForSave(error, null, !session.store.isCurrent()));
      }
      return commit();
    }
    function commitAnswer(receipt) {
      const { correct, index } = receipt;
      const timedOut = index < 0;
      if (timedOut) run.timedOut = true;
      panel.inert = false;
      picker.report(word.id, correct);
      run.quiz = picker.toState();
      const rewards = (b.learningRewards ??= { answers: 0, total: 0 });
      const weights = data.balance.rewards?.learning_weights ?? { due: 1.2, new: 1.2, retry: 1, practice: 0.8 };
      rewards.answers += 1;
      rewards.total += correct ? weights[q.reason] ?? 1 : 1;
      let resolution;
      const hits = collectBattleHits(b, () => { resolution = resolvePending(data, g, b, correct); });
      return checkpoint(() => {
        drawField(actor, {}, action);
        showPanel(title, [
          el('div', { class: `battle-result ${correct ? 'good' : 'bad'}`, role: 'status' },
            el('strong', {}, correct ? '正解！' : `正解は「${q.choices[q.answerIndex].text}」`),
            el('span', {}, `${word.en} ＝ ${word.ja}`),
            timedOut ? el('span', {}, '時間切れ') : correct ? null : el('span', { class: 'battle-result-choice' }, `選んだ答え　${q.choices[index].text}`),
            example ? el('div', { class: 'battle-result-example' }, exampleSentence(),
              el('div', { class: 'battle-example-translation', lang: 'ja' }, example.ja)) : null),
          resolution?.blocked ? el('p', { class: 'battle-notice', role: 'status' }, resolution.blocked) : null,
          el('div', { class: 'battle-result-actions' },
            pronounce(voice.answer, speechOptions), el('button', { class: 'battle-next', onclick: loop }, '次へ')),
          speechStatus,
        ], { focus: false });
        focusPanel(panel.querySelector('.battle-next'));
        playHits(hits);
        if (!isEn) speak(voice.answer, speechOptions);
      });
    }

    const receipt = store.receipt(q.answerId);
    if (receipt) return answer(receipt.index, receipt);
    showPanel(title, [
      el('div', { class: 'battle-question' },
        el('div', { class: 'battle-prompt-wrap' }, el('small', {}, instruction),
          el('div', { class: 'battle-prompt', style: 'white-space: pre-line', lang: isEn ? 'en' : 'ja' }, q.prompt),
          showExampleInQuestion ? exampleSentence() : null),
        pronounce(voice.prompt, speechOptions)),
      speechStatus,
      el('div', { class: 'battle-answers' }, q.choices.map((choice, index) =>
        el('button', { onclick: () => answer(index), lang: isEn ? 'ja' : 'en' }, el('span', { class: 'choice-letter', 'aria-hidden': 'true' }, String.fromCharCode(65 + index)), el('span', {}, choice.text)))),
    ], { back: cancel, backLabel: '← 取り消し', detail: el('span', { class: `tag ${q.reason}` }, run.timeLimit ? `${run.timeLimit}秒` : REASON_LABEL[q.reason]), question: true });
    if (q.deadline) timeout = setTimeout(() => answer(-1), Math.max(0, q.deadline - Date.now()));
    if (!q.deadline || Date.now() < q.deadline) speak(voice.prompt, speechOptions);
  }

  function pronounce(text, options) {
    return text && canSpeak()
      ? el('button', { class: 'battle-speak', 'aria-label': '英語の発音を聞く', onclick: () => speak(text, options) }, '🔊')
      : null;
  }

  return {
    start() {
      if (window.navigator?.userActivation?.isActive) unlockBattleSound();
      render(view, screen);
      window.scrollTo(0, 0);
      afterDungeonEntrance(() => {
        if (!screen.isConnected) return;
        if (!b.result) startBattleMusic(data, run, { fresh: freshBattle });
        loop();
      }, { prepare: () => {
        // 戦闘の初回ターンは進めず、確定済みの編成を暗転中に描画する。
        drawField(null);
        prepareEntranceCommands();
        // 敵画像と、今表示される背景・肖像・コマンドのCSS画像だけを並行準備する。
        return Promise.all([
          prepareEntranceEnemyArt(enemies, b.enemies, entranceArtFallbacks),
          prepareEntranceCssArt(screen),
        ]);
      } });
    },
  };
}





// 回復も描画するが、既存のダメージ集計利用者の契約は維持する。
function collectBattleHits(battle, advance) {
  return collectHits(battle, advance, { recoveries: true, evasions: true });
}
