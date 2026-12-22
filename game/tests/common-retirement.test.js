import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame, normalizeSessionGame } from '../js/game-state.js';
import { capacity, usedCapacity, learnCommon, visibleCommonPassives, memberMods, jobSkills,
  learnSkill, equipSkill, changeJob, isJobMastered } from '../js/growth.js';
import { maxHp, maxMp } from '../js/character.js';
import { skillDetails } from '../js/ui/skill-details.js';
import { recoverAfterBattle, afterBattle, startRun, startNextBattle } from '../js/dungeon.js';
import { EXPLORATION_REWARD, explorationBonus, claimHabitatReward } from '../js/guild-habitat-rewards.js';
import { MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const retired = ['vit1','vit2','vit3','str1','mag1','guard','explore','cap1','cap2','mana2'];
const afterglow = 'V2-black_mage-P10';

test('現行50職の容量は15。旧IDは直接指定しても発動・再購入できず、本人だけに旧価格で返す', () => {
  const game = fresh(), [m, other] = game.party;
  Object.assign(m, { lv: 30, ap: 80, common: [...retired, 'vit1', 'learn', 'mana_afterglow', 'unknown'] });
  other.common = ['guard','mana2'];
  assert.deepEqual(visibleCommonPassives(data, m), []);
  for (const id of retired) assert.throws(() => learnCommon(data, m, id), /ない/);
  for (const job of data.jobs) assert.deepEqual(capacity(data,{...m,job:job.id}), {actions:15,passives:15});
  for (const k of ['hp','str','mag','sres','drop','mp_regen']) assert.equal(memberMods(data,m)[k],undefined);
  for (let i=0;i<2;i++) {
    normalizeGame(data,game);
    assert.deepEqual(m.common,[]);
    assert.deepEqual(game.party.map(p=>p.ap),[210,50,20,20,20,20]);
  }
  assert.equal(m.commonPassiveRefund.ap,130);
  assert.equal(other.commonPassiveRefund.ap,30);
  assert.equal(game.party[2].commonPassiveRefund,undefined);
});

test('町で返還の保存に失敗したら旧状態を保ち、再試行後は古いIDが混じっても重複しない', () => {
  const game=fresh(),storage=new MemoryStorage(),open=()=>new GameSession({storage});
  game.party[0].common=['vit2','mana2'];
  const session=open();
  assert.ok(session.startNew(game));
  const write=storage.setItem;
  storage.setItem=()=>{throw Error('容量不足');};
  assert.throws(()=>normalizeSessionGame(data,session),/保存/);
  assert.equal(session.game.party[0].ap,20);
  assert.deepEqual(session.game.party[0].common,['vit2','mana2']);
  storage.setItem=write;
  normalizeSessionGame(data,session);
  const again=open();
  assert.equal(again.game.party[0].ap,50);
  again.game.party[0].common=['vit2','mana2'];
  normalizeSessionGame(data,again);
  assert.equal(again.game.party[0].ap,50);
  assert.deepEqual(again.game.party[0].common,[]);
});

test('旧ポイント使用分と未使用分を分離する。再読込・全滅でも返還は一度だけ', () => {
  const storage = new MemoryStorage(), open = () => new GameSession({storage});
  const game = fresh(), m = game.party[0];
  Object.assign(m,{apVersion:0,ap:{warrior:7},lv:5,common:['vit1','cap1']});
  normalizeGame(data,game);
  assert.equal(m.ap,47); // 7 + 未使用1pt + 旧購入額30
  const session=open(), expedition=fresh();
  expedition.party[0].ap=47;
  session.startNew(expedition);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:21});
  startNextBattle(data,session);
  for (const g of [session.game,session.run.snapshot]) {
    g.party[0].common=['vit2','cap2'];
    g.party[0].hp=99999;
    g.party[1].common=['vit1'];
    g.party[1].hp=0;
  }
  session.game.party[0].ap+=12;
  assert.ok(session.save());
  const resumed=open();
  normalizeSessionGame(data,resumed);
  assert.equal(resumed.game.party[0].ap,89);
  assert.equal(resumed.run.snapshot.party[0].ap,77);
  for (const g of [resumed.game,resumed.run.snapshot]) {
    assert.equal(g.party[0].hp,maxHp(data,g.party[0]));
    assert.equal(g.party[1].hp,0);
    assert.deepEqual(g.party[0].common,[]);
  }
  assert.ok(resumed.save());
  const again=open();
  normalizeSessionGame(data,again);
  again.wipe(g=>normalizeGame(data,g));
  const town=open();
  normalizeSessionGame(data,town);
  assert.equal(town.game.party[0].ap,89);
  assert.equal(town.game.party[1].ap,30);
});

test('16から15への変更で超えた技能だけを外し、強化Lv・奥義・習得を保持する', () => {
  const game=fresh(), m=game.party[0];
  const actions=jobSkills(data,'monk',m).filter(s=>!s.isFinal && s.kind!=='passive').map(s=>s.id);
  const passives=jobSkills(data,'warrior',m).filter(s=>s.kind==='passive').map(s=>s.id);
  for(const ids of [actions,passives]) assert.equal(ids.reduce((v,id)=>v+data.skills.get(id).cost,0),16);
  const ultimate=['V2-warrior-U01'];
  m.common=['cap1','cap2'];
  m.visitedJobs.push('monk');
  m.learned=[...actions,...passives,...ultimate];
  m.skillLevels={[passives.at(-1)]:3};
  m.loadout={actions,passives,ultimate};
  normalizeGame(data,game);
  assert.deepEqual(m.loadout,{actions:actions.slice(0,-1),passives:passives.slice(0,-1),ultimate});
  assert.deepEqual(m.learned,[...actions,...passives,...ultimate]);
  assert.equal(m.skillLevels[passives.at(-1)],3);
  assert.equal(m.ap,60);
  assert.deepEqual(m.commonPassiveRefund.removed,[actions.at(-1),passives.at(-1)].map(id=>data.skills.get(id).name));
});

test('魔力の余韻は黒魔道士で習得し、継承・装着して生存した勝者だけが5%回復する', () => {
  const game=fresh(), m=game.party[5], s=data.skills.get(afterglow);
  assert.equal(m.job,'black_mage');
  const master={...m,learned:jobSkills(data,m.job,m).filter(a=>a.id!==s.id).map(a=>a.id)};
  assert.ok(isJobMastered(data,master,m.job));
  m.ap=70;
  learnSkill(data,m,s.id);
  assert.equal(m.ap,0);
  m.mp=0;
  recoverAfterBattle(data,game);
  assert.equal(m.mp,0);
  equipSkill(data,m,s.id);
  game.gold=10000;
  changeJob(data,game,5,'white_mage');
  assert.equal(usedCapacity(data,m).passives,2);
  assert.ok(skillDetails(data,m,s).rows.some(r=>r.value.includes('最大MPの5%')));
  const max=maxMp(data,m);
  m.mp=0;
  recoverAfterBattle(data,game);
  assert.equal(m.mp,Math.round(max*.05));
  m.mp=max-1;
  recoverAfterBattle(data,game);
  assert.equal(m.mp,max);
  m.hp=0;m.mp=0;
  recoverAfterBattle(data,game);
  assert.equal(m.mp,0);
});

test('森境の旧道の全観測を受領した時点で探索の心得が有効。旧受取済みでも一度分のみ', () => {
  const game=fresh();
  assert.equal(EXPLORATION_REWARD,'site:map1_old_road:observe');
  assert.equal(explorationBonus(game),0);
  assert.throws(()=>claimHabitatReward(data,game,EXPLORATION_REWARD));
  game.worldJourney.seen=data.worldRoutes.nodes.map(n=>n.key);
  game.habitatPurchases=['map1_old_road'];
  game.catalog={monsters:[...data.monsters.keys()]};
  assert.equal(explorationBonus(game),0);
  claimHabitatReward(data,game,EXPLORATION_REWARD);
  assert.equal(explorationBonus(game),.05);
  assert.throws(()=>claimHabitatReward(data,game,EXPLORATION_REWARD),/受取済/);
  game.habitatRewardClaims.push(EXPLORATION_REWARD);
  assert.equal(explorationBonus(game),.05);
});

function victory(seed, claims) {
  const game=fresh(), session=new GameSession({storage:new MemoryStorage()});
  game.habitatRewardClaims=claims;
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
  startNextBattle(data,session);
  session.updateRun(run=>{
    run.battle.result='win';run.rng=seed;
    for(const enemy of run.battle.enemies)enemy.hp=0;
  });
  const {loot,growth}=afterBattle(data,session);
  return {growth,gold:loot.gold,gear:loot.gear.map(({uid,...rest})=>rest),
    essence:loot.materials.filter(x=>data.essenceDefs.has(x.id)),
    other:loot.materials.filter(x=>!data.essenceDefs.has(x.id))};
}

test('現行ダンジョンの勝利精算で探索の心得の恩恵がエッセンスに限定される',()=>{
  for(let seed=1;seed<=300;seed++){
    const {essence:plain,...a}=victory(seed,[]);
    const {essence:bonus,...b}=victory(seed,[EXPLORATION_REWARD]);
    if (bonus.length>plain.length) {
      assert.deepEqual(a,b);
      return;
    }
  }
  assert.fail('エッセンス増加を確認できない');
});
