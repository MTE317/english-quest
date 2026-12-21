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
import { describeSkillForUI } from '../js/skill-effects.js';
import { skillWeaponText } from '../js/ui/skill-presentation.js';
import { skillDetails } from '../js/ui/skill-details.js';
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
    const m = { ...initial, lv:10, job:s.job, ap:1000, learned:[s.id], skillLevels:{},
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
  assert.equal(count,2848);
});

test('Lv1比と付与率は別に表示。消費MPはキャラLvと装着中のパッシブを反映', () => {
  const m=fresh().party[0], blood=lookup('warrior-A05'), attack=lookup('warrior-A01'), save=lookup('warrior-P01');
  m.learned=[blood.id,attack.id,save.id]; m.lv=10; m.skillLevels={};
  assert.deepEqual(upgradePreview(data,m,blood).rows.slice(0,2),[
    {label:'基本威力※',before:'100%',after:'110%'},
    {label:'出血の基本付与率',before:'30%',after:'33%'},
  ]);
  assert.deepEqual(upgradePreview(data,m,attack).rows.at(-1),{label:'消費MP',before:'7',after:'7'});
  m.loadout.passives=[save.id];
  assert.deepEqual(upgradePreview(data,m,attack).rows.at(-1),{label:'消費MP',before:'6',after:'6'});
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
  function cast(target=0) {
    setPending(b,{type:'skill',skillId:s.id,target},null);
    assert.equal(resolvePending(data,g,b,true)?.blocked,undefined,s.id);
    return 10000-b.enemies[0].hp;
  }
  return {m,b,cast,reason:()=>actionOptions(data,g,b,0).skills[0].reason};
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
  assert.equal(multi.length,8);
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
  m.learned=[s.id];m.loadout.passives=[s.id];m.ap=100;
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
  assert.equal(saved.ap,75);
  assert.equal(effectiveSkill(data,saved,s).effect.rules.song_extend,2);
});

test('基本8職の詳細は本人の発動時の性能だけを表示し、未習得・習得済みともに保存情報を変更しない', () => {
  const base = skills.filter(s => data.jobsById.get(s.job).tier === 'base');
  assert.equal(new Set(base.map(s => s.job)).size, 8);
  assert.equal(base.length, 152);
  const initial = fresh().party[0];
  for (const s of base) {
    const source = structuredClone(s);
    for (let level = 0; level <= skillMaxLevel(s); level++) {
      const member = { ...initial, job:s.job, learned:level ? [s.id] : [], skillLevels:{[s.id]:level} };
      const before = structuredClone(member);
      const { rows, description } = skillDetails(data, member, s);
      const expected = effectiveSkill(data, member, s, { level:level || 1 });
      assert.equal(description, describeSkillForUI(data, expected, level || 1), s.id);
      assert.equal(rows.find(row => row.label === '消費MP')?.value,
        s.kind === 'passive' ? undefined : String(skillMp(data, member, s)), s.id);
      assert.doesNotMatch(JSON.stringify(rows), /NaN|Infinity|undefined|強化内容|Lv|AP/);
      if (!s.effect.dual_wield_types) assert.ok(rows.length > 0, s.name);
      assert.deepEqual(member, before);
    }
    assert.deepEqual(s, source);
  }
});

test('基礎威力・連撃・装備とパッシブ補正後の消費MPを数値で表示する', () => {
  const member = fresh().party[0];
  const attack = lookup('warrior-A01'), save = lookup('warrior-P01');
  const values = skill => Object.fromEntries(skillDetails(data, member, skill).rows.map(r => [r.label, r.value]));
  assert.deepEqual(values(attack), { 基礎威力:'1.2倍', 消費MP:'6' });
  member.lv = 10;
  member.learned = [attack.id,save.id];
  member.skillLevels = {[attack.id]:2};
  assert.deepEqual(values(attack), { 基礎威力:'1.32倍', 消費MP:'7', 補正前の消費MP:'6' });
  member.loadout.passives = [save.id];
  assert.equal(values(attack).消費MP, '6');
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
  assert.equal(values('報復の一撃').護衛直後の基礎威力, '1.8倍');
  assert.equal(values('再生の聖域')['継続回復（1回分）'], '0.4倍');
});
