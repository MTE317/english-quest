import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { commonBlock, learnCommon, memberMods, visibleCommonPassives } from '../js/growth.js';
import { commonLootNoteForUI, describeCommonSkillForUI } from '../js/skill-ui-copy.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { availableAp } from '../js/ap.js';
import { MemoryStorage } from './helpers.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { afterBattle, startNextBattle, startRun } from '../js/dungeon.js';

const raw=loadRaw(); raw.balance.loot_refresh.active=raw.balance.loot_refresh.publish===true;
const data=buildGameData(raw);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const node=(id)=>data.commonTree.find(n=>n.id===id);

test('学びの心を新規習得できず、旧習得記録と支払済みAPは残る',()=>{
  const game=fresh(), [oldMember,newMember]=game.party;
  oldMember.common=['learn']; oldMember.lv=20; oldMember.ap=82;
  newMember.lv=20; newMember.ap=98;
  assert.ok(visibleCommonPassives(data,oldMember).some(n=>n.id==='learn'));
  assert.ok(!visibleCommonPassives(data,newMember).some(n=>n.id==='learn'));
  assert.match(describeCommonSkillForUI(node('learn')),/旧仕様の習得記録.*発動しません/);
  for(const member of [oldMember,newMember]){
    const before=structuredClone(member);
    assert.match(commonBlock(data,member,node('learn')),/受付終了/);
    assert.throws(()=>learnCommon(data,member,'learn'),/受付終了/);
    assert.deepEqual(member,before);
    assert.equal(memberMods(data,member).training,undefined);
  }

  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(game);
  const again=new GameSession({storage}); again.load(data);
  assert.deepEqual(again.game.party[0].common,['learn']);
  assert.equal(again.game.party[0].ap,82);
  assert.equal(again.game.party[1].ap,98);
  const legacy={...oldMember,lv:8,apVersion:0,ap:{warrior:7}};
  assert.equal(availableAp(data,legacy),67,'旧消費済み1ptの分をAPへ戻さない');
  assert.equal(availableAp(data,legacy),67,'読み直しで旧ポイントを重複換算しない');
});

test('探索の心得の習得・相対補正は変わらず、公開戦闘の対象報酬だけを説明する',()=>{
  const member=fresh().party[0]; member.lv=15; member.ap=10;
  learnCommon(data,member,'explore');
  assert.equal(member.ap,0);
  assert.equal(memberMods(data,member).drop,.05);
  assert.match(describeCommonSkillForUI(node('explore')),/公開ダンジョン.*戦闘.*エッセンス/);
  assert.match(commonLootNoteForUI(node('explore')),/相対で5%.*最も高い1人分.*魔素・装備・エンチャント粉の入手には影響しません/);
  assert.equal(commonLootNoteForUI(node('learn')),'');
});

function settleVictory(seed,ids=[]) {
  const game=fresh(), session=new GameSession({storage:new MemoryStorage()});
  for(const index of ids)game.party[index].common.push('explore');
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
  startNextBattle(data,session);
  session.updateRun(run=>{
    run.battle.result='win';
    run.rng=seed;
    for(const enemy of run.battle.enemies)enemy.hp=0;
  });
  const result=afterBattle(data,session);
  const gear=result.loot.gear.map(({uid,...item})=>item);
  const essence=result.loot.materials.filter(x=>data.essenceDefs.has(x.id));
  const other=result.loot.materials.filter(x=>!data.essenceDefs.has(x.id));
  return {growth:result.growth,gold:result.loot.gold,essence,other,gear};
}

test('実戦勝利精算で探索の心得は人数分加算されず、装備・魔素・粉・G・APには影響しない',()=>{
  let found=false;
  for(let seed=1;seed<=450&&!found;seed++){
    const none=settleVictory(seed),one=settleVictory(seed,[0]);
    if(one.essence.length>none.essence.length){
      assert.deepEqual(settleVictory(seed,[0,1,2]),one);
      const {essence:plain,...otherPlain}=none;
      const {essence:bonus,...otherBonus}=one;
      assert.deepEqual(otherBonus,otherPlain);
      found=true;
    }
  }
  assert.ok(found,'実際の抽選で恩恵を確認できる同一シードが必要');
});
