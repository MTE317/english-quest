import { playerSupport, skillFullRounds } from '../player-support-rules.js?v=player-support-1';
import { skillCureStatuses } from '../skill-cure-targets.js';

// 基本性能とは別に、戦闘処理で個別に判定する条件・上限・例外を示す。
const notes = {
  'knight-P90':'最後の反撃先から次巡末までに受ける直接攻撃1回。反撃の威力は20%低下。',
  'monk-P90':'連携の装着が必要。連携中に武器技で撃破すると、次の通常攻撃で段階を保持する。',
  'thief-A90':'未行動の敵が対象。同じ巡に別の仲間が使う単体武器技の初段に限る。',
  'white_mage-A90':'先に選んだ仲間に60%、次の仲間に40%を配分する。余剰分は移せない。',
  'bard-P90':'終曲の直後に、終了した曲と異なる歌を新しく始めた場合のみ。',
  'paladin-A90':'加護は3行動。破壊した敵から次巡末までに受ける次の直接攻撃を30%軽減する。',
  'dark_knight-P90':'次の自分の行動開始まで。直接攻撃の軽減は1回、回復低下は継続する。',
  'berserker-A90':'怒気2以上が必要。正答時に半分を切り上げて消費し、1段階につき威力＋34%。',
  'samurai-A90':'攻めの構えが必要。攻撃後は受けの構えに3行動移行し、最初の軽減率は15%。',
  'gladiator-A90':'指名中の相手が必要。前巡に直接傷つけられた別の敵を副対象にできる。',
  'warrior_monk-P90':'結界の祈りか合掌の備えを異なる仲間に続けた直後、槍を装備して単体武器技を当てる。',
  'ascetic-A90':'次の自分の行動までの最初の直接攻撃が対象。単発でも効果を消費する。',
  'executioner-P90':'同じ巡に仲間が仕留めた場合、次巡末までに別の敵を狙う単体物理技の初段に適用。',
  'assassin-A90':'睡眠中は防御を40%無視する。HPダメージを与えると睡眠が解除される。',
  'pirate-P90':'次巡末まで、1巡1回。次の仲間が攻撃技を選ばなければ失効する。',
  'spellblade-A90':'紋が必要。初段は紋属性、次は紋を解いて武器の属性で攻撃する。',
  'onmyoji-A90':'先に選んだ敵に封印、次の敵に沈黙を試みる。異なる敵2体が必要。',
  'shrine_maiden-A90':'未行動の味方を2人まで指定し、各人の異常を1件ずつ解除する。',
  'druid-A90':'自分が付与した継続回復を最大2回分消費する。余剰分は戻らない。',
  'astrologer-P90':'予兆を置く時に指定。発動時に切替先の予約があると元の効果を維持する。',
  'puppeteer-A90':'攻撃型の人形の最大耐久の25%を使う。残り耐久が1未満なら使えない。',
  'dancer-A90':'先に選んだ仲間の防御力、次の仲間の力を、それぞれの次の行動終了まで高める。',
  'strategist-A90':'味方全体で1巡1回。自分と予約のある仲間は選べない。',
  'gambler-P90':'通常の賭けに負けた直後に別の賭けを選択。失敗時に追加MP6。保険と併用不可。',
  'apothecary-A90':'通常毒の残り1回分を使う。猛毒と、今巡の継続被害上限に達した敵は対象外。',
  'alchemist-P90':'混合反応・試薬噴射の軽減側からもう一方に15ポイント移す。安定反応と併用不可。',
  'machinist-A90':'作業機の最大耐久の25%を支払う。砲撃の途中で対象を変更しない。',
  'demon_lord-A90':'直前の攻撃魔法で消費した基本MP1につき威力＋0.03倍。参照上限は30。',
  'sword_saint-A90':'同じ武器技を2回以上続けた後、反復を消費する。',
  'sage-A90':'六元素の基礎か転じる術の直後。仲間の次の付与対応武器技の30%を同じ属性にする。',
  'saint-A90':'次巡の行動順を決める前に蘇生する。同じ対象への重複予約はできない。',
  'overlord-P90':'他の仲間3人以上の攻撃後に単体武器技を当てる。味方全体で1巡1回。',
  'shrine_maiden-A91':'対象は1〜4体。選んだ敵だけを攻撃する。',
  'monk-A92':'凍結中の敵へのダメージを強化する。HPを削った後は通常どおり凍結解除。',
  'druid-A09':'魔力低下は獣化中の命中・ダメージ時のみ。',
  'hunter-P03':'弓を装備して使用する武器技が対象。',
  'bounty_hunter-A08':'自分の追跡札の対象に威力上昇。',
  'pirate-A04':'選んだ敵最大4体。初巡の弱体基本成功率は90%。',
  'dragoon-A02':'最大強化で合図待ちを選択可能。着地前の仲間の刺突で威力と防御無視率が上がる。',
  'warrior-A07': '防御力上昇中の敵には防御無視率がさらに15ポイント上がる。',
  'knight-A04': '物理攻撃に対して敵の1行動につき1回まで反撃する。通常攻撃を選んだときだけ発動する効果は対象外。',
  'knight-A08': '護衛中と護衛直後の両方に当てはまる場合は、高い方の威力を使う。',
  'knight-P05': '敵の攻撃による致命傷に対して戦闘中1回まで。',
  'monk-A05': '回避後の強化は次の武器技1回分。',
  'monk-A06': '直前の別の武器技と同じ敵には弱体成功時に素早さも10%下げる。別の敵では素早さ低下の代わりに命中＋10ポイント。',
  'monk-P09': '自分で選んだ通常攻撃で主対象にダメージを与えたとき、同じ敵に1回追撃する。',
  'monk-P10': 'HPの支払いは連撃の回数にかかわらず1行動につき1回。',
  'thief-A09': '敵の強化を1つ、残り時間ごと奪う。',
  'hunter-A02': '敵1体の現在HP・最大HPと、まだ判明していない全属性の相性を調べる。',
  'hunter-A04': '睡眠成功後、次巡までに味方が与える次の直接攻撃の最初の1ヒットが30%強くなる。',
  'hunter-P02': '弱点を突いた属性部分だけを強化する。追加属性のみに弱点がある場合も同様。',
  'hunter-P08': '魔石で変換した属性だけが弱点の場合は追撃しない。',
  'black_mage-A02': '魔法防御力の10%を無視する。',
  'black_mage-U01': '選択した属性だけで攻撃する。直前に使った魔法の属性は混ざらない。',
  'white_mage-P02': '清めの光・浄化の雨・解毒処方などで治療したときに有効。水祓・清めの舞・命の祓いは対象外。',
  'white_mage-P05': '治療と蘇生は対象外。',
  'white_mage-P08': '障壁は対象の最大HPの10%が上限で、2行動持続する。同じ術者の障壁は強い方が残る。',
  'bard-A08': '自分の歌が続く間は威力が1.2倍。歌の残り時間は変わらない。',
  'bard-A09': '自分が維持している歌を1曲終える。',
  'bard-P06': '自分の1行動につき1回まで。',
  'paladin-A03': '敵の1行動につき1回まで反撃する。',
  'paladin-A04': '自分に加護が残っていれば、強化の解除に成功したとき自分の最大HPの5%を回復する。',
  'berserker-A05': '怒気をすべて失い、「吼える」による力の上昇と防御力の低下を同時に解除する。どちらもないときは使えない。',
  'berserker-A07': '防御力上昇中の敵には威力が1.25倍。',
  'samurai-A04': '受けの構えなら、次の直接攻撃で受けるダメージを1回だけ10%軽減する。',
  'samurai-A05': '反撃は1回限り。受けの構えでは反撃の威力が1.3倍。',
  'elementalist-A10': '場と同じ属性を選ぶと、耐性の低下幅がさらに5ポイント増える。',
  'shrine_maiden-A03': '神楽中にダメージを与えたとき、緊急度の高い異常から治す。',
  'shrine_maiden-A07': '障壁が残っている間は状態異常耐性が10ポイント上がる。',
  'dancer-A01': '直前の舞が攻撃系以外なら威力が1.25倍。',
  'dancer-A08': '直前の舞が攻撃系以外なら次の回復量が20%増える。',
  'dark_knight-A07': '力の低下に成功すると、自分の最大HPの5%を回復する。',
  'warrior_monk-A02': '生存者のうち残りHPの割合が最も低い味方1人を、その味方の最大HPの5%回復する。',
  'warrior_monk-A03': '回復か支援の直後は光属性部分の威力が25%上がる。',
  'warrior_monk-A07': '次に刺突を含む直接攻撃をするとき、刺突部分の威力が20%上がる。',
  'warrior_monk-P03': '軽減は自分の次の1行動まで。',
  'ninja-A02': '次の直接攻撃を回避するときに分身を1回分使う。',
  'ninja-A04': '分身が残っていると威力が1.25倍。分身は消費しない。',
  'ninja-A05': '分身がいると暗闇の基本付与率が15ポイント上がる。',
  'ninja-P05': '未行動かどうかは追撃前の攻撃で1回判定する。',
  'ninja-P06': '分身が残っていると反撃の威力に0.4倍分を加算する。分身を消費した回避では反撃しない。',
  'dragoon-A06': '現在の装備で使える通常の跳躍スキルをセットする必要がある。',
  'dragoon-A07': '槍を装備していると持続が1巡延びる。',
  'witch-A01': '凍結を維持したとき、使い魔は追撃せず追撃回数も消費しない。',
  'witch-U01': '使い魔の追撃は氷と闇が各50%。武器の追加属性は引き継がない。',
  'onmyoji-A01': '直前に陰符を使っていれば、次に受ける直接攻撃のダメージを1回だけ15%軽減する。',
  'onmyoji-A02': '直前に陽符を使っていれば、対象の次の直接攻撃のダメージを1回だけ15%減らす。',
  'summoner-P04': '軽減は自分の次の1行動まで。',
  'summoner-P05': '補正前の消費MPが26以上の召喚攻撃が対象。',
  'summoner-P06': '追加で消費するMPは軽減できない。',
  'apothecary-A07': '毒と猛毒への耐性が3行動の間、25ポイント上がる。',
  'apothecary-A08': '残りHPが最大HPの30%以下の味方に回復倍率を適用する。',
  'apothecary-A09': '奥義は対象外。治療数の増加は治せる数に上限がある処方だけに適用する。',
  'apothecary-A10': '同じ毒・猛毒が続いている間は1回まで。',
  'gladiator-A02': '指名中の敵には威力が1.25倍。',
  'gladiator-A06': '指名中の敵からのダメージをさらに15%軽減する。',
  'assassin-A02': '毒・猛毒中の敵には威力が1.4倍。',
  'assassin-A07': '効果中に受ける最初の直接攻撃1回だけに有効。',
  'strategist-A04': '攻撃を任せた味方の武器と属性を使う。',
  'strategist-P05': '仲間への効果は最も高いものだけが有効。',
  'executioner-A01': '敵のHPが50%以下なら威力が1.3倍。',
  'executioner-A04': '敵のHPが50%以下なら威力が1.35倍。',
  'executioner-A05': '出血中の敵には闇属性部分の威力が30%上がる。',
  'executioner-P06': '出血の有無は追撃前の攻撃で1回判定する。',
  'pirate-A05': '初巡の防御力低下の基本成功率は100%。敵の耐性は有効。',
  'pirate-A06': '効果中に敵を倒すと、次の直接攻撃1回の威力が15%上がる。',
  'pirate-A07': '強化の解除に成功すると、次の武器技の威力が15%上がる。',
  'pirate-U01': 'この奥義で1体以上倒すと、各自の次の通常攻撃か武器技1回をさらに強化する。撃破数による重複はない。',
  'spellblade-P06': '武器本体と技に共通する部分だけを強化する。追加属性だけの一致は対象外。',
  'spellblade-P07': '基本威力の20%以上を占め、敵に無効化されない属性が2種類以上必要。追加属性は数えない。',
  'spellblade-U01': '武器の参照能力と魔力を半分ずつ使う。',
  'hexer-A01': '呪印のダメージは闇属性のみ。武器の属性は加わらない。',
  'hexer-A02': '自分の呪印があると闇属性部分の威力が20%上がる。',
  'hexer-A07': '自分の呪印があると、防御力と魔法防御力の低下幅が各5ポイント増える。',
  'druid-A02': '自分の種まきによる継続回復が残っていれば威力が1.3倍。',
  'druid-A03': '継続回復中の生存者のうち残りHPの割合が最も低い味方1人を、その味方の最大HPの5%回復する。',
  'druid-P06': '軽減は対象の次の1行動まで。',
  'cook-A02': '自分の料理1件を1行動延長する。同じ料理につき1回まで。',
  'cook-A06': '延長できる自分の料理が必要。下ごしらえで延長できる時間が増える。',
  'cook-A09': '未発動の予約は1件まで。',
  'cook-P05': '残りHPが最大HPの75%以上の間に有効。',
  'cook-P06': '料理の延長はほかの補正と合計してから端数を切り捨てる。',
  'ascetic-A03': '自分が毒・猛毒・火傷・出血のいずれかなら威力が1.3倍。',
  'ascetic-A04': '継続ダメージは50%軽減する。',
  'ascetic-A09': '自分にかかる毒は耐性を無視するが、治療できる。',
  'ascetic-P05': '自分のHPが50%以下のときに有効。',
  'necromancer-A06': '魂が1個以上あれば基本付与率90%。魂は消費しない。',
  'necromancer-P01': '獲得は1行動につき1回まで。魂の所持上限は3個。',
  'necromancer-P02': '魂は最大3個。闇属性部分の強化は最大15%。',
  'astrologer-A03': '自分の攻撃予兆が命中した巡は威力が1.4倍。',
  'astrologer-A05': 'この巡に自分の攻撃予兆が命中した敵には威力が1.5倍。',
  'astrologer-A06': '自分の未発動の予兆から1件を選ぶ。単体の予兆は対象が生存している場合のみ選べる。',
  'astrologer-A07': '自分の単体向けの予兆1件を、別の生存者に移す。同じ支援の予兆がある味方には移せない。',
  'astrologer-U01': '自分の予兆を種類ごとに1件ずつ即時発動する。次巡の自分の行動時に無属性の全体攻撃と全体回復を行う。',
  'beastmaster-A02': '命中してダメージを与えると、相棒の最大HPの10%を回復する。',
  'beastmaster-A07': '相棒が健在なら威力が1.3倍。',
  'merchant-A02': '基本の消費MPに加えて、実際に譲った分のMPを消費する。',
  'merchant-A05': '固有の追加消費やMPの譲渡には適用しない。',
  'merchant-P01': '譲渡したMPは実際に渡した分だけ消費する。',
  'merchant-P04': '自分の残りMPが最大MPの30%以下のときに有効。',
  'puppeteer-A03': '防御型への換装時に人形の最大耐久の15%を回復する。すでに防御型でも使える。',
  'puppeteer-A05': '防御型の人形を修復すると、人形が次に受けるダメージを1回だけ20%軽減する。',
  'puppeteer-P05': '人形修復と仮面の補修に適用する。',
  'puppeteer-P06': '自動でかばえるのは1巡に2回まで。',
  'jester-A02': '暗闇か挑発を受けている敵には威力が1.3倍。',
  'jester-A03': '囮が現在守っている相手とは別の、生存中の味方を1人選ぶ。',
  'jester-P05': '妨害の直後から1行動の間だけ有効。',
  'gambler-A01': '賭けに失敗した直後は必中。ただし暗闇の影響は受ける。',
  'gambler-A03': '現在の装備で使える賭けスキルをセットする必要がある。',
  'alchemist-A02': '直後の錬金術の複合魔法に同じ属性が含まれると、その部分の威力が15%上がる。',
  'alchemist-A09': '弱体成功後に錬金術の複合魔法でダメージを与えると、低下幅が1回だけ各10ポイント増える。持続は延びない。',
  'alchemist-P01': '直前の魔法の属性と合成する魔法は対象外。',
  'machinist-U01': '基本威力の配分は打撃と雷が各50%。',
  'archaeologist-A01': '無属性を除く全属性の相性を調べ、敵を分析済みにする。',
  'archaeologist-A02': '敵1体の状態異常ごとの相性を調べる。属性の分析は行わない。',
  'archaeologist-A03': '分析済みの敵には魔法防御力の30%を無視する。',
  'archaeologist-A06': '分析済みの敵には土属性部分の威力が25%上がる。',
  'archaeologist-A08': '事前の分析は不要。敵が無効にする属性の耐性は下げられない。',
  'hero-A01': 'HP30%以下の生存者がいると光属性部分の威力が30%上がる。',
  'hero-A02': '護衛は2行動。開始時に対象のHPが50%以下なら最大HPの10%の障壁を2行動の間張る。',
  'hero-A03': '回復前のHPが30%以下なら最大HPの10%の障壁を2行動の間張る。',
  'hero-P04': '自分以外の味方が対象。戦闘中、味方全体で1回まで。',
  'demon_lord-A02': '使用直前のMPが75%以上なら闇属性部分の威力が20%上がる。',
  'demon_lord-P04': '補正前の消費MPが18以上の攻撃魔法が対象。',
  'demon_lord-P06': '追加で消費するMPは軽減できない。',
  'sword_saint-P01': '連続使用による強化は最大3回分。',
  'sword_saint-P02': '主武器が剣か刀のとき、同じ武器技を続けて使った2回目から有効。',
  'sword_saint-P05': '軽減は自分の次の1行動まで。',
  'sage-A05': '直前の魔法と同じ属性なら障壁の強さが15%増える。',
  'sage-P01': '複合詠唱・複合の波・高位複合術が対象。組み合わせが固定の複合魔法には適用しない。',
  'sage-P08': '2〜5属性の攻撃魔法が強化対象。錬金術などの固定の複合魔法も含む。',
  'saint-A07': '護符で致命傷を防げるのは1戦に1回。味方全体で共有する。',
  'saint-A08': 'HP30%以下の味方が対象。',
  'saint-P04': '戦闘中1回だけ状態異常を1つ治して生き残る。不屈が先に発動した場合は消費しない。',
  'saint-U01': '味方それぞれが1回だけ致命傷にHP1で耐える。',
  'overlord-A01': '戦闘中、自分の最初の行動で使うと威力が1.25倍。',
  'overlord-P04': '強化は各自の次の1行動まで。',
};

// 巡で切れる強化と、対象の行動で減る加護・護衛・継続回復は別々に数える。
const durationLabels = {
  'hexer-U01': '能力低下', 'overlord-U01': '武器攻撃強化', 'pirate-U01': '武器攻撃強化',
  'shrine_maiden-U01': '状態異常耐性', 'knight-U01': 'ダメージ軽減',
};
const threeActions = new Set([
  'gunner-P07','pirate-P01','bounty_hunter-A01','beastmaster-A01','beastmaster-A05','puppeteer-A04',
  'hero-A05','hero-A09','demon_lord-A03','demon_lord-A07','demon_lord-U01','sage-A05',
  'saint-A02','saint-A07','saint-U01',
]);

export function skillConditions(data, skill, battle, { add, percent }) {
  const key = skill.id.slice(3);
  const e = skill.effect, r = e.rules ?? {}, support = r.support_refresh, garden = r.garden;
  const policy = battle ? playerSupport(battle) : data.basicJobRules?.player_support;
  const channel = policy?.skills?.[skill.id]?.buff ? 'buff' : 'debuff';
  const turns = e.turns ?? r.attack_after?.turns ?? r.attack_self_buff?.turns ?? r.status_resist?.turns
    ?? r.next_mp_save?.turns ?? r.after_weapon_buff?.turns ?? r.guard_party_buff?.turns ?? support?.turns
    ?? support?.entryRes?.turns ?? r.arcana_prevent?.turns ?? r.tactics_order?.turns
    ?? r.tactics_target_edges?.turns ?? r.sea_party_weapon?.turns ?? r.enchant_guard?.turns
    ?? garden?.debuff?.turns ?? garden?.cultivate?.turns ?? garden?.beast?.turns ?? garden?.buff?.turns
    ?? garden?.resist?.turns ?? r.qigong_damage?.turns ?? r.soul_bounty_party_accuracy?.turns
    ?? r.horizon?.turns ?? r.industry?.turns ?? r.on_cover?.turns ?? r.on_target_healing?.turns
    ?? r.party_target_damage?.turns ?? r.jump?.turns ?? r.stagecraft?.turns ?? r.stagecraft?.ultimatePuppet?.turns
    ?? (threeActions.has(key) ? 3 : undefined);
  const full = skillFullRounds(policy, skill.id, channel, turns ?? 3);
  if (full !== null) {
    const label = durationLabels[key] ?? (channel === 'buff' ? '強化' : '弱体');
    add(label + 'の持続', '発動した巡とその後の' + full + '巡');
  } else if (turns && !support?.regen) {
    add('効果の持続', turns + '行動');
  }
  for (const [name, effect] of [
    ['加護', r.blessing], ['開幕の障壁', r.entry_barrier], ['構え', r.stance ?? r.counter],
    ['場', support?.field], ['障壁', support?.barrier ?? r.arcana_barrier ?? r.discipline_party_barrier],
    ['分身', r.clones], ['使い魔', r.familiar], ['指名', r.tactics_designate],
    ['属性付与', r.enchant], ['呪印', garden?.mark], ['亡霊', r.soul_ghost], ['挑発', r.stagecraft?.lure],
  ]) if (effect?.turns) add(name + 'の持続', effect.turns + '行動');
  if (r.stagecraft?.stanceTurns) add('防御型の持続', r.stagecraft.stanceTurns + '行動');
  if (r.next_damage?.voluntaryOnly)
    add('攻撃強化の期限', `次の自分の${r.next_damage.turns}行動以内・対象攻撃1回`);
  else if (r.next_damage || r.encourage) add('攻撃強化の期限', '次の1行動まで');
  if (r.stagecraft?.shieldTurns) add('障壁の持続', r.stagecraft.shieldTurns + '行動');
  if (r.regen) add('継続回復の発動', '行動' + (r.regen.trigger === 'start' ? '開始時' : '終了時') + '・計' + r.regen.turns + '回');
  if (support?.regen) add('継続回復の回数', support.turns + '回');
  if (r.cover?.target === 'all') {
    add('護衛の持続', r.cover.turns + '行動');
    add('護衛の上限', '敵の1行動につき1回');
  }
  if (r.cover?.hp_threshold) {
    const limit = (battle ? battle.playerReactionRules : data.basicJobRules?.player_reactions)?.passive_cover_per_round ?? r.cover.limit;
    add('護衛対象', 'HP' + percent(r.cover.hp_threshold) + '以下の味方');
    add('護衛の上限', '1巡に' + limit + '回');
  }
  if (r.on_cover) add('防御力上昇の上限', r.on_cover.max + '段階');
  if (r.combo) add('連携の上限', r.combo.max + '段階');
  if (r.cleanse_buffs) add('解除する強化', '敵ごとに' + r.cleanse_buffs.count + 'つ' + (r.cleanse_buffs.requires_damage ? '（ダメージ時）' : ''));
  if (r.low_hp_healing) add('回復強化の条件', '対象のHPが' + percent(r.low_hp_healing.threshold) + '以下');
  for (const rule of [...(r.condition_damage ?? []), ...(r.condition_cut ?? []), r.skill_multiplier_when].filter(Boolean)) {
    if (rule.when === 'hp_below') add('残りHPの条件', '自分のHPが' + percent(rule.threshold) + '以下');
    if (rule.when === 'target_hp_below') add('残りHPの条件', '敵のHPが' + percent(rule.threshold) + '以下');
    if (rule.when === 'mp_threshold') add('残りMPの条件', '自分のMPが' + percent(rule.threshold) + '以上');
    if (rule.statuses?.length) add(rule.when === 'self_status' ? '自分の状態' : '対象の状態',
      rule.statuses.map(id => data.statusEffects.get(id).name).join('・') + 'のいずれか');
  }
  if (r.choose_element) add('選べる属性', r.choose_element.map(id => data.elements.get(id).name).join('・'));
  if (r.sovereign?.limit) add('攻撃回数の上限', r.sovereign.limit + '回');
  const extra = [];
  if (notes[key]) extra.push(notes[key]);
  if (key === 'sword_saint-A02' && r.legendFirst?.counter != null) {
    const m = r.legendFirst.counter;
    extra.push('斬撃で反撃する。剣・刀なら基礎威力' + percent(m) + '、ほかの武器では' + percent(m * .9) + '。');
  }
  const stage = r.stagecraft;
  if (stage?.puppetAttack || stage?.stance || stage?.guard || stage?.puppetShield || stage?.toggle || stage?.repair === 'puppet')
    extra.push('人形を出している間だけ使える。');
  if (stage?.decoyMove || stage?.decoyBurst || stage?.lure || stage?.repair === 'decoy')
    extra.push('囮を出している間だけ使える。');
  if (stage?.repair) extra.push('耐久が満タンのときは使えない。');
  if (['elementalist-A04','elementalist-A05','elementalist-A06','elementalist-A92'].includes(key)) extra.push('場と同じ属性なら威力が15%上がる。');
  if (r.enchant) extra.push('固定属性の技は上書きしない。');
  if (r.horizon?.forecast) extra.push(r.horizon.forecast.startsWith('attack')
    ? '次巡の開始時に発動する。同じスキルと対象の予約は1件まで。' : '同じスキルと対象の予約は1件まで。');
  if (['beastmaster-A05','puppeteer-A04','machinist-A03'].includes(key)) extra.push('単体攻撃に対し、敵の1行動につき1回まで。');
  if (['merchant-A01','merchant-A07','merchant-U01','alchemist-P04','sage-P05'].includes(key)) extra.push('遠征中のMP回復上限が適用される。');
  if (['alchemist-P04','sage-P05'].includes(key)) extra.push('回復量は支払ったMPが上限。');
  if (['merchant-P05','overlord-P03','overlord-P06'].includes(key)) extra.push('同じ効果は最も高いものだけが有効。');
  if (['hero-A04','hero-A08','hero-A09','hero-P06','saint-A05','saint-P06'].includes(key)) extra.push('瀕死は残りHPが最大HPの30%以下の生存者を指す。');
  if (r.f2SelfShield || r.f2RescueShield) extra.push('生存時の障壁は2行動持続する。');
  const cures = skillCureStatuses(data, skill).map(status => status.name);
  return { extra, cures };
}
