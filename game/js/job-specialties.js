// Display-only job identity, derived from the released job skill catalog.
const TACTICS = Object.freeze({
  warrior:'物理攻撃・防御崩し・範囲攻撃', knight:'かばう・物理防御・反撃',
  monk:'連撃・技の連携・自己強化', thief:'盗み・状態異常・回避',
  hunter:'弱点調査・種族特効・罠', black_mage:'属性魔法・単体攻撃・全体攻撃',
  white_mage:'HP回復・状態異常解除・蘇生', bard:'全体強化・歌の継続支援',
  paladin:'かばう・加護・回復', dark_knight:'HP消費攻撃・吸収・自己強化',
  berserker:'自己強化・怒り・強打', samurai:'構え切替・反撃・単体攻撃',
  gladiator:'決闘・反撃・防御崩し', warrior_monk:'攻撃と回復の連携・結界',
  ascetic:'自己回復・気功・自己強化', executioner:'出血・追撃・とどめ',
  ninja:'分身・回避・追撃', assassin:'毒・会心攻撃・先手攻撃',
  bounty_hunter:'追跡・捕縛・集中攻撃', dragoon:'跳躍攻撃・種族特効',
  gunner:'射撃・防御貫通・制圧', pirate:'先手攻撃・味方強化・追撃',
  spellblade:'属性付与・弱点攻撃・武器魔法連携', elementalist:'属性場・属性魔法・結界',
  witch:'使い魔・属性魔法・状態異常', hexer:'能力低下・状態異常・呪い',
  necromancer:'亡霊召喚・魂消費・状態異常', onmyoji:'陰陽符・結界・妨害',
  shrine_maiden:'全体支援・状態異常対策・蘇生', summoner:'精霊召喚・属性攻撃・回復',
  druid:'育成・獣化・回復支援', astrologer:'予兆・単体支援・属性魔法',
  beastmaster:'相棒召喚・連携攻撃・護衛', puppeteer:'人形操作・換装・防御支援',
  dancer:'舞の連携・全体強化・回復', strategist:'号令・連携攻撃・全体強化',
  jester:'身代わり・状態異常・囮', gambler:'運試し・会心攻撃・自己強化',
  apothecary:'回復・状態異常解除・毒', alchemist:'試薬反応・複合攻撃・妨害',
  machinist:'作業機・改造・連携攻撃', merchant:'MP補給・消費軽減・支援',
  cook:'料理・全体強化・回復', archaeologist:'弱点調査・耐性低下・味方支援',
  hero:'攻撃・護衛・蘇生', demon_lord:'属性魔法・吸収・自己強化',
  sword_saint:'剣技・構え・連撃', sage:'属性選択・複合魔法・MP管理',
  saint:'回復・治療・蘇生', overlord:'強打・全体強化・進軍',
});
const attackKinds = new Set(['attack','fixed_damage','delayed','jump']);
const asList = v => Array.isArray(v) ? v : v == null ? [] : [v];
const add = (scores, ids) => {
  for (const id of new Set(ids)) scores.set(id, (scores.get(id) ?? 0) + 1);
};
const rank = scores => [...scores].sort((a,b) => b[1]-a[1]).map(([id])=>id);
export function jobSpecialties(data, job) {
  const version = data.skillRefresh?.jobs?.get(job.id);
  const skills = [...(data.skills?.values() ?? [])].filter(s => s.job === job.id
    && (version ? s.skillRefreshVersion === version : !s.skillRefreshVersion));
  const weaponScores = new Map(), elementScores = new Map();
  let weaponDependent = false;
  for (const skill of skills) {
    const f = skill.effect ?? {}, rules = f.rules ?? {};
    const weaponIds = asList(f.weapons?.length ? f.weapons : f.require_weapon);
    // Large generic weapon gates are not specializations.
    const restricted = weaponIds.length <= 4 ? weaponIds : [];
    const conditional = asList(rules.condition_damage).flatMap(r => asList(r.weapons));
    const weaponList = [...restricted, ...conditional,
      ...(rules.instrument ? ['instrument'] : [])]
      .map(id => id === 'none' ? 'unarmed' : id)
      .filter(id => id === 'unarmed' || data.weaponTypes?.has(id));
    add(weaponScores, weaponList);
    const chosen = asList(rules.choose_element);
    const explicit = chosen.length ? chosen : [...asList(skill.elements), ...asList(f.element)];
    const attack = attackKinds.has(skill.kind);
    if (attack && !explicit.some(id=>data.elements?.has(id)) && f.base === 'weapon') weaponDependent = true;
    const elements = [
      ...(attack ? explicit : []),
      ...asList(rules.enchant?.element),
      ...asList(rules.weapon_element_damage?.element),
      ...asList(rules.support_refresh?.elementDamage?.element),
      ...asList(rules.condition_damage).flatMap(r => asList(r.elements)),
    ].filter(id => data.elements?.has(id));
    add(elementScores, elements);
  }
  const weapons = rank(weaponScores).slice(0,3);
  // All fixed/selected elements are retained: a multi-element caster should not lose options.
  const elements = rank(elementScores);
  return { weapons, elements, weaponDependent, tactics: TACTICS[job.id] ?? job.role ?? '―' };
}
