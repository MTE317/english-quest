import { displayMultiplier } from '../js/ui-number-format.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dataPath, MemoryStorage } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { actionOptions, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../js/battle.js';
import { maxMp, maxHp } from '../js/character.js';
import { skillMaxLevel, upgradeSkill, effectiveSkill } from '../js/growth.js';
import { skillEquipmentBlock } from '../js/skill-equipment.js';
import { masterDamageBonus } from '../js/job-combat.js';
import { describeSkillForUI, skillSummary } from '../js/skill-effects.js';
import { skillWeaponText } from '../js/ui/skill-presentation.js';
import { openSkillDetails, skillDetails } from '../js/ui/skill-details.js';
import { upgradePreview } from '../js/ui/skill-upgrade.js';

const original = globalThis.fetch;
let data;
try {
  globalThis.fetch = async url => {
    try { return new Response(await readFile(dataPath(new URL(url).pathname.split('/').at(-1)))); }
    catch (err) { if (err.code === 'ENOENT') return new Response(null, {status:404}); throw err; }
  };
  data = await loadGameData();
} finally { globalThis.fetch = original; }
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const skills = [...data.skills.values()];
const lookup = id => data.skills.get('V2-' + id);
const gear = kind => ({ id: [...data.equipment.values()].find(e => e.kind === kind).id });

test('全職の強化前後に変化を表示し、実際のAP支出・戦闘MPに一致する', () => {
  const initial = fresh().party[0];
  let count = 0;
  for (const s of skills) {
    const m = { ...initial, lv:10, job:s.job, ap:s.effect.levels.reduce((sum,row)=>sum+row.ap,0), learned:[s.id], skillLevels:{},
      loadout:{actions:[],passives:[],ultimate:[]} };
    const source = structuredClone(s);
    for (let level = 1; level < skillMaxLevel(s); level++) {
      const before = structuredClone(m);
      const view = upgradePreview(data,m,s);
      assert.deepEqual(m,before);
      const key = s.id + ' Lv' + level;
      assert.equal(view.level,level,key);
      assert.ok(view.rows.some(row => row.before !== row.after),key);
      assert.doesNotMatch(JSON.stringify(view),/NaN|undefined|Infinity/,key);
      const mp = view.rows.find(r => r.label === '消費MP');
      if (s.kind === 'passive') assert.equal(mp,undefined,key);
      else assert.equal(mp.before,String(skillMp(data,m,s)),key);
      upgradeSkill(data,m,s.id);
      assert.equal(m.ap,before.ap - s.effect.levels[level-1].ap,key);
      if (mp) assert.equal(mp.after,String(skillMp(data,m,s)),key);
      count++;
    }
    assert.equal(upgradePreview(data,m,s),null);
    assert.deepEqual(s,source);
  }
  assert.equal(count,2937);
});

test('Lv1比と付与率は別に表示。消費MPはキャラLvと装着中のパッシブを反映', () => {
  const m=fresh().party[0], blood=lookup('warrior-A05'), attack=lookup('warrior-A01'), save=lookup('warrior-P01');
  m.learned=[blood.id,attack.id,save.id]; m.lv=10; m.skillLevels={};
  assert.deepEqual(upgradePreview(data,m,blood).rows.slice(0,2),[
    {label:'基本威力※',before:'100%',after:'110%'},
    {label:'出血の基本付与率',before:'30%',after:'33%'},
  ]);
  assert.deepEqual(upgradePreview(data,m,attack).rows.at(-1),{label:'消費MP',before:'6',after:'6'});
  m.loadout.passives=[save.id];
  assert.deepEqual(upgradePreview(data,m,attack).rows.at(-1),{label:'消費MP',before:'5',after:'5'});
  assert.equal(upgradePreview(data,m,save).mpRate,true);
});

function scenario(s, level=1, passive=null) {
  const g=fresh(), m=g.party[0];
  m.job=s.job; m.lv=10; m.learned=[s.id]; m.skillLevels={[s.id]:level};
  m.loadout={actions:s.isFinal?[]:[s.id],passives:[],ultimate:s.isFinal?[s.id]:[]};
  if (passive) { m.learned.push(passive.id); m.loadout.passives.push(passive.id); }
  if (s.effect.weapons?.length) {
    const kind=s.effect.weapons[0];
    m.equip.weapon=kind==='none'?null:gear(kind);
  }
  const enemy={...makeEnemy(data,'slime'),hp:10000,maxHp:10000,evasion:0};
  const b=createBattle(data,g,{enemies:[enemy],seed:41});
  b.queue=[{side:'ally',i:0}]; nextTurn(data,g,b);
  m.ultimateGauge=100; m.mp=500; m.hp=500;
  if(s.id==='V2-machinist-A90')b.allies[0].machine={industry:true,hp:100,maxHp:100,remaining:3,mode:'attack',modeBonus:0,base:100};
  function cast(target=0) {
    setPending(b,{type:'skill',skillId:s.id,target},null);
    assert.equal(resolvePending(data,g,b,true)?.blocked,undefined,s.id);
    return 10000-b.enemies[0].hp;
  }
  return {g,m,b,cast,reason:()=>actionOptions(data,g,b,0).skills[0].reason};
}

test('清めの光・浄化の雨の低燃費化と各人の治療数を戦闘で確認', () => {
  for (const s of [lookup('white_mage-A03'),lookup('white_mage-A11')]) {
    for (const level of [1,2,3]) {
      const {m,b,cast}=scenario(s,level);
      for (const i of [1,2]) b.allies[i].statuses={poison:{turns:3},burn:{turns:3},blind:{turns:3}};
      const mp=m.mp;
      cast(1);
      const n=level===3?2:1;
      assert.equal(mp-m.mp,Math.ceil((s.mp-(level>1?1:0))*1.135));
      assert.equal(Object.keys(b.allies[1].statuses).length,3-n);
      assert.equal(Object.keys(b.allies[2].statuses).length,s.kind==='cure_all'?3-n:3);
      assert.match(describeSkillForUI(data,effectiveSkill(data,m,s)),new RegExp(n+'種類治す'));
    }
  }
});

test('全連撃と奥義に連撃の極意・闘気暴走が効き、HPの支払いは技ごとに1回', () => {
  const multi=skills.filter(s=>s.effect.hits?.length>1);
  assert.equal(multi.length,9);
  for (const s of [...multi,lookup('warrior-A01')]) {
    const base=scenario(s).cast();
    const improved=scenario(s,1,lookup('monk-P06')).cast();
    const {m,cast}=scenario(s,1,lookup('monk-P10'));
    const hp=m.hp, fury=cast();
    if (multi.includes(s)) {
      assert.ok(fury>improved && improved>base,s.id);
      assert.equal(hp-m.hp,Math.ceil(maxHp(data,m)*.05),s.id);
    } else {
      assert.equal(fury,base); assert.equal(improved,base); assert.equal(hp,m.hp);
    }
  }
});

test('発動条件の説明とメニューの可否が一致し、盾返しにも盾条件を表示する', () => {
  const cases=[
    ['gladiator-A09',/盾/,({m})=>{m.equip.offhand=gear('shield');}],
    ['dancer-A06',/直前.*舞/,({b})=>{b.allies[0].supportLastDance='V2-dancer-A02';}],
    ['necromancer-A02',/魂を1つ消費して/,({b})=>{b.allies[0].soul=1;}],
    ['bounty_hunter-A07',/追跡中/,({b})=>{b.allies[0].soulMark={target:0,turns:2};}],
    ['jester-A09',/囮の展開/,({b})=>{b.allies[0].decoy={hp:50,target:0,remaining:2};}],
    ['dragoon-A06',/跳躍技能のセット/,({m})=>{
      const jump=skills.find(s=>s.kind==='jump'&&!s.isFinal);
      m.equip.weapon=gear('spear'); m.learned.push(jump.id); m.loadout.actions.push(jump.id);
    }],
    ['gambler-A03',/賭け技能のセット/,({m})=>{
      const gamble=lookup('gambler-A06');m.learned.push(gamble.id);m.loadout.actions.push(gamble.id);
    }],
  ];
  for(const [id,pattern,enable] of cases) {
    const s=lookup(id), x=scenario(s);
    x.m.equip.offhand=null;
    assert.match(describeSkillForUI(data,s),pattern);
    assert.ok(x.reason(),id);
    if(id==='gladiator-A09') {
      assert.match(skillWeaponText(data,s),/盾/);
      assert.match(skillEquipmentBlock(data,x.m,s),/盾/);
    }
    enable(x);
    assert.equal(x.reason(),'',id);
  }
  const order=lookup('pirate-A02'), x=scenario(order);
  assert.match(describeSkillForUI(data,order),/初巡/);
  assert.equal(x.reason(),'');x.b.round=2;assert.match(x.reason(),/初巡/);
});

test('延長パッシブはLv2から最大MPを増やし、Lv3の強化とともに保存再開で維持する',()=>{
  const g=fresh(),m=g.party[4],s=lookup('bard-P01');
  m.learned=[s.id];m.loadout.passives=[s.id];m.ap=s.effect.levels[0].ap+s.effect.levels[1].ap;
  const start=maxMp(data,m);
  upgradeSkill(data,m,s.id);
  assert.ok(maxMp(data,m)>start);
  const mp=maxMp(data,m);
  upgradeSkill(data,m,s.id);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.ok(session.startNew(g));
  const loaded=new GameSession({storage});
  normalizeGame(data,loaded.game);
  const saved=loaded.game.party[4];
  assert.equal(maxMp(data,saved),mp);
  assert.equal(saved.ap,0);
  assert.equal(effectiveSkill(data,saved,s).effect.rules.song_extend,2);
});

test('全50職の詳細は本人の発動時の性能だけを表示し、未習得・習得済みともに保存情報を変更しない', () => {
  assert.equal(new Set(skills.map(s => s.job)).size, 50);
  assert.equal(skills.length, 895);
  const initial = fresh().party[0];
  for (const s of skills) {
    let previous;
    const source = structuredClone(s);
    for (let level = 0; level <= skillMaxLevel(s); level++) {
      const member = { ...initial, job:s.job, learned:level ? [s.id] : [], skillLevels:{[s.id]:level} };
      const before = structuredClone(member);
      const { rows, description, conditions, extra, cures } = skillDetails(data, member, s);
      const expected = effectiveSkill(data, member, s, { level:level || 1 });
      if (rows.some(row => row.label === '恐怖の持続（通常敵）')) {
        assert.match(description, /恐怖/);
        assert.doesNotMatch(description, /3行動/);
      }
      assert.equal(description, skillSummary(data, expected, level || 1), s.id);
      assert.doesNotMatch(description, /[0-9０-９%％＋×]|[A-Z]{3}|undefined|NaN|。。|のの|（）/, s.id);
      assert.ok(description.endsWith('。') && description.length <= 65, s.id);
      assert.doesNotMatch(JSON.stringify({conditions,extra,cures}), /NaN|undefined|Infinity/, s.id);
      assert.equal(new Set(conditions.map(row => row.label)).size, conditions.length, s.id);
      assert.equal(rows.find(row => row.label === '消費MP')?.value,
        s.kind === 'passive' ? undefined : String(skillMp(data, member, s)), s.id);
      assert.doesNotMatch(JSON.stringify(rows), /NaN|Infinity|undefined|強化内容|Lv|AP/);
      if (!s.effect.dual_wield_types) assert.ok(rows.length > 0, s.name);
      assert.ok(rows.every(row => row.label && row.value), s.id);
      assert.equal(new Set(rows.map(row => row.label)).size, rows.length, s.id);
      if (level === 1) assert.deepEqual(rows, previous, s.id);
      if (level > 1 && JSON.stringify(rows) === JSON.stringify(previous)) {
        const prior = {...member, skillLevels:{[s.id]:level-1}};
        const upgrade = upgradePreview(data, prior, s);
        assert.ok(upgrade.rows.some(r=>r.after.includes('微増')||r.after.includes('微減')), s.id+' Lv'+level);
      }
      for (const {value} of rows) assert.doesNotMatch(value, /\d+\.\d+%|\d+\.\d{3,}倍|\d+\.\d+pt/, s.id+' Lv'+level);
      previous = rows;
      assert.deepEqual(member, before);
    }
    assert.deepEqual(s, source);
  }
});

test('基礎威力・連撃・装備とパッシブ補正後の消費MPを数値で表示する', () => {
  const member = fresh().party[0];
  const attack = lookup('warrior-A01'), save = lookup('warrior-P01');
  const values = skill => Object.fromEntries(skillDetails(data, member, skill).rows.map(r => [r.label, r.value]));
  const affinity={ '命中補正':'±0%', '属性の扱い':'物理固定・斬撃','得意武器':'剣・大剣・斧 100% ／ その他 90%'};
  assert.deepEqual(values(attack), { 基礎威力:'1.2倍', 消費MP:'5', ...affinity });
  member.lv = 10;
  member.learned = [attack.id,save.id];
  member.skillLevels = {[attack.id]:2};
  assert.deepEqual(values(attack), { 基礎威力:'1.32倍', 消費MP:'6', 補正前の消費MP:'5', ...affinity });
  member.loadout.passives = [save.id];
  assert.equal(values(attack).消費MP, '5');
  const combo = values(skills.find(s => s.name === '百裂天衝'));
  assert.equal(combo['基礎威力（全段合計）'], '3.6倍');
  assert.equal(combo.連撃の内訳, '0.9倍 × 4回');
});

test('能力値の増減・確率の加算幅・条件付き効果・代償の単位を区別する', () => {
  const member = fresh().party[0];
  const values = name => Object.fromEntries(
    skillDetails(data, member, skills.find(s => s.name === name)).rows.map(r => [r.label, r.value]));
  assert.deepEqual(values('武芸の基礎'), { 力:'+10%', 最大HP:'+10%' });
  assert.deepEqual(values('逃げ足'), { 素早さ:'+40%', 防御力:'-25%' });
  assert.equal(values('軽業').回避率, '+10pt');
  assert.equal(values('戦技の心得').対象スキルの消費MP, '-15%');
  assert.equal(values('眠り薬').睡眠の基本付与率, '60%');
  assert.equal(values('盾打ち')['状態異常補正後（耐性なし）'], '45%');
  assert.equal(values('闘気暴走').HP消費, '最大HPの5%');
  assert.equal(values('報復の一撃').護衛直後の基礎威力, '2.07倍');
  assert.equal(values('再生の聖域')['継続回復（1回分）'], '0.4倍');
});

test('追加職の詳細は固有効果・倍率・消費・補正を区別し、内部の上限値や重複参照を表示しない', () => {
  const values = id => {
    const s = lookup(id);
    const member = { ...initial, job:s.job };
    return Object.fromEntries(skillDetails(data, member, s).rows.map(r => [r.label, r.value]));
  };
  const initial = fresh().party[0];
  assert.equal(values('dragoon-A02').跳躍威力, '2.4倍');
  assert.equal(values('dark_knight-A01').HP消費, '最大HPの10%');
  assert.equal(values('dark_knight-A03')['恐怖の持続（通常敵）'], '2行動');
  assert.equal(values('ninja-U01')['基礎威力（全段合計）'], '3.2倍');
  assert.equal(values('executioner-A07')['敵HP30%以下の倍率'], '1.5倍');
  assert.equal(values('apothecary-U01').治療数, '対象すべて');
  assert.equal(values('dancer-A09')['守りの舞の後・回避率'], '+10pt');
  assert.equal(values('cook-P06').初巡の素早さ, '-30%');
  assert.equal(values('necromancer-A02').魂の消費, '1個');
  assert.equal(values('merchant-A05').次の消費MP, '-50%');
  assert.equal(values('astrologer-U01').全体攻撃の基礎威力, '2倍');
  assert.equal(values('gambler-A02').成功時の基礎威力, '2.4倍');
  assert.equal(values('gambler-A02').失敗時の基礎威力, '0.6倍');
  assert.deepEqual(values('gambler-P06'), { 会心ダメージ:'+40%', 非会心ダメージ:'-25%' });
  assert.equal(values('machinist-A01').毎巡の基礎威力, '0.4倍');
  assert.equal(values('machinist-A08').機械の耐久消費, '最大耐久の20%');
  assert.equal(values('demon_lord-P06').攻撃魔法の消費MP, '+30%');
  assert.equal(values('saint-U01').蘇生時のHP, '最大HPの50%');
});

test('一覧と詳細を分け、巡・行動・治療範囲・HP条件を別々に確認できる', () => {
  const m = fresh().party[0];
  const read = (id, battle) => skillDetails(data, m, lookup(id), battle);
  const conditions = (id, battle) => Object.fromEntries(read(id, battle).conditions.map(r => [r.label, r.value]));
  assert.equal(conditions('warrior-A06').強化の持続, '発動した巡とその後の4巡');
  const legacy = createBattle(data, fresh(), {enemies:[makeEnemy(data,'slime')], seed:317});
  legacy.turn = {side:'ally', i:0};
  delete legacy.playerSupportRules;
  assert.equal(conditions('warrior-A06', legacy).効果の持続, '3行動');
  assert.equal(conditions('warrior-U01').弱体の持続, '発動した巡とその後の5巡');
  assert.equal(conditions('knight-U01').護衛の持続, '3行動');
  assert.equal(conditions('knight-P01').護衛の上限, '1巡に2回');
  assert.equal(conditions('dark_knight-P04').残りHPの条件, '自分のHPが30%以下');
  assert.equal(conditions('black_mage-P04').残りMPの条件, '自分のMPが75%以上');
  assert.equal(conditions('shrine_maiden-U01').継続回復の回数, '3回');
  assert.equal(conditions('jester-U01').障壁の持続, '3行動');
  assert.deepEqual(read('white_mage-A10').cures, ['呪い', '魔力漏出', '死の宣告']);
  assert.doesNotMatch(read('hunter-A03').extra.join(''), /刺突部分だけが30%|ダメージ.*30%/);
  assert.match(read('hunter-A04').extra.join(''), /30%強くなる/);
  assert.equal(conditions('puppeteer-A03').防御型の持続, '3行動');
  assert.match(read('puppeteer-A03').extra.join(''), /最大耐久の15%/);
  assert.match(read('puppeteer-A05').extra.join(''), /1回だけ20%軽減.*満タン/);
  assert.match(read('archaeologist-A08').extra.join(''), /無効/);
  assert.match(read('witch-A01').extra.join(''), /追撃せず/);
  assert.match(read('pirate-U01').extra.join(''), /重複はない/);
});

test('戦闘中に詳細を開閉しても行動やMPは変わらず、元のボタンにフォーカスが戻る', () => {
  const old = { document:globalThis.document, Node:globalThis.Node };
  let modal, focused;
  class Element {
    constructor(text = '') { this.text = text; this.children = []; }
    get textContent() { return this.text + this.children.map(item => item.textContent).join(''); }
    setAttribute(key,value) { this[key] = value; }
    addEventListener(type,listener) { this['on' + type] = listener; }
    append(child) { this.children.push(child); }
    showModal() { modal = this; }
    close() { this.onclose(); }
    remove() { modal = null; }
  }
  try {
    globalThis.Node = Element;
    globalThis.document = { body:new Element(), createElement:()=>new Element(), createTextNode:t=>new Element(t) };
    const game = fresh(), member = game.party[0];
    const battle = createBattle(data,game,{enemies:[makeEnemy(data,'slime')],seed:12});
    battle.turn = {side:'ally', i:0};
    const before = structuredClone({game,battle});
    for (const [id, pattern] of [['warrior-A03', /効果と消費.*ゴーレム.*条件と持続.*4巡/],
        ['warrior-U01', /奥義ゲージ満タン.*5巡/], ['knight-P01', /HP30%以下の味方/],
        ['white_mage-A10', /治療できる状態異常.*死の宣告/]]) {
      const opener = {focus(){focused = this;}};
      const s = lookup(id);
      openSkillDetails(data,member,s,opener,battle);
      assert.match(modal.textContent,pattern);
      if (s.kind !== 'passive') assert.ok(modal.textContent.includes('消費MP'+skillMp(data,member,s,{battle,actor:0})));
      modal.children[0].children.at(-1).onclick();
      assert.equal(modal, null);
      assert.equal(focused, opener);
      assert.deepEqual({game,battle},before);
    }
  } finally {
    Object.assign(globalThis,old);
  }
});

test('報復の一撃の護衛中・護衛直後の表示倍率は実戦の加算値と一致する', () => {
  const s=lookup('knight-A08');
  for (let level=1; level<=skillMaxLevel(s); level++) {
    const {g,m,b}=scenario(s,level);
    const actual=effectiveSkill(data,m,s);
    const values=Object.fromEntries(skillDetails(data,m,s).rows.map(r=>[r.label,r.value]));
    const neutral=masterDamageBonus(data,g,b,0,0,actual);
    const value=bonus=>displayMultiplier(actual.effect.m*(1+bonus-neutral));
    b.allies[0].masterCover={remaining:2,targetIndex:1};
    assert.equal(values.護衛中の基礎威力,value(masterDamageBonus(data,g,b,0,0,actual)),s.id+' Lv'+level);
    delete b.allies[0].masterCover;
    b.allies[0].lastCoverClock=b.actionClock;
    assert.equal(values.護衛直後の基礎威力,value(masterDamageBonus(data,g,b,0,0,actual)),s.id+' Lv'+level);
    b.allies[0].masterCover={remaining:2,targetIndex:1};
    assert.equal(value(masterDamageBonus(data,g,b,0,0,actual)),
      Math.max(parseFloat(values.護衛中の基礎威力),parseFloat(values.護衛直後の基礎威力))+'倍');
  }
  const plain=scenario(s),guard=scenario(s);
  guard.b.allies[0].masterCover={remaining:2,targetIndex:1};
  assert.ok(guard.cast()>plain.cast(),'護衛中の補正が実戦でも適用される');
});

test('別の武器技直後の連携は同じ敵への弱体と別の敵への命中を分けて表示する',()=>{
  const s=lookup('monk-A06'),m=fresh().party[0];
  const values=Object.fromEntries(skillDetails(data,m,s).rows.map(r=>[r.label,r.value]));
  assert.equal(values['別の武器技直後・同じ敵の素早さ'],'-10%');
  assert.equal(values['別の武器技直後・別の敵への命中率'],'+10%');
});
