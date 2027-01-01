// Functional coverage rather than balance trials. Each isolated case uses the
// public engine and placement data; low attack and controlled target conditions
// prevent unrelated early death from hiding the selected action's execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {ordinaryEnemyDesign} from '../js/enemy-ordinary-v2-data.js';
import {applyOrdinaryProfile} from '../js/enemy-ordinary-v2.js';
import {assignOrdinaryPassives} from '../js/enemy-redesign-passives.js';
import {applySpecialPlacement} from '../js/enemy-redesign-special.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending,collectBattleHits,battleStats} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite} from '../js/encounter-stat-preview.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';

const data=await loadPublicGameData(),initial=createNewGame(data,defaultPartySpecs(data));
const placements=new Map();
for(const [id,p] of Object.entries(ordinaryEnemyDesign))for(const star of p.stars){
  const site=data.worldRoutes.nodes.find(s=>s.rank===star&&s.habitat?.some(h=>h.id===id))
    // Removed live duplicate, but continue testing historical pinned behavior.
    ??(id==='map4_melt_volk'&&star===6?data.worldRoutes.nodes.find(s=>s.id==='map5_alloy_vault'):null);
  assert.ok(site,id+'@'+star);
  placements.set(id+'@'+star,site);
}
function unit(id,star){
  const site=placements.get(id+'@'+star),run={};
  pinEnemyStatPreview(data,run);
  pinEnemyStatsForSite(data,run,site);
  const live=worldDataForRun(data,run);
  const enemy=makeEnemy(live,id,{dungeonId:site.id});
  assert.ok(applyOrdinaryProfile(enemy,star),id+'@'+star);
  for(const field of ['hp','maxHp','mp','maxMp','str','mag','def','res','spd'])assert.ok(Number.isFinite(enemy[field]),id+' '+field);
  return enemy;
}
function fixture(id,star){
  const enemy=unit(id,star);
  // All trials are on actual enemy base placement except combat power, reduced
  // deliberately for functionality-only checks, not conclusions about difficulty.
  enemy.str=enemy.mag=1;enemy.sureHit=true;
  return enemy;
}
function actorQueue(b,index=0){
  b.turn=null;b.pending=null;
  b.queue=[{side:'enemy',i:index},...b.allies.map((_,i)=>({side:'ally',i}))];
}
function assertFinite(game,b,key){
  for(const m of [...b.enemies,...game.party]){
    for(const field of ['hp','mp'])assert.ok(Number.isFinite(m[field])&&m[field]>=0,key+' '+field);
  }
}
test('通常・強敵574配置で実際の戦闘を開始し基本攻撃と味方の解答を実行',()=>{
  let count=0,answered=0;
  for(const [id,p] of Object.entries(ordinaryEnemyDesign))for(const star of p.stars){
    const key=id+'@'+star,e=fixture(id,star),g=structuredClone(initial);
    assignOrdinaryPassives(e,star);
    applySpecialPlacement(e);
    e.mp=0;
    const basic=e.skillProfile.skills.find(s=>s.basic);
    const b=createBattle(data,g,{enemies:[e],seed:12030+count});
    b.round=2;actorQueue(b);
    const names=[];const turn=nextTurn(data,g,b,{onEnemyAction:(_,n)=>names.push(n)});
    assert.ok(names.includes(basic.name),key+': '+names.join(','));
    assert.equal(e.ordinaryBasicCount,1,key);
    if(turn&&b.enemies[0].hp>0){
      setPending(b,{type:'attack',target:0},{wordId:'test'});
      resolvePending(data,g,b,true);answered++;
    }
    assertFinite(g,b,key);count++;
  }
  assert.equal(count,574);
  assert.equal(answered,574);
  console.log('ordinary placement live-engine smoke:',count,'casts,',answered,'real resolved commands');
});
test('1,312個別技について合法条件を作り、実エンジンの選択・発動を確認する',()=>{
  let count=0,charges=0;const effects={};
  for(const [id,p] of Object.entries(ordinaryEnemyDesign))for(const compiled of p.skills){
    const star=p.stars[0],g=structuredClone(initial),e=fixture(id,star);
    const skill=e.skillProfile.skills.find(s=>s.id===compiled.id);
    // Restrict choices to the requested design slot as a unit fixture, not a
    // purported natural combat observation. Conditions are still evaluated.
    e.skillProfile.skills=[skill];e.hp=Math.max(1,Math.floor(e.maxHp*.25));
    if(skill.kind==='reflect')assert.ok(applySpecialPlacement(e));
    const baseMp=e.mp;
    const w=skill.when??{};
    const friend=fixture(w.targetAttackType==='magic'?'eq3_lamp_bug':'goblin',1);
    friend.hp=Math.max(1,Math.floor(friend.maxHp*.2));
    const needFriend=skill.targets==='ally'||w.minOtherEnemies>0;
    const b=createBattle(data,g,{enemies:needFriend?[e,friend]:[e],seed:13031+count});
    b.round=Math.max(2,w.fromRound??0);b.redesignPlayerActions=2;
    for(const [i,m] of g.party.entries()){
      const ratio=w.targetHpAtMost==null?1:Math.min(.15,w.targetHpAtMost/100);
      m.hp=Math.max(1,Math.floor(maxHp(data,m)*ratio));
      const st=b.allies[i].statuses;
      if(w.targetHas)st[w.targetHas]={turns:2};
      if(w.targetHasAny?.length){
        const status=w.targetHasAny[0];st[status]={turns:2};
        b.allies[i].redesignStatusClock={[status]:1};
      }
    }
    // Snow Hare's fallback requires exactly one standing target, not a
    // redirected or fabricated strike. Other fixtures keep the actual six.
    if(w.maxPlayerTargets===1)for(const m of g.party.slice(1))m.hp=0;
    const beforeHp=g.party.map(m=>m.hp), beforeFriend=friend.hp, beforeOwn=e.hp;
    actorQueue(b);const names=[];const observe=(_,n)=>names.push(n);
    const hits=collectBattleHits(b,()=>nextTurn(data,g,b,{onEnemyAction:observe}));
    const label=id+'/'+skill.id;
    if(skill.kind==='charge'){
      assert.ok(e.redesignCharge,label+' charge not scheduled '+names.join(','));
      b.round=e.redesignCharge.round;
      b.turn=null;b.pending=null;b.queue=[];
      nextTurn(data,g,b,{onEnemyAction:observe});
      assert.ok(names.includes(skill.name),label+' charge not resolved '+names.join(','));
      charges++;
    }else{
      assert.ok(names.includes(skill.name),label+' '+names.join(','));
      const target=skill.targets==='self'?e:friend;
      if(skill.kind==='heal')assert.equal(target.hp,Math.min(target.maxHp,(target===e?beforeOwn:beforeFriend)+Math.max(1,Math.round(target.maxHp*skill.rate))),label+' actual heal');
      if(skill.kind==='buff')assert.equal(target.buffs[skill.stat]?.[0],skill.rate,label+' actual buff');
      if(skill.kind==='barrier')assert.equal(target.buffs.barrier?.[0],Math.max(1,Math.round(target.maxHp*skill.rate)),label+' actual barrier');
      if(skill.kind==='cover')assert.equal(e.redesignCover?.remaining,1,label+' actual cover');
      if(skill.kind==='reflect')assert.equal(e.redesignReflect?.magic,skill.reflection==='magic',label+' actual reflection');
      if(skill.kind==='attack')assert.ok(hits.some(h=>h.source?.i===0&&h.source?.side==='enemy'&&h.damage>0)
        ||g.party.some((m,i)=>m.hp<beforeHp[i]),label+' actual attack damage');
      effects[skill.kind]=(effects[skill.kind]??0)+1;
    }
    // Resource is charged when selecting the skill, never a second time upon
    // charge release. Passive/automatic MP hooks are absent from this fixture.
    assert.ok(e.mp<=baseMp,label+' MP gain');
    assertFinite(g,b,label);count++;
  }
  assert.equal(count,1312);assert.equal(charges,9);
  console.log('ordinary skill live-engine forced execution:',count,'design slots,',charges,'charge releases',JSON.stringify(effects));
});

function targetedFixture(id,star,choose,edit=()=>{}){
  const g=structuredClone(initial),e=fixture(id,star);
  for(const m of g.party){m.lv=60;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  // Disable current★ equipment gap here: these paired cases isolate one
  // mechanism at a time, not progression power nor legal build acquisition.
  delete e.gearGapStar;
  const skill=e.skillProfile.skills.find(choose);
  assert.ok(skill,id+' skill');
  edit(skill);
  e.skillProfile.skills=[skill];e.hp=Math.round(e.maxHp*.4);
  const b=createBattle(data,g,{enemies:[e],seed:777});b.round=2;
  // Fixed chosen target: healthy actor 0, both versions use the same
  // real job/gear stat, damage variance, hit chance and affinity.
  for(const m of g.party.slice(1))m.hp=0;
  const t=battleStats(data,g,b,0);
  e.str=e.mag=Math.floor(g.party[0].hp*.3*(100+(skill.magic?t.res:t.def))/100/(skill.power??1));
  return {g,e,b,skill};
}
function attackOnce({g,e,b},round=b.round){
  b.round=round;actorQueue(b);
  const before=g.party[0].hp;
  const hits=collectBattleHits(b,()=>nextTurn(data,g,b));
  const dealt=before-g.party[0].hp;
  assert.ok(dealt>0&&g.party[0].hp>0,'nonlethal test fixture');
  return {dealt,hits};
}
test('部分貫通の実ダメージを同条件で比べ、15%の実効防御低下が正に作用する',()=>{
  const choose=s=>s.penetration===.15;
  const prior=targetedFixture('map12_torg',6,choose,s=>delete s.penetration);
  const after=targetedFixture('map12_torg',6,choose);
  const x=attackOnce(prior),y=attackOnce(after);
  assert.ok(y.dealt>x.dealt,`penetration ${x.dealt} -> ${y.dealt}`);
  console.log('ordinary 15% penetration fixture:',x.dealt,'->',y.dealt);
});
test('2連撃の合計ダメージは元倍率のまま、表示2回でもEXやHP計算が一度分',()=>{
  const choose=s=>s.displayHits===2;
  const normal=targetedFixture('map19_rovan',12,choose,s=>delete s.displayHits);
  const double=targetedFixture('map19_rovan',12,choose);
  const x=attackOnce(normal),y=attackOnce(double);
  assert.equal(x.dealt,y.dealt);
  assert.equal(x.hits.filter(h=>h.target.side==='ally'&&h.source?.side==='enemy').length,1);
  const split=y.hits.filter(h=>h.target.side==='ally'&&h.source?.side==='enemy');
  assert.equal(split.length,2);
  assert.equal(split.reduce((n,h)=>n+h.damage,0),y.dealt);
  assert.equal(normal.g.party[0].ultimateGauge,double.g.party[0].ultimateGauge);
});
test('吸血は実際のHP減少の15%か自己最大HP5%の低い方、戦闘2回まで',()=>{
  const f=targetedFixture('map10_noble',7,s=>Boolean(s.drain));
  for(const [i,round] of [2,4,6].entries()){
    f.g.party[0].hp=maxHp(data,f.g.party[0]);const before=f.e.hp;
    const {dealt}=attackOnce(f,round);
    const delta=i<2?Math.min(f.e.maxHp-before,Math.floor(dealt*.15),Math.floor(f.e.maxHp*.05)):0;
    assert.ok(i>=2||delta>0);
    assert.equal(f.e.hp-before,delta);
    assert.equal(f.e.ordinaryDrainUses,Math.min(i+1,2));
  }
});
