import { fixedEquipmentRun } from '../js/fixed-equipment-acquisition.js';
import { equipmentTargetStar } from '../js/destination-star.js';
import { weaponHands } from '../js/dual-wield.js';
import { loadoutView } from '../js/ui/skill-loadout-view.js';
import { ultimateSlotLimit } from '../js/ultimate-slots.js';
import * as weight from '../js/equipment-weight.js';
import { gearRarity, gearRarityLabel } from '../js/equipment-scaling.js';
import { recoverTownParty } from '../js/town-recovery.js';
import { equipmentEffectContent, equipmentPicker } from '../js/ui/equipment-picker.js';
import { equipmentEffectRows } from '../js/equipment-picker-model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { weaponCategoryFeature } from '../js/individual-equipment.js';
import { el, render } from '../js/dom.js';
import * as combat from '../js/combat-rulebook.js';
import * as character from '../js/character.js';
import * as growth from '../js/growth.js';
import * as presentation from '../js/ui/skill-presentation.js';
import { skillSummary } from '../js/skill-effects.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { equipmentIcon, armorIcon } from '../js/ui/equipment-icons.js';
import { uiIcon } from '../js/ui/pixel-icons.js';
import { describeFixedEffects, describeIntrinsicEffects } from '../js/equipment-effects.js';
import { realGameData } from './helpers.js';
import { equippedGame } from './combat-fixtures.js';

// ブラウザの表示関数を実行し、クリックによる画面と所持品の変化を確認する。
class TestNode {
  constructor(tag = '', text = '') { this.tag = tag; this.text = text; this.attrs = {}; this.children = []; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  get id() { return this.getAttribute('id'); }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(value) { this.setAttribute('class', value); }
  get hidden() { return 'hidden' in this.attrs; }
  set hidden(value) { if (value) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  append(...nodes) { this.children.push(...nodes.map(n => n instanceof TestNode ? n : new TestNode('', String(n)))); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  querySelectorAll(selector) { return all(this, n => selector.startsWith('.') ? hasClass(selector.slice(1))(n) : n.tag === selector).filter(n=>n!==this); }
  focus() { document.activeElement = this; }
  get isConnected() { return true; }
  showModal() { this.setAttribute('open', ''); }
  close() { delete this.attrs.open; this.events.close?.(); }
  remove() { document.body.children = document.body.children.filter(n=>n!==this); }
  addEventListener(type, callback) { this.events[type] = callback; }
  click() { if (!('disabled' in this.attrs)) this.events.click?.({ currentTarget: this }); }
  get textContent() { return this.text + this.children.map(n => n.textContent).join(''); }
  set textContent(value) { this.text = String(value); this.children = []; }
}
const all = (root, predicate) => [root, ...root.children.flatMap(child => all(child, () => true))].filter(predicate);
const hasClass = name => node => node.className.split(' ').includes(name);
const one = (root, predicate) => { const node = all(root, predicate)[0]; assert.ok(node, '対象の表示がある'); return node; };
const buttonText = text => node => node.tag === 'button' && node.textContent === text;

test('装備一覧を保って枠・所持品アイコン・比較・変更・取り外しを同じ画面で操作できる', () => {
  const oldDocument = globalThis.document, oldNode = globalThis.Node, oldWindow = globalThis.window;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', text),
    body: new TestNode('body'), documentElement: { style: { overflow: '' } }, querySelector: () => null };
  globalThis.window = { scrollX: 0, scrollY: 240, scrollTo(x, y) { this.scrollY = typeof x === 'object' ? x.top : y; } };
  try {
    const data = realGameData();
    const game = equippedGame(data, Array.from({ length: 6 }, (_, i) => ({ name: `仲間${i + 1}`, job: i === 1 ? 'knight' : 'warrior', icon: 'x' })));
    const member = game.party[0], current = member.equip.weapon;
    member.hp = 1; member.mp = 0;
    const candidate = character.makeGear(game, current.id, { enh: 2 });
    game.storage.gear = [candidate];
    const view = el('main');
    const window = globalThis.window;
    const session = { game, inDungeon: false, update(fn) { fn(game); } };
    const source = readFileSync(new URL('../js/pages/party-page.js', import.meta.url), 'utf8');
    const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    const code = [
      section('function updateParty(', 'function renderPartyTabs('),
      section('function gearLabel(', 'function memberBanner('),
      section('function showMember(', 'function shieldSkillStatus('),
      section('function shieldSkillStatus(', '// ---------------- スキル装備・取り外し'),
      section('const attackPreviewLabels', '(async () => {'),
    ].join('\n');
    const context = vm.createContext({fixedEquipmentRun,
      weaponHands, recoverTownParty, ...weight, ...character, ...combat, gearRarity, gearRarityLabel, weaponCategoryFeature, el, render, equipmentIcon, armorIcon, uiIcon, describeFixedEffects, describeIntrinsicEffects,
      data, session, view, window, structuredClone, equipmentPicker, equipmentEffectContent, equipmentEffectRows, equipmentSelection: new Map(),
      equipmentTargetStar,
      pct: value => String(value),
      memberNavigation: index => el('nav', {}, game.party[index].name),
      jobAptitudeChart: () => el('div', {}, '適性グラフ'),
      statusSusceptibilityPanel: () => el('div', {}, '状態異常耐性'),
      elementResistancePanel: () => el('div', {}, '属性耐性'),
    });
    vm.runInContext(code, context);
    context.showMember(0, 'equipment');
    assert.doesNotMatch(view.textContent, /おまかせ装備の対象★|Lvから推定/);
    const slots = one(view, hasClass('equipment-slots'));
    const weaponButton = slots.children[0].children[0];
    assert.equal(one(view, hasClass('equipment-picker')).hidden, true);
    window.scrollY = 240;
    weaponButton.click();
    assert.equal(one(view, hasClass('equipment-slots')), slots, '枠をクリックしても一覧を作り直さない');
    assert.equal(window.scrollY, 240, '選択時に先頭へ移動しない');
    const picker = one(view, hasClass('equipment-picker'));
    assert.equal(picker.hidden, false);
    assert.ok(one(picker, hasClass('equipment-current')).textContent.includes(data.equipment.get(current.id).name));
    assert.doesNotMatch(one(picker, hasClass('equipment-current')).textContent, /装備性能は強化込み|武器特性：/,
      '削除済みの補足を復活させず、装備中の詳細を描画できる');
    const grid = one(picker, hasClass('storage-grid'));
    assert.equal(all(picker,n=>n.getAttribute('type')==='search').length,0);
    const rarityFilter=one(picker,n=>n.getAttribute('aria-label')==='レアリティ');
    rarityFilter.value='unique';rarityFilter.events.change();
    assert.equal(grid.children.length,0);
    assert.match(picker.textContent,/条件に合う装備がありません/);
    one(picker,buttonText('絞り込み解除')).click();
    assert.equal(grid.children.length,1);
    assert.ok(one(picker,n=>n.getAttribute('aria-label')==='装備の★'));
    assert.ok(one(picker,n=>n.getAttribute('data-equipment-page')==='first'));
    assert.ok(grid.children[0].getAttribute('data-rarity'));
    assert.match(one(grid, hasClass('rarity-star')).textContent, /^★\d+$/);
    assert.doesNotMatch(grid.children[0].textContent, /コモン|アンコモン|レジェンダリー|オリジン/);
    assert.ok(grid.children[0].className.includes('shop-slot'));
    assert.ok(all(grid, node => Boolean(node.getAttribute('data-item-icon'))).length > 0, '所持品と同じ装備アイコンを表示する');
    assert.equal(all(document.body, node=>node.tag==='dialog').length, 0);
    const saveBeforePreview = JSON.stringify(game);
    grid.children[0].click();
    const comparison = one(document.body, node=>node.tag==='dialog');
    assert.equal(comparison.getAttribute('open'), '');
    assert.ok(comparison.textContent.includes('装備中'));
    assert.ok(comparison.textContent.includes('変更後'));
    assert.equal(JSON.stringify(game), saveBeforePreview, '比較だけでは装備や所持品を変更しない');
    one(comparison, buttonText('この装備に替える')).click();
    assert.equal(game.party[0].equip.weapon.uid, candidate.uid);
    assert.equal(member.hp, character.maxHp(data, member));
    assert.equal(member.mp, character.maxMp(data, member));
    assert.ok(game.storage.gear.some(gear => gear.uid === current.uid));
    assert.equal(one(view, hasClass('equipment-picker')).hidden, false, '変更後も枠を開いたままにする');
    assert.equal(window.scrollY, 240);
    one(view, buttonText('外して所持品へ')).click();
    assert.equal(game.party[0].equip.weapon, null);
    assert.equal(member.hp, character.maxHp(data, member));
    assert.equal(member.mp, character.maxMp(data, member));
    assert.ok(one(view, hasClass('equipment-current')).textContent.includes('未装備'));
    // 所持品に候補がない枠へ切り替え、古い比較を残さない。
    const slotButtons = one(view, hasClass('equipment-slots')).children.map(li => li.children[0]);
    slotButtons[character.SLOTS.indexOf('head')].click();
    assert.equal(all(document.body, node=>node.tag==='dialog').length, 0);
    assert.equal(one(view, hasClass('storage-grid')).children.length, 0);
    context.showMember(1, 'equipment');
    assert.equal(one(view, hasClass('equipment-picker')).hidden, true, '別の仲間へ候補選択を持ち越さない');
    member.equip.weapon = game.storage.gear.shift();
    session.inDungeon = true;
    context.showMember(0, 'equipment');
    one(view, hasClass('equipment-slots')).children[0].children[0].click();
    assert.equal(one(view, hasClass('equipment-picker')).hidden, false, '冒険中も詳細は読める');
    assert.equal(one(view, buttonText('外して所持品へ')).getAttribute('disabled'), '', '冒険中の装備変更禁止を維持する');
    session.inDungeon = false;
    session.readOnly = true;
    context.showMember(0, 'equipment');
    one(view,hasClass('equipment-slots')).children[0].children[0].click();
    assert.equal(one(view,buttonText('外して所持品へ')).getAttribute('disabled'),'');
    session.readOnly = false;
    session.inDungeon = true;
    member.mastery = { sword: 300 };
    member.equip.weapon.enchants = [{ stat: 'MAG', value: 3 }];
    const beforeAbilities = JSON.stringify(game);
    context.showMember(0, 'abilities');
    const abilityTabs = one(view, hasClass('member-ability-tabs'));
    const body = one(view, hasClass('member-ability-body'));
    assert.deepEqual(abilityTabs.children.map(node => node.textContent), ['能力値', '状態異常', '属性相性']);
    assert.equal(abilityTabs.children[0].getAttribute('aria-pressed'), 'true');
    assert.equal(all(body, hasClass('ability-stat-grid')).length, 2);
    assert.match(one(body, hasClass('ability-stat-grid')).textContent, /HP.*MP/);
    assert.match(body.textContent, /能力適性/);
    assert.match(one(body, hasClass('ability-effects')).textContent, /エンチャント：MAG \+3/);
    assert.doesNotMatch(body.textContent, /DEXは器用さ|熟練|属性耐性/);
    abilityTabs.children[1].click();
    assert.equal(abilityTabs.children[1].getAttribute('aria-pressed'), 'true');
    assert.equal(body.textContent, '状態異常耐性');
    abilityTabs.children[2].click();
    assert.equal(abilityTabs.children[2].getAttribute('aria-pressed'), 'true');
    assert.equal(body.textContent, '属性耐性');
    abilityTabs.children[0].click();
    assert.match(body.textContent, /能力適性/);
    assert.equal(JSON.stringify(game), beforeAbilities, '閲覧だけでゲームデータを変更しない');
  } finally {
    globalThis.document = oldDocument; globalThis.Node = oldNode; globalThis.window = oldWindow;
  }
});

test('スキル選択時だけ習得・セットを主メニュー直下に表示し、各画面へ切り替える', () => {
  const oldDocument = globalThis.document, oldNode = globalThis.Node, oldWindow = globalThis.window;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', text),
    body: new TestNode('body'), documentElement: { style: { overflow: '' } }, querySelector: () => null };
  globalThis.window = { scrollX: 0, scrollY: 240, scrollTo(x, y) { this.scrollY = typeof x === 'object' ? x.top : y; } };
  try {
    const calls = [], view = el('main');
    const source = readFileSync(new URL('../js/pages/party-page.js', import.meta.url), 'utf8');
    const code = source.slice(source.indexOf('function memberNavigation('), source.indexOf('function jobAptitudeChart('));
    const context = vm.createContext({
      el, session: { game: { party: [{ name: 'A' }, { name: 'B' }] } },
      showParty() {}, memberBanner: member => el('header', {}, member.name),
      memberSwitcher: (_index, select) => el('button', { onclick: () => select(1) }, '次の仲間'),
      showSkills: index => calls.push(['learn', index]),
      showLoadout: index => calls.push(['set', index]),
      showMember: (index, tab) => calls.push([tab, index]),
      switchSkillTab: callback => callback(),
    });
    vm.runInContext(code, context);
    render(view, context.memberNavigation(0, 'skills'));
    const main = one(view, hasClass('member-main-tabs'));
    const sub = one(view, hasClass('member-skill-tabs'));
    assert.equal(view.children.indexOf(sub), view.children.indexOf(main) + 1);
    assert.deepEqual(sub.children.map(node => node.textContent), ['習得・強化', 'セット']);
    assert.equal(sub.children[0].getAttribute('aria-pressed'), 'true');
    assert.equal(sub.children[1].getAttribute('aria-pressed'), 'false');
    sub.children[0].click();
    assert.equal(calls.length, 0, '同じ画面の再選択では選択状態をリセットしない');
    sub.children[1].click();
    assert.deepEqual(calls.pop(), ['set', 0]);
    render(view, context.memberNavigation(0, 'skills', index => calls.push(['set-member', index]), { skillMode: 'set' }));
    const setSub = one(view, hasClass('member-skill-tabs'));
    assert.equal(setSub.children[1].getAttribute('aria-pressed'), 'true');
    setSub.children[0].click();
    assert.deepEqual(calls.pop(), ['learn', 0]);
    one(view, buttonText('次の仲間')).click();
    assert.deepEqual(calls.pop(), ['set-member', 1]);
    render(view, context.memberNavigation(0, 'skills', undefined, { onSkillSet: () => calls.push(['selected-skill']) }));
    one(view, hasClass('member-skill-tabs')).children[1].click();
    assert.deepEqual(calls.pop(), ['selected-skill'], '選んでいたスキルをセット画面へ渡せる');
    for (const tab of ['equipment', 'abilities']) {
      render(view, context.memberNavigation(0, tab));
      assert.equal(all(view, hasClass('member-skill-tabs')).length, 0);
    }
  } finally { globalThis.document = oldDocument; globalThis.Node = oldNode; globalThis.window = oldWindow; }
});


test('二刀流パッシブ解除のクリックで装備返却を通知し、再セットまで候補を無効にする', () => {
  const oldDocument = globalThis.document, oldNode = globalThis.Node, oldWindow = globalThis.window;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', text),
    body: new TestNode('body'), documentElement: { style: { overflow: '' } }, querySelector: () => null };
  globalThis.window = { scrollX: 0, scrollY: 240, scrollTo(x, y) { this.scrollY = typeof x === 'object' ? x.top : y; } };
  try {
    const data=realGameData(),game=createNewGame(data,defaultPartySpecs(data)),member=game.party[0];
    member.visitedJobs.push('gladiator');member.ap=100;
    growth.learnAndEquipSkill(data,member,'gladiator_P06');
    const sub=character.makeGear(game,'sword_t1',{enh:7,rarity:'rare',affixes:{STR:5}});
    game.storage.gear.push(sub);character.equipFromStorage(data,game,member,'offhand',sub.uid);
    const view=el('main'),session={game,inDungeon:false,update(fn){fn(game);},transactTown(fn){return fn(game);}};
    const source=readFileSync(new URL('../js/pages/party-page.js',import.meta.url),'utf8');
    const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
    const context=vm.createContext({fixedEquipmentRun,
      loadoutView, recoverTownParty, ultimateSlotLimit, ...weight, ...character, ...combat,...growth,...presentation,weaponCategoryFeature,el,render,equipmentIcon,armorIcon,uiIcon,describeFixedEffects,describeIntrinsicEffects,
      skillSummary,data,session,view,structuredClone,equipmentPicker,
      equipmentSelection:new Map([[`${member.id}:offhand`,{showUnavailable:true}]]),
      window:{scrollTo(){}},memberNavigation:()=>[],skillIcon:()=>el('span'),jobName:id=>data.jobsById.get(id)?.name,
      switchSkillTab:fn=>fn(),skillMp:()=>0,
    });
    vm.runInContext([
      section('function updateParty(', 'function renderPartyTabs('),
      section('function gearLabel(', 'function memberBanner('),
      section('function skillDetailsButton(', 'function showSkills('),
      section('const attackPreviewLabels', '(async () => {'),
    ].join('\n'),context);
    context.showLoadout(0,'passives','gladiator_P06');
    let preview;
    context.openSkillDetails = (_data, target, skill) => { preview = skill; assert.equal(target, member); };
    one(view,buttonText('詳細')).click();
    assert.equal(preview, data.skills.get('gladiator_P06'));
    assert.equal(member.equip.offhand, sub);
    one(view,buttonText('取り外す')).click();
    assert.match(one(view,n=>n.getAttribute('role')==='status').textContent,/所持品に戻しました.*二刀流/);
    assert.equal(member.equip.offhand,null);assert.equal(game.storage.gear[0],sub);
    context.showSlot(0,'offhand',view,()=>{});
    const candidate=one(view,hasClass('storage-grid')).children[0];
    assert.equal(candidate.getAttribute('disabled'),null, '装備不可でも性能は確認できる');
    assert.match(candidate.textContent,/二刀流（剣）.*習得してセット/);
    const before=JSON.stringify(game);candidate.click();assert.equal(JSON.stringify(game),before);
    const blockedDialog=one(document.body,node=>node.tag==='dialog');
    assert.equal(one(blockedDialog,buttonText('この装備に替える')).getAttribute('disabled'),'');
    blockedDialog.close();
    context.showLoadout(0,'passives','gladiator_P06');
    one(view,buttonText('＋ スキルを追加')).click();
    one(view,buttonText('装備する')).click();
    context.showSlot(0,'offhand',view,()=>{});
    const allowed=one(view,hasClass('storage-grid')).children[0];
    assert.equal(allowed.getAttribute('disabled'),null);allowed.click();
    one(document.body,buttonText('この装備に替える')).click();
    assert.equal(member.equip.offhand,sub);assert.equal(game.storage.gear.length,0);
  } finally { globalThis.document=oldDocument;globalThis.Node=oldNode;globalThis.window=oldWindow; }
});

test('盾の装備・能力パネルはセット済みの有効/無効と盾条件を表示する',()=>{
  const oldDocument=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=TestNode;globalThis.document={createElement:tag=>new TestNode(tag),createTextNode:text=>new TestNode('',text)};
  try{
    const data=realGameData(),game=createNewGame(data,defaultPartySpecs(data)),member=game.party[0];
    member.learned=['warrior_A10','knight_A10','thief_P07','knight_P06','paladin_P06'];
    member.loadout={actions:member.learned.slice(0,2),passives:member.learned.slice(2)};
    member.equip.weapon=character.makeGear(game,'sword_t1');
    const source=readFileSync(new URL('../js/pages/party-page.js',import.meta.url),'utf8');
    const code=source.slice(source.indexOf('function shieldSkillStatus('),source.indexOf('// ---------------- スキル装備・取り外し'));
    const context=vm.createContext({fixedEquipmentRun,data,el,...growth,skillSummary});vm.runInContext(code,context);
    assert.match(context.shieldSkillStatus(member).textContent,/攻守一体：セット済み・効果無効（盾が必要）/);
    member.equip.offhand=character.makeGear(game,'shield_t1');
    assert.match(context.shieldSkillStatus(member).textContent,/攻守一体：有効/);
    assert.match(context.shieldSkillStatus(member).textContent,/城塞の構え：セット済み・効果無効（大盾が必要）/);
    assert.match(context.shieldSkillStatus(member,true).textContent,/聖盾の心得：有効/);
    member.equip.offhand=character.makeGear(game,'great_shield_t1');
    assert.match(context.shieldSkillStatus(member,true).textContent,/大盾の心得：有効/);
    member.equip.weapon=character.makeGear(game,'greatsword_t1');
    assert.match(context.shieldSkillStatus(member,true).textContent,/大盾の心得：セット済み・効果無効/);
  }finally{globalThis.document=oldDocument;globalThis.Node=oldNode;}
});

// 能力画面と装備比較で同じ戦闘能力の名称を使用する。
test('戦闘能力の表示名は攻撃力・武技力・魔力・回復力に統一する', () => {
  const files = ['../js/pages/party-page.js', '../js/equipment-picker-model.js'];
  const labels = { normal: '攻撃力', subNormal: 'サブ攻撃力', weaponBase: '武技力', spell: '魔力', heal: '回復力' };
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const [id, label] of Object.entries(labels)) {
      assert.match(source, new RegExp("\\['" + id + "',\\s*'" + label + "'\\]"));
    }
    assert.doesNotMatch(source, /通常攻撃基礎|サブ通常基礎|武器技基礎|攻撃魔法基礎|回復基礎/);
  }
});

test('セットの実画面で種類変更、枠不足時の詳細、解除確認、遠征中の閲覧を維持する', () => {
  const { document: oldDocument, Node: oldNode, window: oldWindow } = globalThis;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', text),
    body: new TestNode('body') };
  globalThis.window = { scrollX: 0, scrollY: 200, scrollTo() {}, matchMedia: () => ({ matches: false }) };
  try {
    const data = realGameData(), game = createNewGame(data, defaultPartySpecs(data)), member = game.party[0];
    const skills = [...data.skills.values()].filter(s => s.isFinal).slice(0, 4);
    member.learned = skills.map(s => s.id);
    member.loadout = { actions: [], passives: [], ultimate: member.learned.slice(0, 3) };
    const session = { game, inDungeon: false, transactTown: fn => fn(game) };
    const calls = [];
    const view = (kind, learned = false) => loadoutView(data, session, 0,
      { kind, learned, filters: {}, selected: learned ? skills[3].id : skills[0].id }, {
        jobName: id => data.jobsById.get(id).name,
        detailsButton: (_, s) => el('button', { onclick: () => calls.push(s.id) }, '詳細'),
        switchKind: k => calls.push(k),
      });
    const root = view('ultimate');
    const tabs = all(root, n => n.getAttribute('role') === 'tab');
    assert.equal(tabs.length, 3);
    tabs.forEach(tab => tab.click());
    assert.deepEqual(calls, ['actions', 'passives']);
    assert.equal(one(view('passives'), hasClass('ls-clear')).getAttribute('disabled'), '');
    one(root, buttonText('詳細')).click();
    assert.equal(calls.pop(), skills[0].id);
    const learned = view('ultimate', true);
    one(learned, buttonText('詳細')).click();
    assert.equal(calls.pop(), skills[3].id);
    assert.equal(one(learned, buttonText('入れ替え')).getAttribute('disabled'), null);
    one(root, hasClass('ls-clear')).click();
    one(document.body, buttonText('キャンセル')).click();
    assert.equal(member.loadout.ultimate.length, 3);
    session.inDungeon = true;
    const locked = view('ultimate');
    for (const name of ['ls-clear', 'ls-arrow', 'ls-danger']) {
      assert.equal(one(locked, hasClass(name)).getAttribute('disabled'), '');
    }
    one(locked, buttonText('詳細')).click();
    assert.equal(calls.pop(), skills[0].id);
    session.inDungeon = false;
    one(root, hasClass('ls-clear')).click();
    one(document.body, buttonText('すべて外す')).click();
    assert.deepEqual(member.loadout.ultimate, []);
  } finally {
    globalThis.document = oldDocument; globalThis.Node = oldNode; globalThis.window = oldWindow;
  }
});
