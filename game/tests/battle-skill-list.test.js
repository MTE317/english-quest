import { expandedChoices } from '../js/battle.js';
import { playerSupport } from '../js/player-support-rules.js';
import { carrySummary } from '../js/item-carry.js';
import { battleItemCategory } from '../js/alchemy-v2.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { el } from '../js/dom.js';
import { effectiveSkill, skillMaxLevel, learnedSkillLevel } from '../js/growth.js';
import { skillSummary } from '../js/skill-effects.js';
import { skillIcon } from '../js/ui/skill-icons.js';
import { itemIcon } from '../js/ui/item-icons.js';

class TestNode {
  constructor(tag, text = '') { this.tag = tag; this.text = text; this.attrs = {}; this.children = []; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  set disabled(value) { if (value) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get disabled() { return 'disabled' in this.attrs; }
  set title(value) { this.attrs.title = String(value); }
  get title() { return this.attrs.title; }
  addEventListener(type, callback) { this.events[type] = callback; }
  append(child) { this.children.push(child); }
  get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
}
test('戦闘の6コマンドを順に表示し、スキル・奥義・道具を別々に選べる', () => {
  const oldDocument = globalThis.document, oldNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode('', String(text)) };
  try {
    const first = { id: 'warrior_A01', name: '剛断ち', mp: 3, kind: 'attack', effect: { base: 'weapon' } };
    const second = { id: 'warrior_A02', name: '旋風斬', mp: 6, effect: { levels: [{ mp: 6, effect: {} }, { mp: 6, effect: {} }] } };
    const ultimate = { id: 'warrior_U01', name: '天裂き', mp: 12, isFinal: true, effect: {} };
    const secondUltimate = { ...ultimate, id: 'knight_U01', name: '守護の誓い' };
    const thirdUltimate = { ...ultimate, id: 'white_mage_U01', name: '聖なる祈り' };
    const member = { name: 'A', mp: 3, learned: [first.id, second.id], skillLevels: { [second.id]: 2 } };
    const entries = [{ skill: first, reason: '' }, { skill: second, reason: 'MPが足りない' }];
    const opts = { skills: entries, ultimates: [ultimate, secondUltimate, thirdUltimate].map(skill => ({ skill, reason: 'EXが足りない', gauge: 20, max: 100, elements: ['fire'] })),
      flee: { reason: '', rate: .4 },
      items: [{ item: { id: 'potion', name: '回復薬', effect: 'heal_hp', description: 'HPを回復する。' }, count: 2, reason: '' }] };
    let panel, selection;
    const source = readFileSync(new URL('../js/ui/battle-view.js', import.meta.url), 'utf8');
    const start = source.indexOf('  function setCommandAvailability('), end = source.indexOf('  function chooseTarget(', start);
    const code = source.slice(start, end).replace(/^  const battleMp = .*;$/m, '');
    const context = vm.createContext({
      expandedChoices, playerSupport, battleItemCategory, carrySummary, el, effectiveSkill, skillMaxLevel, learnedSkillLevel, skillSummary, describeSkillEffect: () => '', skillIcon, itemIcon,
      data: { skills: new Map([first, second, ultimate, secondUltimate, thirdUltimate].map(skill => [skill.id, skill])), elements: new Map(),items:new Map([['potion',opts.items[0].item]]) },
      run:{itemCarry:{version:1,initial:{potion:2}}}, g: { party: [member],items:{potion:2} }, b: { turn: { i: 0 }, enemies: [{ hp: 1 }] }, actionOptions: () => opts,
      panel: { inert: false },
      drawField() {}, battleMp: skill => skill.mp,
      chooseTarget: (action, sub) => { selection = { ...action, sub }; },
      showPanel: (title, contents, options) => { panel = { title, contents, options }; },
    });
    vm.runInContext(code, context);
    context.showCommand();
    const controls = panel.contents.find(node => node?.className === 'battle-commands').children;
    assert.ok(controls.every(button => button.textContent === ''));
    assert.deepEqual(controls.map(button => button.attrs['aria-label']), ['攻撃', '防御', 'スキル', '奥義', '道具', '逃亡']);
    assert.deepEqual(controls.map(button => button.children[0].attrs['data-command-icon']), ['attack', 'guard', 'skill', 'ultimate', 'item', 'flee']);
    assert.ok(controls.every(button => button.children[0].attrs['aria-hidden'] === 'true'));
    assert.ok(!('disabled' in controls[1].attrs));
    // 入場中・初回手番未確定の状態ではクリックしても操作しない。
    context.panel.inert = true;
    controls[1].events.click();
    assert.equal(selection, undefined);
    context.panel.inert = false;
    const initialTurn = context.b.turn;
    context.b.turn = null;
    controls[1].events.click();
    assert.equal(selection, undefined);
    context.b.turn = initialTurn;
    controls[1].events.click();
    assert.equal(selection.type, 'redesignGuard');
    const actionList = () => panel.contents.find(node => node?.className === 'battle-action-list').children;
    controls[2].events.click();
    assert.equal(panel.title, 'スキル');
    const choices = actionList();
    assert.equal(choices.length, 2);
    assert.equal(choices[0].children[0].textContent, '剛断ち');
    assert.equal(choices[0].children[1].textContent, '消費MP 3');
    assert.equal(choices[0].children[2].textContent, '敵1体に強力な武器攻撃。');
    assert.equal(choices[1].children[0].textContent, '旋風斬 Lv2');
    assert.equal(choices[1].children[2].textContent, '敵3体までに武器攻撃。 ／ MPが足りない');
    assert.ok('disabled' in choices[1].attrs);
    const iconOf = choice => choice.children.find(node => node.className === 'battle-list-icon').children[0].children[0];
    assert.equal(iconOf(choices[0]).attrs['data-skill-icon'], 'physical-blunt');
    assert.equal(iconOf(choices[0]).attrs.width, '32');
    assert.equal(iconOf(choices[0]).attrs.height, '32');
    controls[3].events.click();
    assert.equal(panel.title, '奥義');
    const [finalChoice] = actionList();
    assert.equal(actionList().length, 3);
    assert.equal(finalChoice.children[0].textContent, '天裂き');
    assert.equal(finalChoice.children[1].textContent, 'EX 20/100・消費MP 12');
    assert.match(finalChoice.children[2].textContent, /EXが足りない/);
    assert.ok('disabled' in finalChoice.attrs);
    assert.equal(iconOf(finalChoice).attrs['data-skill-icon'], 'ultimate');
    for (const entry of opts.ultimates) { entry.reason = ''; entry.gauge = 100; }
    controls[3].events.click();
    actionList()[0].events.click();
    assert.equal(panel.title, '天裂きの属性');
    panel.options.back();
    assert.equal(panel.title, '奥義');
    actionList()[0].events.click();
    actionList()[0].events.click();
    assert.deepEqual(selection, { type: 'skill', skillId: ultimate.id, element: 'fire', sub: 'ultimate' });
    controls[3].events.click();
    actionList()[2].events.click();
    assert.equal(panel.title, '聖なる祈りの属性');
    actionList()[0].events.click();
    assert.deepEqual(selection, { type: 'skill', skillId: thirdUltimate.id, element: 'fire', sub: 'ultimate' });
    opts.ultimates = [];
    controls[3].events.click();
    assert.equal(panel.contents[1].textContent, '奥義を装備していません。');
    controls[4].events.click();
    assert.equal(panel.title, '道具');
    assert.equal(panel.options.detail.textContent,'持ち込み残り 2個');
    const items = actionList();
    assert.equal(items[0].children[1].textContent, '×2');
    assert.equal(items[0].children[2].textContent, 'HPを回復する。');
    const itemSprite = items[0].children.find(node => node.className === 'battle-list-icon').children[0];
    assert.equal(itemSprite.attrs['data-item-icon'], 'hp');
    assert.equal(itemSprite.attrs['aria-hidden'], 'true');

    opts.items.push({item:{id:'return_feather',name:'帰還の羽',effect:'return_town',description:'戦闘外専用'},count:3,reason:'戦闘では使えない'});
    opts.items.push({item:{id:'smoke_ball',name:'煙玉',effect:'escape',description:'逃走'},count:3,reason:''});
    controls[4].events.click();
    const filters=panel.contents.find(node=>node?.className==='row');
    assert.ok(filters);
    assert.deepEqual(filters.children.map(n=>n.textContent),['すべて','回復','その他']);
    assert.equal(actionList().length,2);
    filters.children[2].events.click();
    assert.equal(actionList().length,1);
    assert.equal(actionList()[0].children[0].textContent,'煙玉');
    actionList()[0].events.click();
    assert.deepEqual(selection,{type:'item',itemId:'smoke_ball',sub:'item'});
    filters.children[1].events.click();
    assert.equal(actionList()[0].children[0].textContent,'回復薬');
    // The details button is a sibling of the command, even when casting is disabled.
    context.data.jobsById = new Map([['warrior', {name:'戦士'}]]);
    second.job = 'warrior';
    let inspected;
    context.openSkillDetails = (d, m, s, button, battle) => { inspected = {m,s,button,battle}; };
    controls[2].events.click();
    const [use, details] = actionList()[1].children;
    assert.ok('disabled' in use.attrs);
    assert.ok(!('disabled' in details.attrs));
    assert.equal(details.attrs['aria-label'], '旋風斬の詳細');
    const previous = selection;
    details.events.click({currentTarget:details});
    assert.deepEqual(inspected,{m:member,s:second,button:details,battle:context.b});
    assert.equal(selection, previous);
    opts.flee = { reason: '逃げられない', rate: 0 };
    context.showCommand();
    const blockedFlee = panel.contents.find(node => node?.className === 'battle-commands').children[5];
    assert.ok('disabled' in blockedFlee.attrs);
    assert.equal(blockedFlee.textContent, '');
    assert.equal(blockedFlee.attrs.title, '逃亡：逃げられない');
  } finally { globalThis.document = oldDocument; globalThis.Node = oldNode; }
});
