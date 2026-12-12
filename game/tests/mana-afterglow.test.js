import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { equipSkill, learnSkill, learnCommon, jobSkills, memberMods, visibleCommonPassives } from '../js/growth.js';
import { maxHp,maxMp } from '../js/character.js';
import { createBattle,makeEnemy,resolvePending,setPending } from '../js/battle.js';
import { recoverAfterBattle } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, T0 } from './helpers.js';

const data=loadData();
const base='common_mana_afterglow', tree='mana_afterglow', upper='mana2';
function setup() {
  const game=createNewGame(data,['warrior','knight','black_mage','white_mage','thief','bard']
    .map((job,i)=>({job,name:`検証${i}`,icon:'x'})));
  const m=game.party[0];m.lv=30;m.ap=100;m.hp=maxHp(data,m);m.mp=0;
  return {game,m};
}
function oldRecord(m,{equipped=true}={}) {
  m.learned.push(base);
  m.common.push(tree);
  (m.skillLevels??={})[base]=1;
  if(equipped)m.loadout.passives.push(base);
}

test('both base routes disappear from the actual selection data and cannot be purchased or equipped',()=>{
  const {m}=setup();
  assert(!data.skills.has(base));assert(!data.commonTree.some(n=>n.id===tree));
  assert(!data.balance.content_updates.retired_initial_skills.includes(base));
  assert(!jobSkills(data,'common').some(s=>s.id===base));assert(!visibleCommonPassives(data,m).some(n=>n.id===tree));
  assert.throws(()=>learnSkill(data,m,base),/ない/);
  assert.throws(()=>learnCommon(data,m,tree),/ない/);
  assert.throws(()=>equipSkill(data,m,base),/ない/);
  assert.equal(m.ap,100);
});

test('same-feature old names do not regenerate MP/unproven AP on load, re-load or expedition wipe',()=>{
  const {game,m}=setup();
  oldRecord(m);
  const storage=new MemoryStorage();
  const start=new GameSession({storage,now:()=>T0});start.startNew(game);
  start.enterDungeon({dungeonId:'windward_plain'});
  const session=new GameSession({storage,now:()=>T0});
  for (let i=0;i<2;i++) {
    normalizeGame(data,session.game,session.run);
    for(const member of [session.game.party[0],session.run.snapshot.party[0]]) {
      assert.equal(member.ap,100);assert(!member.learned.includes(base));assert(!member.common.includes(tree));
      assert(!member.loadout.passives.includes(base));assert.equal(member.skillLevels?.[base],undefined);
      assert.deepEqual(member.retiredManaAfterglow,{learned:true,commonTree:true});
    }
    recoverAfterBattle(data,session.game);assert.equal(session.game.party[0].mp,0);
  }
  session.wipe();normalizeGame(data,session.game);
  assert.equal(session.game.party[0].ap,100);assert(!session.game.party[0].learned.includes(base));
  assert.deepEqual(session.game.party[0].retiredManaAfterglow,{learned:true,commonTree:true});
});

test('old points conversion retains the one already-spent point; no free skill comes back',()=>{
  const {game,m}=setup();oldRecord(m,{equipped:false});m.lv=4;m.ap={warrior:17};
  delete m.apVersion;delete m.skillAcquisitionVersion;
  normalizeGame(data,game);
  assert.equal(m.ap,37);
  normalizeGame(data,game);
  assert.equal(m.ap,37);assert(!m.learned.includes(base));assert(!m.common.includes(tree));
});

test('mana2 remains independently learnable and keeps its existing 15% recovery',()=>{
  const {game,m}=setup();oldRecord(m);
  assert(visibleCommonPassives(data,m).some(n=>n.id===upper));
  assert(visibleCommonPassives(data,m).find(n=>n.id===upper).apToLearn===20);
  assert.equal(memberMods(data,m).mp_regen??0,0);
  learnCommon(data,m,upper);assert.equal(m.ap,80);
  normalizeGame(data,game);m.mp=0;
  recoverAfterBattle(data,game);
  assert.equal(m.mp,Math.round(maxMp(data,m)*.15));assert.deepEqual(m.common,[upper]);
});

test('normal correct attack still recovers MP while the retired passive is inert',()=>{
  const {game,m}=setup();oldRecord(m);normalizeGame(data,game);m.mp=0;
  const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:25})],seed:18});
  b.turn={side:'ally',i:0,bleedProcessed:true};
  setPending(b,{type:'attack',target:0},{wordId:'mana-retirement'});
  resolvePending(data,game,b,true);
  assert.equal(m.mp,Math.ceil(maxMp(data,m)*data.balance.mp_rules.normal_attack_regen_rate));
  const previous=m.mp;recoverAfterBattle(data,game);assert.equal(m.mp,previous);
});
