import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 本番の詳細レンダラーを実行し、DOMの代わりに構造と操作を捕捉する。
const source = readFileSync(new URL('../js/pages/party-page.js', import.meta.url), 'utf8');
const start = source.indexOf('  function learningFooter(');
const end = source.indexOf('  const commonKey', start);
assert.ok(start >= 0 && end > start);

const buttonStart = source.indexOf('function skillDetailsButton(');
const buttonEnd = source.indexOf('\n}', buttonStart) + 2;
assert.ok(buttonStart >= 0 && buttonEnd > buttonStart);

function fixture(options = {}) {
  const calls = [];
  const detail = {};
  const member = { common: options.commonLearned ? ['c'] : [] };
  const context = vm.createContext({
    session: { inDungeon: !!options.inDungeon },
    nodes: new Map(), selected: null, member, data: { jobsById: new Map([['warrior', { tier: 'base' }], ['other', { tier: 'advanced' }]]) }, detail,
    openSkillDetails: (_data, _member, skill) => calls.push(['details', skill.id]),
    el: (tag, attrs, ...children) => ({ tag, attrs, children: children.flat(Infinity).filter(x => x != null && x !== false) }),
    render: (root, ...children) => { root.children = children.flat(Infinity).filter(x => x != null && x !== false); },
    isLearned: () => !!options.learned,
    learnBlock: () => options.learnReason ?? '',
    upgradeSkillBlock: () => options.upgradeReason ?? '',
    learnedSkillLevel: () => options.learned ? options.level ?? 1 : 0,
    skillMaxLevel: skill => 1 + (skill.effect.levels?.length ?? 0),
    effectiveSkill: (_data, _member, skill) => skill,
    equippedIds: options.equipped ? ['holy'] : [],
    equipBlock: () => options.blocked ?? '',
    skillWeaponBlock: () => '',
    jobName: () => '戦士',
    skillCategory: () => '攻撃',
    isPassiveKind: options.kind === 'passives',
    ultimateSlotLimit: () => 3,
    changeSkill: (skill, equipped) => calls.push(['change', skill.id, equipped]),
    prerequisiteText: () => options.prerequisite ?? 'なし',
    skillWeaponText: () => options.equipment ?? '条件なし',
    healingSkillReference: () => '',
    skillMp: () => options.mp ?? 15,
    skillUpgradeView: () => '強化内容 Lv1 → Lv2 消費MP 15 → 15',
    skillCostLabel: skill => skill.isFinal ? '奥義専用枠' : '枠2',
    skillIcon: () => 'icon',
    describeSkillForUI: () => '敵1体に中威力の光属性魔法。',
    visibleCommonPassives: () => [],
    commonBlock: () => options.commonReason ?? '',
    isCommonRetired: node => node.kind === 'retired',
    commonLootNoteForUI: () => '',
    describeCommonSkillForUI: () => '共通効果',
    commonApCost: () => 12,
    updateSkill: fn => fn(member),
    learnAndEquipSkill: (_data, _member, id) => calls.push(['learn', id]),
    upgradeSkill: (_data, _member, id) => calls.push(['upgrade', id]),
    learnCommon: (_data, _member, id) => calls.push(['common', id]),
  });
  vm.runInContext(source.slice(buttonStart, buttonEnd), context);
  if (options.loadout) {
    const select = source.indexOf('  function selectSkill(base)', source.indexOf('function showLoadout('));
    const grid = source.indexOf('  render(grid,', select);
    assert.ok(select >= 0 && grid > select);
    vm.runInContext(source.slice(select, grid), context);
  } else {
    vm.runInContext(source.slice(start, end), context);
  }
  function all(node = detail) {
    return [node, ...(node.children ?? []).flatMap(child => typeof child === 'object' ? all(child) : [child])];
  }
  return {
    skill: (overrides = {}) => context.selectSkill({ id: 'holy', name: '聖弾', apToLearn: 15, kind: 'attack', effect: {}, ...overrides }),
    common: (kind = 'passive') => context.selectCommon({ id: 'c', name: '共通技能', level: 10, kind }),
    text: () => all().filter(x => typeof x === 'string').join(' '),
    button: () => all().find(x => x.tag === 'button'),
    classes: name => all().filter(x => x.attrs?.class?.split(' ').includes(name)),
    calls,
  };
}

test('未習得の詳細はMPと枠をヘッダーに、APと小型習得ボタンをフッターに表示する', () => {
  const f = fixture();
  f.skill();
  assert.match(f.text(), /MP 15.*枠2.*敵1体.*習得 AP 15.*覚える/);
  assert.doesNotMatch(f.text(), /前提：なし|装備条件：条件なし|通常技能/);
  assert.equal(f.classes('skill-learning-meta').length, 1);
  assert.equal(f.classes('skill-learning-footer').length, 1);
  assert.equal(f.button().attrs.class, 'primary skill-learning-action');
  assert.equal(f.button().attrs['aria-label'], '覚える（AP 15）');
  f.button().attrs.onclick();
  assert.deepEqual(f.calls, [['learn', 'holy']]);
});

test('必要な前提・装備条件を保持し、条件未達時は習得できない', () => {
  const f = fixture({ prerequisite: '光魔法 Lv2', equipment: '杖', learnReason: '光魔法を修得' });
  f.skill();
  assert.match(f.text(), /前提：光魔法 Lv2.*装備条件：杖.*光魔法を修得.*条件未達/);
  assert.equal(f.button(), undefined);
  assert.deepEqual(f.calls, []);
});

test('AP不足と遠征中を区別し、習得操作を表示しない', () => {
  const ap = fixture({ learnReason: 'AP が 2 / 15' });
  ap.skill();
  assert.match(ap.text(), /AP が 2 \/ 15.*習得 AP 15.*AP不足/);
  assert.equal(ap.button(), undefined);
  const dungeon = fixture({ inDungeon: true });
  dungeon.skill();
  assert.match(dungeon.text(), /遠征中は習得・強化できません/);
  assert.equal(dungeon.button(), undefined);
});

test('パッシブ・MP無料の奥義は消費MPを出さず、奥義の使用条件は残す', () => {
  const f = fixture({ mp: 0 });
  f.skill({ kind: 'passive' });
  assert.match(f.text(), /パッシブ.*枠2/);
  assert.doesNotMatch(f.text(), /MP \d/);
  f.skill({ isFinal: true });
  assert.match(f.text(), /奥義専用枠.*ゲージ満タンで使用/);
  assert.doesNotMatch(f.text(), /MP 0/);
  const paid = fixture();
  paid.skill({ isFinal: true });
  assert.match(paid.text(), /MP 15.*奥義専用枠/);
});

test('習得済み・最大Lvでは操作を出さず、強化時は次のAPと既存の処理を使う', () => {
  const learned = fixture({ learned: true });
  learned.skill();
  assert.match(learned.text(), /習得済み/);
  assert.equal(learned.button(), undefined);
  const upgrade = fixture({ learned: true });
  upgrade.skill({ effect: { levels: [{ ap: 25 }] }, mp: 20 });
  assert.match(upgrade.text(), /習得Lv 1\/2.*強化内容 Lv1 → Lv2 消費MP 15 → 15.*強化 AP 25.*Lv2へ強化/);
  upgrade.button().attrs.onclick();
  assert.deepEqual(upgrade.calls, [['upgrade', 'holy']]);
  const max = fixture({ learned: true, level: 2 });
  max.skill({ effect: { levels: [{ ap: 25 }] } });
  assert.match(max.text(), /最大Lvです.*習得済み/);
  assert.equal(max.button(), undefined);
  const blocked = fixture({ learned: true, upgradeReason: 'AP が 0 / 25' });
  blocked.skill({ effect: { levels: [{ ap: 25 }] } });
  assert.match(blocked.text(), /強化 AP 25.*AP不足/);
  assert.equal(blocked.button(), undefined);
});

test('共通パッシブは習得・AP不足・習得済み・受付終了を表示し既存操作を使う', () => {
  const f = fixture();
  f.common();
  assert.match(f.text(), /共通パッシブ.*必要Lv 10.*習得 AP 12.*覚える/);
  f.button().attrs.onclick();
  assert.deepEqual(f.calls, [['common', 'c']]);
  const blocked = fixture({ commonReason: 'APが足りない' });
  blocked.common();
  assert.match(blocked.text(), /AP不足/);
  assert.equal(blocked.button(), undefined);
  const learned = fixture({ commonLearned: true });
  learned.common();
  assert.match(learned.text(), /習得済み/);
  assert.equal(learned.button(), undefined);
  learned.common('retired');
  assert.match(learned.text(), /習得記録あり・習得受付終了/);
  assert.equal(learned.button(), undefined);
});

test('小型ボタンCSSは習得詳細だけに適用し、48pxのタップ領域を維持する', () => {
  const css = readFileSync(new URL('../css/party.css', import.meta.url), 'utf8');
  assert.match(css, /\.quest-ui \.skill-learning-detail \.skill-learning-action\s*\{[^}]*width: auto;[^}]*min-height: 48px;/);
});

test('全職で習得前・強化中・最大Lv・AP不足・遠征中も詳細を開ける。共通は対象外', () => {
  for (const options of [{}, { learned:true }, { learned:true, level:2 }, { learnReason:'AP不足' }, { inDungeon:true }]) {
    const f = fixture(options);
    f.skill({ job:'warrior', effect:{ levels:[{ ap:15 }] } });
    const [button] = f.classes('skill-details-open');
    assert.equal(button.attrs['aria-haspopup'], 'dialog');
    button.attrs.onclick({ currentTarget:button });
    assert.deepEqual(f.calls, [['details', 'holy']]);
    f.skill({ job:'other', id:'special' });
    f.classes('skill-details-open')[0].attrs.onclick({});
    assert.deepEqual(f.calls.at(-1), ['details', 'special']);
    f.common();
    assert.equal(f.classes('skill-details-open').length, 0);
  }
});

test('セット画面では装着状態・枠不足・遠征中にかかわらず選んだ技能の詳細を開ける', () => {
  for (const options of [{}, { equipped: true }, { kind: 'passives', blocked: '枠不足' }, { inDungeon: true, isFinal: true }]) {
    const f = fixture({ loadout: true, learned: true, ...options });
    f.skill({ job: 'warrior', isFinal: options.isFinal, kind: options.kind === 'passives' ? 'passive' : 'attack' });
    const [details, action] = f.classes('shop-actions')[0].children;
    assert.equal(details.children[0], '詳細');
    assert.equal(details.attrs['aria-haspopup'], 'dialog');
    assert.ok(!details.attrs.disabled);
    assert.equal(action.children[0], options.equipped ? '取り外す' : '装着する');
    assert.equal(action.attrs.disabled, !!(options.inDungeon || options.blocked));
    details.attrs.onclick({ currentTarget: details });
    f.skill({ id: 'other', job: 'other' });
    f.classes('skill-details-open')[0].attrs.onclick({});
    assert.deepEqual(f.calls, [['details', 'holy'], ['details', 'other']]);
  }
});
