import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs, normalizeSessionGame} from '../js/game-state.js';
import {fixedEquipmentRun} from '../js/fixed-equipment-acquisition.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {unequip} from '../js/character.js';
import {sellGear} from '../js/town.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {SAVE_KEY} from '../js/save-format.js';
import {LEARNING_KEY} from '../js/storage.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
const legacy=await loadLiveData();
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const initial=()=>createNewGame(data,defaultPartySpecs(data));

test('新公開装備の初期化は全基本職を固定装備+0だけで開始する',()=>{
  assert.equal(data.fixedEquipmentPublicRelease,true);
  assert.equal(legacy.fixedEquipmentPublicRelease,undefined);
  const jobs=data.jobs.filter(j=>j.tier==='base');
  assert.equal(jobs.length,8);
  for(const job of jobs){
    const party=defaultPartySpecs(data).map(x=>({...x,job:job.id}));
    const g=createNewGame(data,party);
    assert.ok(fixedEquipmentRun(g));
    assert.deepEqual(g.storage.gear,[]);
    const gear=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
    assert.deepEqual(g.catalog?.gear,[...new Set(gear.map(x=>x.id))]);
    assert.ok(gear.every(x=>x.quality===0&&data.fixedEquipmentCatalog.get(x.id)));
    assert.equal(new Set(gear.map(x=>x.uid)).size,gear.length);
    assert.ok(g.party.every(m=>m.lv===1&&Number.isFinite(m.hp)&&m.hp>0&&Number.isFinite(m.mp)));
  }
  assert.throws(()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:false}),/初期化/);
});

test('初期装備を外して売却し、再読込しても図鑑の入手済み装備は減らない',()=>{
  const game=initial(), member=game.party[0], sword=member.equip.weapon;
  const ids=[...new Set(game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(g=>g.id)))];
  unequip(data,game,member,'weapon');
  assert.deepEqual(game.catalog?.gear,ids);
  sellGear(data,game,sword.uid);
  const storage=new MemoryStorage();
  assert.ok(new GameSession({storage}).startNew(game));
  const loaded=new GameSession({storage});
  normalizeSessionGame(data,loaded);
  assert.deepEqual(loaded.game.catalog.gear,ids);
});

test('既存セーブの装備中・所持中の品だけを入手履歴に補い、遠征中の戦利品は除外する',()=>{
  const game=initial(), member=game.party[0], sword=member.equip.weapon;
  unequip(data,game,member,'weapon');
  const previous='cloak_fire_s2';
  game.catalog={gear:[previous]};
  const storage=new MemoryStorage(), session=new GameSession({storage});
  assert.ok(session.startNew(game));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  const loot=makeFixedEquipmentGear(data.fixedEquipmentCatalog,session.game,'acc_stat_mp_s1');
  session.run.backpack.gear.push(loot);
  assert.ok(session.save());
  const loaded=new GameSession({storage});
  normalizeSessionGame(data,loaded);
  const expected=new Set([previous,sword.id,...game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(g=>g.id))]);
  assert.ok(!expected.has(loot.id));
  for(const state of [loaded.game,loaded.run.snapshot]){
    assert.deepEqual(new Set(state.catalog.gear),expected);
    assert.equal(state.catalog.gear.length,expected.size);
  }
  const before=[...loaded.game.catalog.gear];
  normalizeSessionGame(data,loaded);
  assert.deepEqual(loaded.game.catalog.gear,before);
});

test('旧装備v5セーブは自動変更せず、明示初期化後も学習記録を保持する',()=>{
  const store=new MemoryStorage(),s=new GameSession({storage:store});
  const learning=JSON.stringify({v:2,words:{one:[1,2,3,4,1,0,1,1,1]}});
  const journal={version:1,entries:[{id:1,date:'2026-12-29',category:'other',minutes:30}],ticketRanks:[],draws:[],nextId:2};
  const chants={records:{x:{s:2}},daily:{}};
  store.setItem(LEARNING_KEY,learning);
  assert.ok(s.startNew({...createNewGame(legacy,defaultPartySpecs(legacy)),studyJournal:journal,chants}));
  const raw=store.getItem(SAVE_KEY), before=structuredClone(s.state);
  assert.throws(()=>normalizeSessionGame(data,s),/初期化/);
  assert.equal(s.save(),false);assert.deepEqual(s.state,before);assert.equal(store.getItem(SAVE_KEY),raw);
  assert.ok(s.deleteSave());
  const next=new GameSession({storage:store});assert.ok(next.startNew(initial()));
  const reopened=new GameSession({storage:store});normalizeSessionGame(data,reopened);
  assert.ok(fixedEquipmentRun(reopened.game));assert.deepEqual(reopened.game.studyJournal,journal);assert.deepEqual(reopened.game.chants,chants);assert.equal(store.getItem(LEARNING_KEY),learning);
});

test('固定装備の公開遠征は同一保存チェックポイントから再開される',()=>{
  const store=new MemoryStorage(),s=new GameSession({storage:store});assert.ok(s.startNew(initial()));
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:117});startNextBattle(data,s);
  assert.ok(fixedEquipmentRun(s.run));assert.ok(fixedEquipmentRun(s.run.snapshot));assert.ok(s.save());
  const restored=new GameSession({storage:store});normalizeSessionGame(data,restored);
  assert.deepEqual(restored.run.battle,s.run.battle);assert.deepEqual(restored.game.party,s.game.party);
});

// Preview recipes/master are complete only after the approved B5.5 integration.
test('旧結晶セーブは原本を守って初期化を案内する。学習日記と覇者報酬は対象★の刻印石だけを配る',async()=>{
  const {magicStarImprints}=await import('../js/magic-stone-economy.js');
  const {recordStudy,drawStudyReward,studyMaterialKinds}=await import('../js/study-journal.js');
  const {readJson}=await import('./helpers.js');
  const game=initial(),storage=new MemoryStorage(),s=new GameSession({storage});
  game.storage.materials={star_luck_low:5,exploration_crystal_high:2};
  assert.ok(s.startNew(game));
  const raw=storage.getItem(SAVE_KEY),resumed=new GameSession({storage});
  assert.throws(()=>normalizeSessionGame(data,resumed),/初期化/);
  assert.equal(resumed.save(),false);assert.equal(storage.getItem(SAVE_KEY),raw);
  assert.ok(resumed.deleteSave());
  const clean=initial();
  assert.deepEqual(studyMaterialKinds(data).map(x=>x[0]),['gold','imprint']);
  const cfg=readJson('study_rewards.json');
  recordStudy(clean,cfg,{date:'2026-12-06',category:'英会話',minutes:60},'2026-12-06',data);
  assert.throws(()=>drawStudyReward(clean,data,cfg,'luck'));
  const reward=drawStudyReward(clean,data,cfg,'imprint',()=>0);
  assert.equal(reward.count,1);
  assert.ok(magicStarImprints(data,1).includes(reward.id));
  for(let rank=1;rank<=12;rank++){
    const {materials}=data.championArenaRewards.get('champion_arena_'+rank);
    assert.ok(Object.keys(materials).every(id=>magicStarImprints(data,rank).includes(id)));
    assert.equal(Object.values(materials).reduce((a,b)=>a+b),rank===12?6:3);
  }
});
test('新素材449種の開発用取得に旧強化・刻印石を混ぜない',async()=>{
  const {debugMaterialIds,applyTownDebugAction}=await import('../js/town-debug-actions.js');
  assert.equal(data.materials.size,449);assert.ok(data.magicStoneRecipesV1.complete);
  const normal=debugMaterialIds(data,'normal'),rare=debugMaterialIds(data,'rare');
  assert.ok([...data.materials.keys()].every(id=>!/^(star_luck_|exploration_crystal_)/.test(id)));
  assert.ok(normal.includes('ms_imprint_atk_hit'));
  assert.equal(normal.length,74);assert.equal(rare.length,375);assert.equal(new Set([...normal,...rare]).size,449);
  const storage=new MemoryStorage(),s=new GameSession({storage});assert.ok(s.startNew(initial()));
  applyTownDebugAction(data,s,'materials');applyTownDebugAction(data,s,'rare');
  const r=new GameSession({storage});normalizeSessionGame(data,r);
  assert.ok(normal.every(id=>r.game.storage.materials[id]===100));assert.ok(rare.every(id=>r.game.storage.materials[id]===10));
});

test('不正な固定装備UID・旧付与・未登録素材は原本を変更せず拒否する',()=>{
  for(const mutate of [
    g=>g.storage.gear.push(structuredClone(g.party[0].equip.weapon)),
    g=>{g.party[0].equip.weapon.affixes={STR:99};},
    g=>{g.storage.materials.imprint_stone_warrior_low=1;},
    g=>{delete g.magicStoneV1;}
  ]){
    const storage=new MemoryStorage(),s=new GameSession({storage});const g=initial();mutate(g);assert.ok(s.startNew(g));
    const raw=storage.getItem(SAVE_KEY);assert.throws(()=>normalizeSessionGame(data,s),/不正|混在|初期化/);assert.equal(s.save(),false);assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
