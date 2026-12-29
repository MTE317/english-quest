import { isFixedEquipmentGear } from '../js/fixed-equipment.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { el, render } from '../js/dom.js';
import { weaponStarFactor, armorStarFactor } from '../js/early-encounter-balance.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const model = read('../js/equipment-picker-model.js');
const ui = read('../js/ui/recommended-equipment-dialog.js');
const page = read('../js/pages/party-page.js');
const statCode = model.slice(model.indexOf('const attackRows ='), model.indexOf('export function equipmentProjection'))
  .replace('export function ', 'function ');
const uiCode = ui.slice(ui.indexOf('const deltaText =')).replace('export function ', 'function ');
const pageCode = page.slice(page.indexOf('  function recommendEquipment('), page.indexOf('  render(view,', page.indexOf('  function recommendEquipment(')));

const statContext = () => vm.createContext({isFixedEquipmentGear,
  computeStats: (_data, member) => ({ ...member.stats }),
  equipmentAttackPreview: (_data, member) => ({ ...member.attack }),
  DEX_COMBAT: 'dex', memberCombatGeneration: () => 'dex',
  playerStatKeys: () => ['hp', 'mp', 'str', 'mnd', 'def'],
  activeHealingGeneration: () => true, STAT_LABEL: { str: 'STR', mnd: 'MND', def: 'DEF' },
  equipmentPercentDisplay: value => Math.round(value * 10) / 10,
  round: value => Math.round(value * 100) / 100,
});
const before = {
  name: '勇者', lv: 4, equip: { weapon: { id: 'sword', uid: 1 }, offhand: { id: 'shield', uid: 4 } },
  stats: { hp: 100, mp: 20, str: 12, mnd: 10, def: 15, crit: .075, evasion: .12, statusResist: .1 },
  attack: { normal: 33.1, subNormal: 0, weaponBase: 20, spell: 10, heal: 10 },
  weight: 7,
};
const after = {
  ...before, equip: { weapon: { id: 'greatsword', uid: 2, enh: 2 }, offhand: null },
  stats: { ...before.stats, hp: 124, str: 18, def: 12, crit: .092 },
  attack: { ...before.attack, normal: 54.4, weaponBase: 27, heal: 10.1 }, weight: 9,
};

test('おまかせ装備は能力画面と同じ丸め・最大HP・％の差分で変化だけを返す', () => {
  const ctx = statContext();
  vm.runInContext(statCode, ctx);
  const rows = ctx.equipmentStatChanges({}, before, after, { roundAttack: true });
  const row = id => JSON.parse(JSON.stringify(rows.find(r => r.id === id)));
  assert.deepEqual(row('normal'), { id: 'normal', label: '攻撃力', from: 33, to: 54, unit: '' });
  assert.deepEqual(row('hp'), { id: 'hp', label: '最大HP', from: 100, to: 124, unit: '' });
  assert.deepEqual(row('def'), { id: 'def', label: 'DEF', from: 15, to: 12, unit: '' });
  assert.deepEqual(row('crit'), { id: 'crit', label: '会心率', from: 7.5, to: 9.2, unit: '%' });
  assert.ok(!rows.some(r => ['mp', 'heal', 'subNormal'].includes(r.id)));
  assert.equal(ctx.equipmentStatChanges({}, before, before).length, 0);
  assert.ok(ctx.equipmentStatChanges({}, before, after).some(r => r.id === 'heal'), '手動比較の精度は維持する');
});

class TestNode {
  constructor(tag = '', text = '') { this.tag = tag; this.text = text; this.attrs = {}; this.children = []; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  removeAttribute(key) { delete this.attrs[key]; }
  get id() { return this.attrs.id; }
  get className() { return this.attrs.class ?? ''; }
  set className(value) { this.setAttribute('class', value); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  focus() { document.activeElement = this; }
  showModal() { this.setAttribute('open', ''); }
  close() { this.removeAttribute('open'); this.events.close?.(); }
  remove() { document.body.children = document.body.children.filter(node => node !== this); }
  addEventListener(type, fn) { this.events[type] = fn; }
  click() { if (!('disabled' in this.attrs)) this.events.click?.({ currentTarget: this }); }
  get textContent() { return this.text + this.children.map(node => node.textContent).join(''); }
  set textContent(value) { this.text = String(value); this.children = []; }
}
const all = root => [root, ...root.children.flatMap(all)];
const button = (root, label) => all(root).find(node => node.tag === 'button' && node.textContent === label);

test('候補確認・キャンセル・保存失敗・適用結果・スクロール復元', () => {
  const oldDocument = globalThis.document, oldNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', text),
    body: new TestNode('body'), documentElement: { style: { overflow: 'auto' } } };
  try {
    const window = { scrollX: 4, scrollY: 220, scrollTo(options) { this.scrollX = options.left; this.scrollY = options.top; } };
    const ctx = statContext();
    Object.assign(ctx, { window, document, el, render, structuredClone,
      SLOTS: ['weapon', 'offhand'], SLOT_LABEL: { weapon: '武器', offhand: 'サブ装備' },
      gearDef: (_data, gear) => ({ name: gear.id, star: 1 }),
      rarityOf: () => 'rare', rarityLabel: () => 'レア',
      weaponStarFactor, armorStarFactor,
      equipmentWeight: (_data, member) => ({ total: member.weight, cap: 12, ok: true }),
      weightLabel: weight => weight.total + ' / ' + weight.cap,
    });
    vm.runInContext(statCode + '\n' + uiCode, ctx);
    const source = el('button', {}, 'おまかせ装備'), next = el('button', {}, 'おまかせ装備'); source.isConnected = true;
    let calls = 0, fail = true;
    const actual = structuredClone(after); actual.stats.hp = 125;
    const opts = { data: {}, before, after, targetStar: 3, blocked: ['盾技（盾が必要）'], enabled: ['両手技'], source, focusAfter: () => next,
      onApply() { calls++; if (fail) throw Error('保存失敗'); source.isConnected = false; return actual; } };
    ctx.openRecommendedEquipmentDialog(opts);
    let dialog = document.body.children[0];
    assert.equal(document.documentElement.style.overflow, 'hidden');
    assert.match(dialog.textContent, /おまかせ装備の確認/);
    assert.match(dialog.textContent, /対象★3/);
    assert.match(dialog.textContent, /直接攻撃補正/);
    assert.match(dialog.textContent, /最大HP100124\+24/);
    assert.match(dialog.textContent, /7\.5%9\.2%\+1\.7pt/);
    assert.match(dialog.textContent, /DEF1512-3/);
    assert.ok(all(dialog).some(node => node.textContent === '-3' && node.className === 'loss'));
    assert.ok(all(dialog).some(node => node.textContent === '+24' && node.className === 'gain'));
    assert.match(dialog.textContent, /盾技（盾が必要）/);
    assert.match(dialog.textContent, /使えるようになる技能：両手技/);
    assert.match(dialog.textContent, /7 \/ 12 → 9 \/ 12/);
    assert.match(dialog.textContent, /サブ装備.*未装備/);
    button(dialog, 'キャンセル').click();
    assert.equal(calls, 0);
    assert.equal(document.body.children.length, 0);
    assert.equal(document.activeElement, source);
    assert.equal(document.documentElement.style.overflow, 'auto');
    ctx.openRecommendedEquipmentDialog(opts);
    dialog = document.body.children[0];
    button(dialog, 'この装備に変更する').click();
    assert.equal(calls, 1);
    assert.match(dialog.textContent, /保存失敗/);
    assert.match(dialog.textContent, /おまかせ装備の確認/);
    fail = false;
    button(dialog, 'この装備に変更する').click();
    assert.equal(calls, 2);
    assert.match(dialog.textContent, /おまかせ装備の結果/);
    assert.match(dialog.textContent, /最大HP100125\+25/);
    assert.equal(button(dialog, 'この装備に変更する'), undefined);
    window.scrollY = 0;
    button(dialog, '閉じる').click();
    assert.equal(document.activeElement, next);
    assert.equal(window.scrollY, 220);
    assert.equal(document.documentElement.style.overflow, 'auto');
    assert.equal(document.body.children.length, 0);
  } finally { globalThis.document = oldDocument; globalThis.Node = oldNode; }
});

test('仲間画面では推薦候補のプレビューだけで装備・所持品を変更しない', () => {
  const game = { party: [structuredClone(before), { name: '別の仲間' }], storage: { gear: [after.equip.weapon] } };
  const session = { game }, original = structuredClone(game);
  let dialog, updates = 0, renders = 0;
  const ctx = vm.createContext({ structuredClone, data: {}, m: game.party[0], index: 0, session,
    weighted: true, targetStar: 3, SLOTS: ['weapon', 'offhand'], skillAvailability: [], skillStatuses: () => [], blockedJobSkills: [],
    recommendationError: { textContent: '' }, view: { querySelector: () => null },
    equipRecommended: (_data, candidateGame, candidate) => {
      candidate.equip = structuredClone(after.equip);
      candidateGame.storage.gear = [before.equip.weapon, before.equip.offhand];
    },
    updateParty: fn => { updates++; fn(game); },
    showMember: (_index, tab, _slot, options) => { renders++; assert.equal(tab, 'equipment'); assert.equal(options.scroll, false); },
    openRecommendedEquipmentDialog: options => { dialog = options; },
  });
  vm.runInContext(pageCode, ctx);
  ctx.recommendEquipment();
  assert.deepEqual(game, original);
  assert.equal(updates, 0);
  assert.equal(renders, 0);
  assert.equal(dialog.after.equip.weapon.uid, 2);
  assert.equal(dialog.targetStar,3);
  const applied = dialog.onApply();
  assert.equal(updates, 1);
  assert.equal(renders, 0);
  dialog.onApplied();
  assert.equal(renders, 1);
  assert.equal(applied.equip.weapon.uid, 2);
  assert.deepEqual(game.party[1], original.party[1]);
  assert.deepEqual(game.storage.gear.map(gear => gear.uid), [1, 4]);

  // 既に同じ構成なら再適用せずメッセージのみ表示する。
  ctx.m = applied;
  ctx.equipRecommended = () => 0;
  dialog = null;
  ctx.recommendEquipment();
  assert.equal(dialog, null);
  assert.match(ctx.recommendationError.textContent, /変更はありません/);
  assert.equal(updates, 1);

  // 旧セーブの即時適用はそのまま、適用後の結果のみを表示する。
  ctx.weighted = false;
  ctx.equipRecommended = (_data, _game, member) => { member.equip = structuredClone(before.equip); };
  ctx.recommendEquipment();
  assert.equal(updates, 2);
  assert.equal(renders, 2);
  assert.equal(dialog.before.equip.weapon.uid, 2);
  assert.equal(dialog.after.equip.weapon.uid, 1);
  assert.equal(dialog.onApply, undefined);
});

test('現職の技が既に使えても、得意武器への変更なら適用前にプレビューを出す', () => {
  const game = { party: [structuredClone(before)], storage:{gear:[after.equip.weapon]} };
  const original = structuredClone(game);
  const skill = {id:'V2-warrior-A03', name:'崩し打ち'};
  const availability = [{skill,reason:''}];
  let dialog;
  const ctx = vm.createContext({
    structuredClone, data:{}, m:game.party[0], index:0, session:{game}, weighted:true, targetStar:3,
    SLOTS:['weapon','offhand'], skillAvailability:availability, skillStatuses:()=>availability,
    blockedJobSkills:[], offWeapon:availability, skillWeaponBlock:()=> '',
    equippedProficiency:(_,member)=>member.equip.weapon.id==='greatsword' ? 1 : .9,
    recommendationError:{textContent:''}, view:{querySelector:()=>null},
    equipRecommended:(_data,_copy,candidate)=>{ candidate.equip=structuredClone(after.equip); },
    openRecommendedEquipmentDialog:options=>{dialog=options;},
  });
  vm.runInContext(pageCode,ctx);
  ctx.recommendEquipment(true);
  assert.deepEqual(game,original);
  assert.equal(dialog.after.equip.weapon.uid,2);
  assert.equal(dialog.enabled.length,0);
  assert.equal(dialog.blocked.length,0);
  dialog=null;
  ctx.equippedProficiency=()=>.9;
  ctx.recommendEquipment(true);
  assert.equal(dialog,null);
  assert.match(ctx.recommendationError.textContent,/現職の技能に合う装備候補/);
});
