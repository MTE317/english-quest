import { displayEffectText } from '../js/ui-number-format.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { createBattle, makeEnemy, nextTurn, setPending, resolvePending } from '../js/battle.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { describeSkillForUI, skillSummary } from '../js/skill-effects.js';
import { skillSummaries } from '../js/skill-summaries.js';
import { skillConditions } from '../js/ui/skill-conditions.js';
import { maxHp } from '../js/character.js';

const data = await loadPublicGameData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const pct = x => String(Number((x * 100).toFixed(6))) + '%';
const number = x => String(Number(x.toFixed(6)));

test('公開50職895技能の全強化段階で、説明・短い説明を実行データから例外なく取得できる', ()=>{
  const game = fresh();
  const catalog = [...data.skills.values()].filter(s => s.id.startsWith('V2-'));
  assert.equal(catalog.length,895);
  assert.equal(new Set(catalog.map(s=>s.job)).size,50);
  assert.deepEqual(new Set(catalog.map(s=>s.id)),new Set(Object.keys(skillSummaries)));
  let levels=0;
  for (const skill of catalog) for(let level=1; level<=skillMaxLevel(skill);level++) {
    const effective=effectiveSkill(data,game.party[0],skill,{level});
    const snapshot=structuredClone(effective);
    for(const description of [describeSkillForUI(data,effective,level),skillSummary(data,effective,level)]) {
      assert.ok(description?.trim(),skill.id+' Lv'+level);
      assert.doesNotMatch(description,/undefined|NaN|説明はありません/, skill.id+' Lv'+level);
    }
    assert.deepEqual(effective,snapshot,skill.id+' Lv'+level);
    levels++;
  }
  assert.equal(levels,3832);
});

const checks = {
  'knight-P90': (e,v)=> ['反撃ダメージを20%下げ','次に自分が受ける直接攻撃を'+pct(v)],
  'thief-A90': (e,v)=> ['命中＋'+v+'pt'],
  'white_mage-A90': (e,v)=> ['合計'+number(v)+'倍を先に選んだ人へ'+number(v*.6)+'倍、次へ'+number(v*.4)+'倍'],
  'bard-P90': (e,v)=> ['消費MPを'+pct(v)],
  'paladin-A90': (e,v)=> [number(v)+'倍の加護','一度30%軽減'],
  'berserker-A90': e=> ['威力'+number(e.m)+'倍'],
  'samurai-A90': e=> [number(e.m)+'倍の単体斬撃'],
  'gladiator-A90': e=> ['指名相手へ'+number(e.m)+'倍','別の敵がいれば一体を選んで0.80倍'],
  'warrior_monk-P90': (e,v)=> ['各最大HPの'+pct(v)],
  'ascetic-A90': (e,v)=> ['二段目以降の被害を'+pct(v)],
  'executioner-P90': (e,v)=> ['防御無視＋'+number(v*100)+'pt'],
  'assassin-A90': e=> ['単体刺突'+number(e.m)+'倍',number(e.rules.sleepPower)+'倍に置き換え'],
  'pirate-P90': (e,v)=> ['消費MPを'+pct(v)],
  'spellblade-A90': e=> ['紋属性'+number(e.m/2)+'倍','武器由来'+number(e.m/2)+'倍'],
  'onmyoji-A90': (e,v)=> ['各基礎'+pct(v)],
  'puppeteer-A90': e=> ['無属性'+number(e.m)+'倍'],
  'dancer-A90': (e,v)=> ['防御力＋'+pct(v)+'と力＋'+pct(v)],
  'gambler-P90': (e,v)=> ['成功時の倍率を'+number(v)+'倍'],
  'apothecary-A90': (e,v)=> ['次回相当の'+pct(v)],
  'machinist-A90': e=> ['打撃'+number(e.m*e.hits[0])+'倍を三発'],
  'demon_lord-A90': e=> ['基本威力'+number(e.m)+'倍に、換算した','上限'+number(e.m+.9)+'倍'],
  'sword_saint-A90': e=> ['二段階で'+number(e.m)+'倍、三段階で'+number(e.rules.thirdPower)+'倍'],
  'sage-A90': e=> ['敵単体に'+number(e.m)+'倍'],
  'saint-A90': (e,v)=> ['HP'+pct(v)+'で蘇生'],
  'overlord-P90': (e,v)=> ['最大HP'+pct(v)+'の障壁'],
  'sword_saint-A02': e=> ['剣・刀なら威力'+pct(e.rules.legendFirst.counter)+'、ほかは'+pct(e.rules.legendFirst.counter*.9)],
  'dancer-A03': e=> ['基本成功率'+pct(e.st[1])],
};

for(const [key,check] of Object.entries(checks))test(key+' の具体的な威力・率・消費は最大段階に固定されず実行段階と一致する',()=>{
  const g=fresh(),skill=data.skills.get('V2-'+key);
  for(let level=1;level<=skillMaxLevel(skill);level++){
    const s=effectiveSkill(data,g.party[0],skill,{level});
    const description=describeSkillForUI(data,s,level);
    for(const fragment of check(s.effect,s.effect.rules?.expansion))
      assert.ok(description.includes(displayEffectText(fragment)),level+': '+fragment+' ≠ '+description);
  }
});

function monkState(seed) {
  const g=fresh(), m=g.party[0], skillIds=['V2-monk-A01','V2-monk-A06'];
  Object.assign(m,{job:'monk',visitedJobs:['monk'],lv:25,mp:500,learned:skillIds,
    loadout:{actions:skillIds,passives:[],ultimate:[]},skillLevels:{}});
  m.hp=maxHp(data,m);
  const b=createBattle(data,g,{seed,enemies:[0,1].map(()=>({...makeEnemy(data,'slime'),
    hp:99999,maxHp:99999,evasion:0,def:0,statusAffinity:{}}))});
  function cast(skillId,target) {
    b.queue=[{side:'ally',i:0}];nextTurn(data,g,b);
    setPending(b,{type:'skill',skillId,target},{answerIndex:0});
    const result=resolvePending(data,g,b,true);
    assert.ok(!result.blocked,result.blocked);
  }
  return {g,m,b,cast};
}

test('崩し蹴りの素早さ低下は別の武器技と同じ対象への追撃だけ。別対象には適用しない',()=>{
  let matched=0, different=0;
  for (let seed=11; seed<=22; seed++) {
    for(const target of [0,1]) {
      const {b,cast}=monkState(seed);
      cast('V2-monk-A01',0);
      cast('V2-monk-A06',target);
      const debuffs=b.enemies[target].masterDebuffs??{};
      if(debuffs['V2-monk-A06:def']) {
        if(target===0) {
          assert.equal(debuffs['V2-monk-A06:spd']?.value,.10);
          matched++;
        } else {
          assert.equal(debuffs['V2-monk-A06:spd'],undefined);
          different++;
        }
      }
    }
  }
  assert.ok(matched>0&&different>0,JSON.stringify({matched,different}));
  const {m}=monkState(11);
  const s=effectiveSkill(data,m,data.skills.get('V2-monk-A06'));
  for (const description of [describeSkillForUI(data,s),skillSummary(data,s)]) {
    assert.match(description,/同じ敵なら/);
    assert.match(description,/別の敵なら命中率が上がる/);
  }
});

test('返し刃の詳細補足と実際の反撃予約は、強化段階の威力を共有する',()=>{
  for (const level of [1,5]) {
    const g=fresh(), m=g.party[0], id='V2-sword_saint-A02';
    Object.assign(m,{job:'sword_saint',visitedJobs:['sword_saint'],lv:25,mp:500,learned:[id],
      loadout:{actions:[id],passives:[],ultimate:[]},skillLevels:{[id]:level}});
    m.hp=maxHp(data,m);
    const b=createBattle(data,g,{seed:1221,enemies:[{...makeEnemy(data,'slime'),hp:99999,maxHp:99999,evasion:0}]});
    b.queue=[{side:'ally',i:0}];nextTurn(data,g,b);
    const s=effectiveSkill(data,m,data.skills.get(id));
    const {extra}=skillConditions(data,s,b,{add(){},percent:pct});
    setPending(b,{type:'skill',skillId:id,target:0},{answerIndex:0});
    const result=resolvePending(data,g,b,true);
    assert.ok(!result.blocked,result.blocked);
    const counter=b.allies[0].masterCounter;
    assert.equal(counter.m,s.effect.rules.legendFirst.counter);
    assert.ok(extra.some(t=>t.includes('基礎威力'+pct(counter.m)+'、ほかの武器では'+pct(counter.m*.9))));
  }
});
