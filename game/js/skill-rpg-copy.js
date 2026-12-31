// Player-facing text only. Never use these display bands in combat calculation.
// The four bands follow the scope-specific Lv1 design anchors:
// docs/design/active-skill-grand-rules-20261211.md (小/中/大/特大).
// For the UI, 小 is unmarked (普通) and 特大 is displayed as 極大.
const ATTACK_BANDS = {
  single: [1.2, 1.6, 2.2],
  two: [1.15, 1.55, 2.1],
  few: [1.1, 1.5, 2.05],
  all: [1.1, 1.45, 2],
};
const HEAL_BANDS = {
  single: [1, 1.6, 2.2],
  all: [0.85, 1.35, 1.8],
};
const ELEMENTS = { slash:'斬撃', pierce:'刺突', blunt:'打撃', fire:'炎', ice:'氷', thunder:'雷',
  wind:'風', earth:'土', water:'水', light:'光', dark:'闇', none:'無' };
const STATS = { STR:'力', DEX:'器用さ', MAG:'魔力', MND:'精神力', DEF:'防御力', RES:'魔法防御力',
  SPD:'素早さ', LUK:'運', HP:'HP', MP:'MP' };
const STAT_KEYS = Object.keys(STATS).filter(x => !['HP','MP'].includes(x)).join('|');
const STATS_RE = new RegExp('\\b(?:' + STAT_KEYS + ')\\b', 'g');
const STATUS = { poison:'毒', toxic:'猛毒', burn:'火傷', bleed:'出血', sleep:'睡眠', paralysis:'麻痺',
  freeze:'凍結', stun:'スタン', petrify:'石化', bind:'束縛', fear:'恐怖', silence:'沈黙',
  seal:'封印', blind:'暗闇', confusion:'混乱', charm:'魅了', taunt:'挑発', curse:'呪い',
  weaken:'弱体', doom:'死の宣告', mana_leak:'魔力漏出' };
const pct = n => Math.round(n * 1000) / 10 + '%';
const stat = key => STATS[key.toUpperCase()] ?? key;
const valueText = (data, ids) => [...new Set(ids)].map(id => data.elements?.get(id)?.name ?? ELEMENTS[id] ?? id).join('・');
const statusName = (data, id) => data.statusEffects?.get(id)?.name ?? STATUS[id] ?? id;
const keyOf = skill => skill.id.replace(/^V2-/, '');
function band(value, anchors) {
  if (!Number.isFinite(value)) return '';
  return value >= anchors[2] - 1e-9 ? '極大' : value >= anchors[1] - 1e-9 ? '大'
    : value >= anchors[0] - 1e-9 ? '中' : '';
}
export function attackPowerWord(effect) {
  const rules = effect.rules ?? {};
  const m = rules.jump?.m ?? effect.m;
  const total = Number.isFinite(m) ? m * (effect.hits?.length ? effect.hits.reduce((sum, n) => sum + n, 0) : 1) : NaN;
  const limit = effect.target_limit;
  const scope = effect.tgt === 'all' || effect.tgt === 'random'
    ? limit === 2 ? 'two' : limit > 2 && limit <= 4 ? 'few' : 'all' : 'single';
  return band(total, ATTACK_BANDS[scope]);
}
const powerPrefix = word => word ? word + '威力の' : '';
function attackTarget(e) {
  if (e.tgt === 'random') return 'ランダムな敵';
  if (e.target_limit && e.tgt === 'all') return '敵' + e.target_limit + '体まで';
  return e.tgt === 'all' ? '敵全体' : '敵1体';
}
function attackType(data, skill, effect) {
  const r = effect.rules ?? {};
  const choice = r.choose_element;
  if (choice?.length) return {type: '魔法', attribute: valueText(data, choice), choice: true,
    combined: r.sovereign?.combine};
  if (r.adaptive_enchant) return {type: '物理攻撃', attribute: '武器・付与属性'};
  const fixed = r.sea_fixed ?? r.industry?.elements ?? (r.jump?.element ? [r.jump.element] :
    effect.element ? [effect.element] : skill.elements ?? []);
  const attr = valueText(data, fixed);
  const base = effect.base ?? 'weapon';
  if (base === 'weapon' || r.jump) return {type: '物理攻撃', attribute: attr && attr !== '無' ? '武器・' + attr + '属性' : '武器属性'};
  if (base === 'mag') return {type: '魔法', attribute: (attr || '無') + '属性'};
  return {type:'物理攻撃', attribute: (attr || '無') + '属性'};
}
function attackSentence(data, skill, effect) {
  const {type, attribute, combined, choice} = attackType(data, skill, effect);
  const prefix = powerPrefix(attackPowerWord(effect));
  const next = effect.rules?.jump ? '跳躍し、次の行動機会に' : '';
  const hits = effect.hits?.length > 1 ? effect.hits.length + '連撃' : '';
  const random = effect.tgt === 'random' && effect.n > 1 ? effect.n + '回攻撃' : '';
  const extra = [attribute, hits || random].filter(Boolean).join('・');
  const body = choice ? attribute + 'から属性を選び、' + attackTarget(effect) + 'に' + prefix + '魔法。'
    : type === '魔法' ? attackTarget(effect) + 'に' + prefix + attribute + '魔法' + (hits ? '（' + hits + '）' : '') + '。'
    : attackTarget(effect) + 'に' + prefix + type + '（' + extra + '）。';
  return next + body
    + (combined ? '直前の攻撃魔法の属性と組み合わせる。' : '');
}

// Special mechanics are deliberately written individually rather than inferred from
// a damage coefficient. The common attack renderer below supplies status, penetration,
// and hit count from the effective skill at its current level.
const ATTACK_EXTRA = {
  
  'knight-A08':'直前に味方をかばっていると威力が上がる。',
  'knight-A03':'盾で攻撃する。',
  'monk-A03':'気功で攻撃する。',
  'monk-A09':'直前に別の武器技を使うと威力が上がる。',
  'monk-U01':'武器技の連携を重ねるほど威力が上がる。',
  'thief-A01':'まだ行動していない敵には威力が上がる。',
  'thief-A09':'敵の解除可能な強化を1つ、残り時間ごと奪う。',
  
  'hunter-A07':'罠で攻撃する。',
  'hunter-A08':'獣・鳥に強い。',
  'black_mage-A09':'麻痺中の敵には威力が上がる。',
  'white_mage-A08':'アンデッド・悪魔に強い。',
  'paladin-A09':'加護がある間は威力が上がる。',
  'berserker-A04':'怒気が1段階以上必要。すべて消費し、段階に応じて威力が上がる。',
  'samurai-A08':'構えを取っていると威力が上がる。',
  'samurai-U01':'攻めの構えで威力が上がり、受けの構えで味方全員への攻撃ダメージを減らす。',
  'dark_knight-A02':'与えたダメージの一部を吸収してHPを回復する。',
  'dark_knight-A05':'自分のHPが半分以下なら威力が上がる。',
  'dark_knight-U01':'与えたダメージの一部を吸収してHPを回復する。',
  'warrior_monk-A08':'直前に支援を行っていると威力が上がる。',
  'warrior_monk-A09':'HPの割合が最も低い味方1人を回復する。',
  'warrior_monk-U01':'味方全員にダメージを防ぐ障壁を張る。',
  'ninja-A03':'まだ行動していない敵には威力が上がる。',
  'ninja-A08':'分身があれば1回消費して追撃する。',
  'ninja-U01':'分身を2回分得る。',
  'dragoon-A05':'竜に強い。',
  'dragoon-A08':'竜に強い。',
  'dragoon-U01':'着地後、自分への攻撃ダメージを減らす。',
  'gladiator-A08':'標的には威力が上がる。',
  'gladiator-U01':'敵を標的にし、その敵への攻撃を強め、受けるダメージを減らす。',
  'assassin-A08':'状態異常中の敵には威力が上がる。',
  'assassin-U01':'状態異常または能力低下中の敵には威力が上がる。',
  'gunner-A09':'まだ行動していない敵には威力が上がる。',
  
  'elementalist-A08':'場を消費する。',
  'elementalist-U01':'場と同じ属性なら威力が上がり、味方全員の選んだ属性への耐性を上げる。',
  'dancer-A01':'攻撃の舞を舞う。',
  'dancer-A08':'攻撃の舞を舞う。',
  'ascetic-A08':'直前に自分を回復していると威力が上がる。',
  'bounty_hunter-A02':'標的には威力が上がる。',
  'bounty_hunter-A08':'標的または束縛中の敵には威力が上がる。',
  'bounty_hunter-U01':'標的には威力が上がる。',
  'necromancer-A01':'ダメージを与えると魂を1つ得る（最大3）。',
  'necromancer-A03':'与えたダメージの一部を吸収してHPを回復する。',
  'necromancer-A05':'魂があれば1つ使い、威力を上げる。',
  'necromancer-A09':'魂を1～3個消費し、使った数に応じて威力が上がる。',
  'necromancer-U01':'魂を最大3個使うほど威力が上がり、亡霊を召喚する。',
  'executioner-A07':'敵の残りHPが半分以下、さらに3割以下になると段階的に威力が上がる。',
  'executioner-A08':'敵を倒すと別の敵に追撃する。',
  'executioner-U01':'HPが3割以下の敵には威力が上がる。',
  'pirate-A01':'最初の巡に使うと威力が上がる。',
  'pirate-A08':'敵を倒した後に使うと威力が上がる。',
  'pirate-U01':'味方全員の武器攻撃を強める。',
  'spellblade-A04':'武器に付与した属性を使って攻撃する。',
  'spellblade-A05':'弱点を突いた属性のダメージが増える。',
  'spellblade-A07':'武器の属性付与を消費する。',
  'spellblade-U01':'武器に属性を付与していると威力が上がる。',
  'witch-A05':'使い魔の反応枠と残り回数を1回消費して攻撃する。',
  'witch-A09':'使い魔を消費する。',
  'onmyoji-A07':'直前と反対の属性なら威力が上がる。',
  'onmyoji-U01':'味方全員の能力低下を各1つ解除する。',
  'summoner-A03':'味方全員に障壁を張る。',
  'druid-A08':'獣化中は威力が上がる。',
  'druid-A09':'獣化中は恐怖も狙う。',
  'demon_lord-A05':'与えたダメージの一部を吸収してHPを回復する。',
  'beastmaster-A03':'相棒が攻撃する。相棒が必要。',
  'beastmaster-A04':'相棒が攻撃する。相棒が必要。',
  'beastmaster-A07':'相棒がいると追撃する。',
  'beastmaster-A09':'相棒が攻撃する。相棒が必要。',
  'beastmaster-U01':'相棒がいれば耐久を全回復し、さらに追撃する。',
  'puppeteer-A02':'展開した人形で攻撃する。',
  'puppeteer-A06':'展開した人形で攻撃する。',
  'jester-A08':'囮を消費する。',
  'gambler-A02':'賭けに成功すると威力が上がり、失敗すると下がる。',
  'gambler-A04':'賭けに成功すると威力が上がり、失敗すると下がる。',
  'gambler-A06':'大勝負に成功すると威力が大幅に上がるが、失敗すると下がる。',
  'gambler-A07':'直前の賭けに失敗していると威力が上がる。',
  'gambler-U01':'賭けに成功すると威力が大幅に上がり、失敗すると下がる。',
  'alchemist-U01':'使用した属性への敵の耐性低下を狙う。',
  'machinist-A02':'機械が攻撃する。機械が必要。',
  'machinist-A05':'機械の耐久も回復する。',
  'machinist-A06':'機械が攻撃する。機械が必要。',
  'machinist-A09':'機械を自爆させる。',
  'machinist-U01':'強化機械を展開し、すでに機械がいれば全修復する。しばらく機械の攻撃も強める。',
  'sage-A03':'直前と異なる属性なら威力が上がる。',
  'sage-U01':'直前と異なる属性なら威力が上がる。',
  'overlord-A03':'直前に味方が攻撃していると威力が上がる。',
  'overlord-A09':'自分の前回行動から味方が攻撃した回数に応じて威力が上がる（最大5回分）。',
  'overlord-U01':'味方全員の武器攻撃を強め、次の武器攻撃の防御貫通を高める。',
  'hero-A04':'瀕死の味方がいると威力が上がる。',
  'hero-A08':'HPが3割以下または戦闘不能の味方がいると威力が上がる。',
  'hero-U01':'味方全員を回復する。瀕死または戦闘不能の味方がいれば威力が上がる。',
  'sword_saint-A03':'まだ行動していない敵には威力が上がる。',
  'sword_saint-A09':'直前まで同じ武器技を続けた回数に応じて威力が上がる（最大3回分）。',
  'sword_saint-U01':'直前まで同じ武器技を続けた回数に応じて威力が上がる（最大3回分）。',
};

function attackCopy(data, skill, e) {
  const id = keyOf(skill);
  const r = e.rules ?? {};
  if (id === 'summoner-U01') return '召喚する属性を選び、炎なら敵全体に極大魔法、土なら味方全員に強力な障壁、水なら味方全員のHPを大きく回復する。';
  let result = attackSentence(data, skill, e);
  if (id === 'strategist-A04') result = '指定した味方1人に指示し、' + result;
  if (id === 'elementalist-A08') result = attackTarget(e) + 'に場の属性で' + powerPrefix(attackPowerWord(e)) + '魔法。';
  if (r.hp_cost) result = '最大HPの' + pct(r.hp_cost) + 'を消費し、' + result;
  if (e.defign) result += '敵の防御力の一部を無視する。';
  if (e.crt > 0) result += '会心が出やすい。';
  if (e.accuracy > 0) result += '命中しやすい。';
  const statuses = [e.st, ...(e.extra_st ?? [])].filter(Boolean);
  if (statuses.length) result += 'さらに' + statuses.map(([status]) => statusName(data, status)).join('・') + 'を狙う' + (e.status_turns ? '（' + e.status_turns + '行動）' : '') + '。';
  if (r.attack_self_buff?.values) result += '攻撃後、自分の' + Object.keys(r.attack_self_buff.values).map(k => k === 'eva' ? '回避率' : stat(k)).join('・') + 'を' + (r.attack_self_buff.turns ?? 3) + '行動の間上げる。';
  const after = r.attack_after;
  if (after?.debuff) result += '命中すると一定確率で対象の' + Object.keys(after.debuff).map(stat).join('・')
    + 'を' + (after.turns ?? 3) + '行動の間下げる。';
  if (r.cleanse_buffs) result += '敵の解除可能な強化を' + (r.cleanse_buffs.count ?? 1) + 'つ解除する。';
  if (id === 'hunter-A01' && !e.accuracy) result += '命中しやすい。';
  if (id === 'thief-A07' && !e.crt) result += '会心が出やすい。';
  return result + (ATTACK_EXTRA[id] ?? '');
}

// Keep the rules for special support/utility skills explicit. A few original master
// descriptions are just "係数1" or omit the protection/healing type entirely.
const SUPPORT_COPY = {
  'white_mage-A03':e => `味方1人の状態異常を${e.rules.cure_limit}種類治す。`,
  'white_mage-A11':e => `味方全員の状態異常をそれぞれ${e.rules.cure_limit}種類治す。`,
  'cook-A06':e => `自分の料理効果を通常${Math.floor(e.rules.garden.extend)}行動延長する。延長できる料理が必要。下ごしらえで延長が伸びる（上限あり）。`,
  'astrologer-A01': e => '次巡の開始時、敵1体に' + powerPrefix(attackPowerWord({m:e.rules?.horizon?.m})) + '無属性魔法を放つ予兆を残す。同じ技能の未発動予約は1件まで。',
  'astrologer-A09': e => '次巡の開始時、敵全体に' + powerPrefix(attackPowerWord({m:e.rules?.horizon?.m,tgt:'all'})) + '無属性魔法を放つ予兆を残す。同じ技能の未発動予約は1件まで。',
  'astrologer-A02':'味方1人に予兆を与え、その味方の次の行動開始時に障壁を張る。同じ技能・対象の未発動予約は1件まで。',
  'astrologer-A04':'味方1人に予兆を与え、その味方の次の行動開始時にHPを回復する。同じ技能・対象の未発動予約は1件まで。',
  'astrologer-A06':'指定した対象の未発動の予兆1件を、すぐに発動させる。',
  'astrologer-A07':'予兆の対象を変更する。',
  'astrologer-U01':'自分の予兆を各1件ずつ即座に発動。さらに次巡の自分の行動開始時に敵全体へ極大の無属性魔法を放ち、味方全員を回復する。',
  'beastmaster-A06':'相棒の耐久を回復する。',
  'merchant-A01':e => '味方1人のMPを最大MPの' + pct(e.rules.horizon.rate) + '回復する（遠征中のMP回復上限あり）。',
  'merchant-A02':e => '自分のMPを分け与え、味方1人の最大MPの' + pct(e.rules.horizon.rate) + 'まで回復する。実際に渡した分のMPも消費する。',
  'merchant-A05':'味方1人が次に使う技能の消費MPを減らす。固有の追加消費やMP譲渡には適用されない。',
  'merchant-A07':e => '味方全員のMPを最大MPの' + pct(e.rules.horizon.rate) + '回復する（遠征中のMP回復上限あり）。',
  'merchant-U01':'味方全員のMPを大きく回復する（遠征中のMP回復上限あり）。',
  'strategist-A03':'味方1人の次巡の行動順を早める。',
  'strategist-U01':'味方全員の次巡の行動順を大きく早め、次の自発行動の攻撃・回復を強める。',
  'paladin-A02':'味方1人にダメージを防ぐ加護を与える。',
  'paladin-A03':'味方1人に加護を与える。攻撃で加護が壊されると、同じ敵の1行動につき1回反撃する。',
  'paladin-A05':'味方1人の既存の加護を更新する。残りの加護と新しい加護のうち、強い方を残す。',
  'paladin-A07':'味方全員にダメージを防ぐ加護を与える。',
  'paladin-U01':'味方全員に強力な加護を与える。敵の攻撃で加護が壊されると、その味方のHPを回復する。',
  'samurai-A02':'受けの構えを取り、自分への攻撃ダメージを減らす。敵1行動につき1回反撃する。',
  'samurai-A05':'次に直接攻撃を受けたとき反撃する。',
  'gladiator-A03':'自分の回避率を上げる。回避すると敵1行動につき1回反撃する。',
  'gladiator-A09':'盾を装備中、次に直接攻撃を受けたとき反撃する。',
  'elementalist-A12':'味方全員に、選んだ属性のダメージを防ぐ障壁を張る。',
  'shrine_maiden-A04':'味方全員のHPを行動のたびに少しずつ回復する。',
  'shrine_maiden-A07':'味方全員に魔法攻撃を防ぐ障壁を張る。',
  'shrine_maiden-U01':'味方全員の状態異常・石化・死の宣告を治し、状態異常耐性を高める。さらにHPを3回に分けて回復する。',
  'dancer-A09':'直前に使った舞に応じて、味方全員の力・素早さ・回避率のいずれかを上げる。',
  'ascetic-A01':e => '自分のHPを最大HPの' + pct(e.rules.heal_frac) + '回復する。',
  'ascetic-U01':'自分のHPを大きく回復し、状態異常を治す。さらに気功の威力を大きく上げる。',
  
  'dragoon-A06':'次の跳躍攻撃の威力を大きく上げる。現在の装備で使える通常の跳躍技能のセットが必要。',
  'bounty_hunter-A01':'敵1体を標的にする。',
  'bounty_hunter-A05':'次の射撃の威力を大きく上げる。',
  'bounty_hunter-A07':'自分が追跡中の生存敵に対して、味方全員の命中率を上げる。',
  'necromancer-A02':'魂を1つ消費して、攻撃が強化された亡霊を召喚する。',
  'hexer-A01':'敵1体に呪印を付け、対象の次の3行動終了時に闇属性のダメージを与える。',
  'hexer-U01':'敵全体の力・魔力・防御力・魔法防御力を下げる。呪印を付け、行動終了時に闇属性ダメージを与える。',
  'druid-A01':'味方1人のHPを行動のたびに回復する。回復するたびに回復量が増える（最大3回分）。',
  'druid-A04':'味方1人にかかっている継続回復を強める。再びかけた場合は持続時間だけ延ばす。',
  'druid-A06':'味方1人のHPを行動のたびに少しずつ回復する。',
  'druid-A07':'獣化し、自分の防御力を上げる。',
  'druid-A10':'味方全員のHPを行動のたびに少しずつ回復する。',
  'druid-U01':'味方全員のHPを4回に分けて回復し、敵全体に束縛を狙う。',
  'cook-A01':'次の料理による支援効果を高める。',
  'cook-A05':'味方全員のHPを行動のたびに少しずつ回復する。',
  'cook-A09':'次巡の開始時に味方全員のHPを回復する。同じ技能の未発動予約は1件まで。',
  'cook-U01':'味方全員のHPを大きく回復し、力・防御力・魔法防御力を上げる。',
  'witch-A02':'使い魔を1体召喚する。自分が魔法で攻撃すると、使い魔が追撃する。',
  'witch-A07':'使い魔の力で味方1人に障壁を張る。使い魔が必要。',
  'witch-U01':'強化された使い魔を召喚し、魔法の威力と状態異常付与率を上げる。魔法攻撃後に使い魔が氷・闇属性で追撃する。',
  'summoner-A05':'味方全員に強力な障壁を張る。',
  'summoner-A06':'次の召喚の攻撃・回復・障壁の効果を強める。',
  'apothecary-A07':'味方1人のHPを行動のたびに少しずつ回復する。',
  'apothecary-A08':'味方1人のHPを大きく回復する。HPが3割以下の味方には回復量が増える。',
  'apothecary-A09':'次の回復量を増やし、治せる状態異常の数を1つ増やす。',
  'apothecary-A10':'敵1体に付いている毒・猛毒のダメージを増やす。同じ毒・猛毒の付与中は1回まで。',
  'apothecary-U01':'味方全員のHPを大きく回復し、状態異常を治す。さらに状態異常耐性を上げる。',
  'alchemist-A01':'次の複合属性魔法の威力を大きく上げる。',
  'alchemist-A06':'味方1人に選んだ属性のダメージを防ぐ障壁を張る。',
  'alchemist-A07':'次の複合魔法の属性の1つを炎・氷・雷・土から選ぶ。',
  'machinist-A01':'機械を1体展開する。毎巡、機械が敵を攻撃する。',
  'machinist-A04':'機械の攻撃力か耐久を強化する。',
  'machinist-A07':'耐久が減った機械・相棒・人形のいずれかを修復する。',
  'archaeologist-A01':'敵1体の属性弱点・耐性を調べる。',
  'archaeologist-A02':'指定した対象の状態異常耐性を調べる。',
  'archaeologist-A04':'味方1人に選んだ属性のダメージを防ぐ障壁を張る。',
  'archaeologist-A05':'分析した敵の種族に対する味方の攻撃を強める。',
  'archaeologist-U01':'敵の情報を明らかにし、味方全員の弱点属性へのダメージと種族特効を強める。',
  'puppeteer-A05':'展開中の人形の耐久を回復する。',
  'puppeteer-A08':'人形で味方全員にダメージを防ぐ障壁を張る。',
  'puppeteer-A09':'人形を攻撃型か防御型に切り替える。',
  'puppeteer-U01':'強化人形を展開する。すでに人形がいれば全修復し、攻撃を強め、護衛時に受けるダメージを減らす。',
  'jester-A07':'展開中の囮の耐久を回復する。',
  'jester-U01':'敵全体に暗闇・混乱を狙い、味方全員にダメージを防ぐ障壁を張る。',
  'gambler-A03':'次の賭けに失敗しても、攻撃の威力が落ちにくくなる。現在の装備で使える賭け技能のセットが必要。',
  'hero-A05':'味方全員にダメージを防ぐ障壁を張る。',
  'hero-A09':'味方1人に強力な障壁を張る。HPが3割以下の味方には効果が高まる。',
  'demon_lord-A03':'味方全員に魔法攻撃を防ぐ障壁を張る。',
  'demon_lord-U01':'魔王化して魔法の威力と魔力を大幅に上げる。代わりに魔法の消費MPが増える。',
  'sword_saint-A02':'次に直接攻撃を受けたとき反撃する。',
  'sword_saint-A04':'次の通常の武器攻撃を大幅に強める。それ以外の行動をすると効果が切れる。',
  'executioner-A03':'次の武器攻撃の会心率と威力を上げる。',
  'sage-A05':'味方1人に選んだ属性のダメージを防ぐ障壁を張る。',
  'sage-A07':'次の自発攻撃魔法の属性を、選んだ六元素の属性に変える。',
  'saint-A02':'味方1人に強力な障壁を張る。',
  'saint-A09':e => '戦闘不能の味方全員をHP' + pct(e.rules.sovereign.revive) + 'で蘇生する。',
  'saint-A07':e => '味方1人に護符を与え、致命傷を受けたときHP' + pct(e.rules.sovereign.ward) + 'で耐えさせる（1戦で共有する1回分）。',
  'saint-A08':'HPが3割以下の味方への回復量を増やす。',
  'gladiator-A01':'敵1体を標的にし、挑発して単体攻撃を自分へ向けさせる。',
  'assassin-A03':'次に状態異常中の敵を攻撃すると会心が出やすくなる。',
  'gunner-A06':'次の射撃の命中率・会心率を上げる。',
  'berserker-A03':'自分の力を大きく上げる代わりに、防御力が下がる。',
  'berserker-A05':'たまった怒気と解除可能な危険な強化効果を消す。',
  'berserker-U01':'自分の武器攻撃の威力と力を大幅に上げる。代わりに受けるダメージが増える。',
  'samurai-A01':'攻めの構えを取り、武器攻撃と会心率を上げる。',
  'samurai-A07':'次の攻撃の命中率を上げる。',
  'ninja-A01':(e) => '自分に分身を' + (e.rules.clones?.count ?? 1) + '回分付与する。',
  'ninja-A02':'次に受ける直接攻撃を分身1回分を使って回避する。',
  'dark_knight-A04':e => '最大HPの' + pct(e.rules.hp_cost ?? 0.08) + 'を消費し、自分への攻撃ダメージを減らす。',
  'ascetic-A05':'自分の状態異常を治す。',
  'ascetic-A09':'自分を毒状態にする代わりに、気功の威力を上げる。毒は耐性を無視するが治療できる。',
  'spellblade-A01':'自分の武器に炎属性を付与する。',
  'spellblade-A02':'自分の武器に氷属性を付与する。',
  'spellblade-A03':'自分の武器に雷属性を付与する。',
  'spellblade-A10':'自分の武器に水属性を付与する。',
  'elementalist-A01':'風の場を作り、戦場の風属性ダメージと味方の風属性耐性を上げる。',
  'elementalist-A02':'土の場を作り、戦場の土属性ダメージと味方の土属性耐性を上げる。',
  'elementalist-A03':'水の場を作り、戦場の水属性ダメージと味方の水属性耐性を上げる。',
  'shrine_maiden-A02':e => '味方1人の状態異常を' + e.rules.support_refresh.count + '種類治し、水属性耐性を上げる。',
  'shrine_maiden-A06':e => '味方全員の状態異常をそれぞれ' + e.rules.support_refresh.count + '種類治す。',
  'shrine_maiden-A10':'味方1人が受ける次の状態異常を2回まで防ぐ。',
  'shrine_maiden-A12':'味方1人の死の宣告を解除する。',
  'dancer-U01':'味方全員の素早さ・回避率・攻撃の威力を上げる。',
  'apothecary-A02':'味方1人の毒・猛毒を治す。',
  'apothecary-A03':e => '味方1人の行動を妨げる状態異常を' + e.rules.arcana_cure.limit + '種類治す。',
  'beastmaster-A01':'相棒を1体呼び出す。',
  'beastmaster-A05':'相棒が指定した味方1人への単体攻撃を肩代わりする（敵1行動につき1回）。',
  'machinist-A03':'機械が指定した味方1人への単体攻撃を肩代わりする（敵1行動につき1回）。',
  'machinist-A08':'機械の耐久を消費し、機械の攻撃を強める。',
  'puppeteer-A01':'人形を1体展開する。',
  'puppeteer-A03':'人形が受けるダメージと攻撃の威力を下げる。',
  'puppeteer-A04':'人形が指定した味方1人への単体攻撃を肩代わりする（敵1行動につき1回）。',
  'jester-A01':'囮を1体展開する。',
  'jester-A03':'囮が守る味方を変更する。',
  'hero-A02':'指定した味方1人への単体攻撃をかばう（敵1行動につき1回）。',
  'demon_lord-A06':'敵1体に恐怖と死の宣告を狙う。それぞれ別々に成功を判定する。',
  'demon_lord-A07':'魔法の威力を上げる代わりに、消費MPが増える。',
  'saint-A04':'味方1人の状態異常を治す。',
  'saint-U01':'戦闘不能の味方全員をHP半分で蘇生し、生存している味方のHPを大きく回復する。さらに味方全員が致命傷を1回だけHP1で耐える。',
};

// Some passives have conditions encoded in their rule rather than in the raw
// design note. Spell them out here so "自分・効果対象。ダメージ+25%" is never shown.
const PASSIVE_COPY = {
  'bard-P01':e => `自分の歌の強化を${e.rules.song_extend}巡延長し、継続回復の歌は回復回数を${e.rules.song_extend}回増やす。`,
  'warrior-P01':e => `武器攻撃技能の消費MPを${pct(e.rules.mp_save[0].rate)}減らす。`,
  'white_mage-P05':e => `HP回復技能の消費MPを${pct(e.rules.mp_save[0].rate)}減らす。治療・蘇生は対象外。`,
  'astrologer-P01':'戦闘の最初の行動順が早くなる。',
  'astrologer-P05':'予兆が発動を待っている間、受ける攻撃ダメージを減らす。',
  'astrologer-P06':'力をためている敵への攻撃が強くなる。',
  'beastmaster-P06':'相棒がいる間、通常攻撃に相棒の追撃が加わる。',
  'beastmaster-P07':'複数の敵を攻撃する武器技の威力が上がる。',
  'gladiator-P01':'標的への攻撃が強くなり、標的から受けるダメージを減らす。',
  'gladiator-P04':'標的以外の敵から受ける攻撃ダメージを減らす。',
  'assassin-P01':'状態異常中の敵への攻撃が強くなる。',
  'assassin-P03':'まだ行動していない敵への会心が出やすくなる。',
  'assassin-P04':'毒・出血中の敵への攻撃が強くなる。',
  'assassin-P06':'毒・猛毒中の敵への攻撃が強くなる。',
  'gunner-P04':'射撃で敵の防御力を貫きやすくなる。',
  'gunner-P05':'まだ行動していない敵への射撃が強くなる。',
  'strategist-P06':'まだ行動していない味方への号令が強くなる。',
  'elementalist-P01':'場と同じ属性で攻撃すると、その属性の威力が上がる。',
  'shrine_maiden-P01':'状態異常を治すと、対象のHPも回復する。',
  'shrine_maiden-P04':'戦闘開始時、自分の状態異常耐性がしばらく上がる。',
  'dancer-P03':'異なる舞を続けると、舞の効果が高まる。',
  'ascetic-P01':'気功と自己回復を交互に行うと、威力・回復量が上がる。',
  'ascetic-P03':'自分が状態異常中、受ける攻撃ダメージを減らす。',
  'ascetic-P04':'自己回復の効果が高まる。',
  'ascetic-P05':'自分のHPが半分以下の間、気功の威力が上がる。',
  'ascetic-P08':'自分が毒・猛毒・火傷・出血中、気功の威力が上がる。',
  'bounty_hunter-P01':'標的への命中率が上がる。',
  'bounty_hunter-P03':'標的への攻撃が強くなる。',
  'bounty_hunter-P04':'標的から受ける攻撃ダメージを減らす。',
  'bounty_hunter-P05':'束縛を付与しやすくなり、束縛中の敵への攻撃も強くなる。',
  'necromancer-P01':'敵を倒すと魂を1つ得る（最大3、1行動に1回）。',
  'necromancer-P06':'敵を倒すと自分のMPが回復する。',
  'alchemist-P03':'準備を経た魔法の威力が上がる。',
  'alchemist-P04':'魔法を使うとMPが一部戻る（支払ったMPまで）。',
  'machinist-P04':'機械による追撃が強くなる。',
  'archaeologist-P04':'分析した敵から受ける攻撃ダメージを減らす。',
  'archaeologist-P05':'知識を活かした攻撃・支援の効果が高まる。',
  'sage-P04':'直前に使った攻撃魔法の属性に対する耐性が上がる。',
  'sage-P05':'MPを払って魔法を使うと、一部のMPが戻る（支払ったMPまで）。',
  'sage-P06':'直前と異なる属性の魔法を使うと威力が上がる。',
  'sage-P07':'魔法用の武器で通常攻撃に正解してダメージを与えると、MPを追加回復する。',
  'sage-P08':'単一属性の魔法の威力が下がる代わりに、複合属性の魔法が強くなる。',
  'dark_knight-P07':'通常攻撃で与えたHPダメージの一部を吸収する。',
  'beastmaster-P05':'相棒の攻撃で恐怖を狙う。',
  'shrine_maiden-P06':'自分が与えた予防効果で状態異常を防ぐたび、その味方のHPを回復する。',
  'gunner-P07':'通常攻撃で麻痺を狙う。',
  'necromancer-P03':'闇属性耐性と状態異常耐性が上がる。',
  'puppeteer-P06':'人形が瀕死の味方への攻撃を肩代わりする（1巡2回まで）。',
  'witch-P07':'直接魔法攻撃の威力が下がる代わりに、状態異常を付与しやすくなる。',
  'paladin-P01':'自分の加護が敵の攻撃で壊されるたび、守っていた味方のHPを回復する。',
  'merchant-P03':'MP補給技能の消費MPが減る。',
  'merchant-P04':e=>`自分のMPが最大値の30%以下のとき、奥義以外の消費MPが${pct(e.rules.horizon_low_mp_save)}減る。`,
  'merchant-P05':'味方全員の消費MPが減る（同じ効果は最大値のみ有効）。',
  'merchant-P06':'攻撃・回復・支援の効果が下がる代わりに消費MPが減る。',
  'overlord-P03':'味方全員への物理ダメージを減らす（同じ効果は最大値のみ有効）。',
  'overlord-P04':'敵を倒すと、味方全員の武器攻撃が次の1行動まで強くなる。',
  'overlord-P06':'味方全員の武器攻撃が強くなる（同じ効果は最大値のみ有効）。',
  'puppeteer-P03':'人形が受ける物理ダメージを減らす。',
  'demon_lord-P03':'自分への魔法ダメージを減らす。',
  'strategist-P05':'戦闘の最初の行動順が早くなる。',
  'cook-P06':e=>{
    const { mealTurns, openingSpeed } = e.rules.garden_passive;
    return `最初の巡の行動順を決める素早さが${pct(-openingSpeed)}下がる代わりに、料理効果が単独で${Math.floor(mealTurns)}行動長く続く。延長補正は合算後に端数を切り捨てる。`;
  },
  'saint-P03':'戦闘不能の味方がいる間、回復量が増える。',
  'overlord-P02':'直前に味方が攻撃していると、次の武器攻撃が強くなる。',
  'overlord-P05':'味方の通常攻撃・武器技に合わせて追撃する（1巡に1回まで）。',
  'hexer-P06':'直接攻撃の威力が下がる代わりに、能力低下の効果が高まる。',
  'druid-P03':'獣化中、受ける攻撃ダメージを減らす。',
  'druid-P05':'獣化中の攻撃が強くなる。',
  'druid-P06':'継続回復の対象が受ける攻撃ダメージを次の1行動まで減らす。',
  'cook-P04':'下ごしらえをした料理の支援効果が高まる。',
  'cook-P05':'HPが4分の3以上の間、受ける攻撃ダメージを減らす。',
  'jester-P05':'妨害技を使うと、次の1行動まで自分の回避率が上がる。',
  'gambler-P03':'賭けに失敗するとMPが回復する。',
  'gambler-P05':'賭けに成功すると、次の攻撃が強くなる。',
  'dark_knight-P06':'最大HPの5%を消費し、武器攻撃の威力を上げる。',
  'warrior_monk-P01':'攻撃と回復を交互に行うと、威力・回復量が上がる。',
  'warrior_monk-P03':'回復に成功すると、次の1行動まで自分への攻撃ダメージを減らす。',
  'warrior_monk-P05':'直前に支援を行っていると、武器攻撃が強くなる。',
  'ninja-P04':'分身がある間、受ける攻撃ダメージを減らす。',
  'ninja-P05':'まだ行動していない敵への攻撃に追撃が加わる。',
  'dragoon-P01':'跳躍攻撃から着地すると、自分のHPを回復する。',
  'dragoon-P03':'竜から受ける攻撃ダメージを減らす。',
  'dragoon-P05':'跳躍攻撃の威力が上がる。',
  'executioner-P01':'HPが3割以下の敵への攻撃が強くなる。',
  'executioner-P03':'出血中の敵への攻撃が強くなる。',
  'executioner-P04':'敵を倒すと、次の攻撃が強くなる。',
  'executioner-P06':'出血中の敵への攻撃に追撃が加わる。',
  'pirate-P01':'敵を倒すと、自分の力がしばらく上がる。',
  'pirate-P03':'最初の巡の攻撃が強くなる。',
  'pirate-P05':'味方が敵を倒すと、次の攻撃が強くなる。',
  'spellblade-P01':'武器に属性が付与されている間、武器攻撃が強くなる。',
  'spellblade-P06':'付与した属性と一致する属性のダメージが増える。',
  'witch-P04':'使い魔がいる間、受ける攻撃ダメージを減らす。',
  'onmyoji-P01':'光・闇を切り替えて魔法を使うと威力が上がる。',
  'summoner-P04':'召喚後、次の1行動まで受ける攻撃ダメージを減らす。',
  'summoner-P05':'消費MPの基本値が26以上の召喚攻撃が強くなる。',
  'summoner-P06':'召喚の威力と支援効果が上がる代わりに、消費MPが増える。追加分は軽減できない。',
  'apothecary-P01':'治療に成功すると、次の行動まで自分の素早さが上がる。',
  'apothecary-P03':'HPが3割以下の味方への回復量が増える。',
  'hero-P01':'最初の巡の攻撃が強くなる。',
  'hero-P03':'味方の護衛に成功すると、次の武器攻撃が強くなる。',
  'hero-P05':'戦闘不能の味方がいると、攻撃が強くなる。',
  'hero-P06':'HPが3割以下の味方がいると、攻撃が強くなる。',
  'demon_lord-P04':'基本消費MPが18以上の攻撃魔法が強くなる。',
  'demon_lord-P06':'MPを消費して使う通常の攻撃魔法が強くなる代わりに消費MPが増える。追加分は軽減できない。',
  'sword_saint-P01':'同じ武器技を連続して使うたびに威力が上がる（最大3回分）。',
  'sword_saint-P03':'同じ武器技を続けて使うと消費MPが減る。',
  'sword_saint-P05':'同じ武器技を続けて使うと、次の1行動まで受ける攻撃ダメージを減らす。',
  'sword_saint-P06':'二刀流での武器攻撃が強くなる。',
  'sword_saint-P07':'通常攻撃が強くなる代わりに、武器のアクティブスキルの威力が下がる。',
  'paladin-P04':'戦闘開始時、自分に最大HPに応じた障壁を張る。',
  'berserker-P03':'両手武器による単発攻撃が強くなる。',
  'berserker-P04':'攻撃を受けると、次の武器攻撃が強くなる。',
  'samurai-P01':'構えを切り替えると次の攻撃が強くなる。',
  'samurai-P04':'受けの構えでの反撃が強くなる。',
};

// Keep exact counts/costs/thresholds, but render notation as sentences. Rates are
// retained for non-damage mechanics when the master provides them, rather than
// replacing every number with a vague "強い".
export function rpgPlainText(raw) {
  let text = String(raw ?? '')
    .replace(/EX\s*100(?:を消費して|で)[、。]?/g, '')
    .replace(/(?:自身・効果対象|味方全体／条件|なし（有効な対象が必要）|効果欄の条件を満たす|自発行動履歴|追加効果なし)。/g, '')
    .replace(/試遊では[、]?/g, '')
    .replace(/（現行99表現に対応）|（行動順は遡及しない）|（選択範囲要検証）/g, '')
    .replace(/(?:無|風|土|水|光|闇|炎|氷|雷)部分。/g, '')
    .replace(STATS_RE, v => STATS[v])
    .replace(/個別対象単体/g, '指定した対象1体').replace(/個別対象全体/g, '対象全体')
    .replace(/敵単体/g, '敵1体').replace(/味方単体/g, '味方1人')
    .replace(/敵最大(\d+)体/g, '敵$1体まで').replace(/味方全体/g, '味方全員')
    .replace(/自身/g, '自分').replace(/直接被害/g, '受ける直接攻撃のダメージ')
    .replace(/物理被害/g, '受ける物理ダメージ').replace(/魔法被害/g, '受ける魔法ダメージ')
    .replace(/被害/g, 'ダメージ').replace(/全異常/g, '全状態異常')
    .replace(/一般異常/g, '状態異常').replace(/異常耐性/g, '状態異常耐性')
    .replace(/状態状態異常/g, '状態異常').replace(/異常付与率/g, '状態異常付与率')
    .replace(/状態状態異常/g, '状態異常').replace(/異常予防/g, '状態異常予防').replace(/状態状態異常/g, '状態異常')
    .replace(/敵バフ/g, '敵の強化').replace(/デバフ/g, '能力低下').replace(/バフ/g, '強化')
    .replace(/(?:基礎付与率|基礎成功率)/g, '基本成功率')
    .replace(/(\d+)対象行動/g, '$1行動').replace(/(\d+)重/g, '$1段階')
    .replace(/(\d+(?:\.\d+)?)pt/g, '$1ポイント')
    .replace(/(?:発動|付与|行動)巡＋/g, '発動した巡とその後')
    .replace(/(\d+(?:\.\d+)?)倍(追撃|反撃)/g, '$2')
    .replace(/(?:係数|基礎倍率|倍率)\s*\d+(?:\.\d+)?(?:倍)?。?/g, '')
    .replace(/(敵(?:1体|全体|\d+体まで))。([^。＋・、()（）]+?)各?低下(\d+(?:\.\d+)?%|\d+(?:\.\d+)?ポイント)/g, '$1の$2を$3下げる')
    .replace(/(敵(?:1体|全体|\d+体まで))。([^。＋・、()（）]+)（基本成功率(\d+(?:\.\d+)?)%）/g,
      '$1に$2を狙う（基本成功率$3%）')
    .replace(/(敵(?:1体|全体|\d+体まで))。([^。]+?)各?低下(\d+(?:\.\d+)?%|\d+(?:\.\d+)?ポイント)/g,
      '$1の$2を$3下げる')
    .replace(/(味方(?:1人|全員)|自分)。(?=[^。]+[+-]\d)/g, '$1の')
    .replace(/([\p{L}・]+?)各?\+(\d+(?:\.\d+)?(?:%|ポイント|行動|回))/gu, '$1が$2上がる')
    .replace(/([\p{L}・]+?)各?-(\d+(?:\.\d+)?(?:%|ポイント))/gu, '$1が$2下がる')
    .replace(/([\p{L}・]+?)(?:の)?固有威力×\d+(?:\.\d+)?/gu, '$1の威力を上げる')
    .replace(/([\p{L}・]+?)特効が/gu, '$1へのダメージが')
    .replace(/属性部分が/g, '属性ダメージが').replace(/魔法部分が/g, '魔法の該当属性のダメージが')
    .replace(/(?<!最大|消費)MPが(\d+(?:\.\d+)?%)下がる/g, 'の消費MPが$1減る')
    .replace(/(?<!最大|消費)MPが(\d+(?:\.\d+)?%)上がる/g, 'の消費MPが$1増える')
    .replace(/MP消費が(\d+(?:\.\d+)?%)下がる/g, '消費MPが$1減る')
    .replace(/消費MPが(\d+(?:\.\d+)?%)下がる/g, '消費MPが$1減る')
    .replace(/(ダメージ)が(\d+(?:\.\d+)?%)下がる/g, '$1が$2減る')
    .replace(/(ダメージ|回復量)が(\d+(?:\.\d+)?%)上がる/g, '$1が$2増える')
    .replace(/持続が(\d+)行動上がる/g, '持続時間が$1行動延びる')
    .replace(/回数が(\d+)回上がる/g, '回数が$1回増える')
    .replace(/二刀流解放/g, 'で二刀流ができるようになる')
    .replace(/（基本成功率([^）]+)）（([^）]+)）/g, '（基本成功率$1、$2）')
    .replace(/ボス完全無効/g, 'ボスには無効')
    .replace(/命中が/g, '命中率が').replace(/回避が/g, '回避率が').replace(/会心が(\d)/g, '会心率が$1')
    .replace(/命中・会心が/g, '命中率・会心率が').replace(/命中・回避が/g, '命中率・回避率が')
    .replace(/(攻撃|魔法)が(\d+(?:\.\d+)?%)上がる/g, '$1の威力が$2上がる')
    .replace(/(攻撃|魔法)が(\d+(?:\.\d+)?%)下がる/g, '$1の威力が$2下がる')
    .replace(/(味方全員|味方1人|自分)の受ける/g, '$1が受ける')
    .replace(/味方全員の全体/g, '味方全員の').replace(/次攻撃/g, '次の攻撃')
    .replace(/。\s*。+/g, '。').replace(/^。+/, '');
  return text || '効果なし。';
}
function rawTurns(description) {
  const match = /(?:（|・)(\d+)(?:対象)?行動(?=[、）。]|$)/u.exec(description)
    ?? /（(\d+)行動(?=[、）])/u.exec(description);
  return match ? Number(match[1]) : null;
}
function withDuration(description, original) {
  const turns = rawTurns(original);
  return turns && !description.includes(turns + '行動') && !description.includes('回に分け')
    ? description + turns + '行動の間有効。' : description;
}
function healingCopy(skill, effect) {
  const id = keyOf(skill), rules = effect.rules ?? {};
  const all = skill.kind === 'heal_all';
  const who = all ? '味方全員' : effect.tgt === 'self' ? '自分' : '味方1人';
  const frac = rules.heal_frac;
  let text;
  if (frac != null) text = who + 'のHPを最大HPの' + pct(frac) + '回復する。';
  else {
    const m = effect.m ?? rules.garden?.heal ?? rules.legendFirst?.heal;
    if (!Number.isFinite(m)) return null;
    const strength = band(m, HEAL_BANDS[all ? 'all' : 'single']);
    text = who + 'のHPを' + (strength === '極大' ? '大幅に' : strength === '大' ? '大きく' : '') + '回復する。';
  }
  if (id === 'white_mage-U01') text += 'さらに行動のたびにHPを少しずつ回復する（' + (rules.regen?.turns ?? 3) + '回）。';
  if (id === 'paladin-A08') text += 'さらに受ける攻撃ダメージを減らす。';
  if (id === 'dancer-A04') text += '守りの舞として扱う。';
  return text;
}
function reviveCopy(skill, effect) {
  const r = effect.rules ?? {};
  const rate = r.sovereign?.revive ?? r.legendFirst?.revive ?? effect.frac ?? effect.rate;
  if (!Number.isFinite(rate)) return null;
  return '戦闘不能の味方' + (r.sovereign?.target === 'party' ? '全員' : '1人') + 'をHP' + pct(rate) + 'で蘇生する。';
}

/** Use resolved master data, not the stale design coefficient in the description string. */
export function describeRefreshedSkill(data, skill, level) {
  if (!skill.skillRefreshVersion && !skill.id?.startsWith('V2-')) return null;
  // Most callers pass effectiveSkill; resolve level overrides for callers passing a master directly.
  const base = skill.effect ?? {};
  const e = level > 1 && skill.level == null && base.levels?.[level - 2]?.effect
    ? { ...base, ...base.levels[level - 2].effect } : base;
  const raw = e.description ?? '';
  const id = keyOf(skill);
  if (skill.kind === 'attack' || skill.kind === 'jump') return withDuration(attackCopy(data, skill, e), raw);
  const custom = (skill.kind === 'passive' ? PASSIVE_COPY : SUPPORT_COPY)[id];
  if (custom || skill.kind === 'passive') {
    const text = custom ? withDuration(typeof custom === 'function' ? custom(e) : custom, raw) : rpgPlainText(raw);
    return text + (e.mod?.mp && !text.includes('最大MP') ? `最大MPが${pct(e.mod.mp)}上がる。` : '');
  }
  if (skill.kind === 'heal' || skill.kind === 'heal_all') {
    const text = healingCopy(skill, e);
    if (text) return withDuration(text, raw);
  }
  if (skill.kind === 'revive') {
    const text = reviveCopy(skill, e);
    if (text) return text;
  }
  const r = e.rules ?? {};
  const condition = r.sea_first_round ? '初巡のみ使用可能。'
    : r.support_refresh?.previousDance ? '直前に自分が舞を使ったときのみ使用可能。'
    : r.stagecraft?.lure ? '囮の展開が必要。' : '';
  return raw ? condition + rpgPlainText(raw) : null;
}

// The authored F2 detail was often a maximum-level design note. When it
// contains exact numbers, substitute the resolved runtime coefficients instead
// of implying that the maximum effect applies as soon as the skill is learned.
export function describeF2Detail(skill, authored) {
  const e = skill.effect ?? {}, r = e.rules ?? {}, v = r.expansion;
  // A caller with an unresolved master lacks the final F2 coefficients; the
  // normal UI passes effectiveSkill, so do not guess any numbers in that case.
  if (!e.f2) return authored;
  const n = x => String(Number(x.toFixed(6)));
  const percent = x => n(x * 100) + '%';
  const replace = (from, to) => authored.replace(from, to);
  switch (skill.id) {
    case 'V2-knight-P90': return replace('次に自分が受ける直接攻撃を20%', '次に自分が受ける直接攻撃を' + percent(v));
    case 'V2-thief-A90': return replace('命中＋12pt', '命中＋' + v + 'pt');
    case 'V2-white_mage-A90': return replace('最大段階の合計2.80倍を先に選んだ人へ1.68倍、次へ1.12倍',
      '合計' + n(v) + '倍を先に選んだ人へ' + n(v * .6) + '倍、次へ' + n(v * .4) + '倍');
    case 'V2-bard-P90': return replace('消費MPを25%', '消費MPを' + percent(v));
    case 'V2-paladin-A90': return replace('0.90倍の加護', n(v) + '倍の加護');
    case 'V2-berserker-A90': return replace('調整案の威力2.70倍', '威力' + n(e.m) + '倍');
    case 'V2-samurai-A90': return replace('1.65倍の単体斬撃', n(e.m) + '倍の単体斬撃');
    case 'V2-gladiator-A90': return replace('指名相手へ1.80倍', '指名相手へ' + n(e.m) + '倍');
    case 'V2-warrior_monk-P90': return replace('各最大HPの4%', '各最大HPの' + percent(v));
    case 'V2-ascetic-A90': return replace('二段目以降の被害を60%', '二段目以降の被害を' + percent(v));
    case 'V2-executioner-P90': return replace('防御無視＋20pt', '防御無視＋' + n(v * 100) + 'pt');
    case 'V2-assassin-A90': return authored.replace('単体刺突1.80倍', '単体刺突' + n(e.m) + '倍')
      .replace('2.10倍に置き換え', n(r.sleepPower) + '倍に置き換え');
    case 'V2-pirate-P90': return replace('消費MPを25%', '消費MPを' + percent(v));
    case 'V2-spellblade-A90': return authored.replaceAll('1.20倍', n(e.m / 2) + '倍');
    case 'V2-onmyoji-A90': return replace('各基礎50%', '各基礎' + percent(v));
    case 'V2-puppeteer-A90': return replace('無属性2.85倍', '無属性' + n(e.m) + '倍');
    case 'V2-dancer-A90': return authored.replaceAll('＋30%', '＋' + percent(v));
    case 'V2-gambler-P90': return replace('成功時の倍率を1.25倍', '成功時の倍率を' + n(v) + '倍');
    case 'V2-apothecary-A90': return replace('次回相当の70%', '次回相当の' + percent(v));
    case 'V2-machinist-A90': return replace('打撃1.05倍を三発', '打撃' + n(e.m * e.hits[0]) + '倍を三発');
    case 'V2-demon_lord-A90': return authored.replace('1.50倍に換算した', '基本威力' + n(e.m) + '倍に、換算した')
      .replace('上限2.40倍', '上限' + n(e.m + .03 * 30) + '倍');
    case 'V2-sword_saint-A90': return authored.replace('二段階で3.60倍、三段階で4.20倍', '二段階で' + n(e.m) + '倍、三段階で' + n(r.thirdPower) + '倍');
    case 'V2-sage-A90': return replace('敵単体に1.35倍', '敵単体に' + n(e.m) + '倍');
    case 'V2-saint-A90': return authored.replace('MP16を予約時に支払う', '予約時にMPを支払う（基本MP' + skill.mp + '）')
      .replace('HP85%で蘇生', 'HP' + percent(v) + 'で蘇生');
    case 'V2-overlord-P90': return replace('最大HP8%の障壁', '最大HP' + percent(v) + 'の障壁');
    case 'V2-sword_saint-A02': return replace('剣・刀なら威力100%、ほかは90%',
      '剣・刀なら威力' + percent(r.legendFirst.counter) + '、ほかは' + percent(r.legendFirst.counter * .9));
    case 'V2-dancer-A03': return replace('基本成功率30%', '基本成功率' + percent(e.st[1]));
    case 'V2-monk-A06': return replace('直前が別の武器技なら、成功時に素早さも下げる。',
      '直前の別の武器技と同じ敵なら成功時に素早さも下げ、別の敵なら命中率が上がる。');
    default: return authored;
  }
}
