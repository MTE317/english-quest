import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, readJson, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { recordStudy, journalStatus, deleteStudy, drawStudyReward, studyBuckets, localDate } from '../js/study-journal.js';
const data = realGameData();
const config = readJson('study_rewards.json');
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const add = (game, minutes = 60, date = '2026-12-06', extra = {}) => recordStudy(game, config, { date, minutes, category: '英会話', ...extra }, '2026-12-06', data);

test('15分刻み・日付・分類・日合計の検証は変更前に行う', () => {
 const game = fresh();
 for (const minutes of [0,-15,1,59,Infinity,NaN,1455]) assert.throws(() => add(game, minutes));
 for (const date of ['2026-02-30','2026-12-07','bad']) assert.throws(() => add(game,60,date));
 assert.throws(() => add(game,60,undefined,{ category: 'unknown' }));
 assert.equal(game.studyJournal, undefined);
 add(game,1440); assert.throws(() => add(game,15));
 assert.equal(journalStatus(game,config).total,1440);
});
test('日をまたぐ端数、記録時最高踏破★固定、編集削除後の二重受取防止', () => {
 const game=fresh();
 add(game,45,'2026-12-05'); game.cleared.test2=1; data.dungeons.set('test2',{rank:2}); const row=add(game,30);
 assert.equal(journalStatus(game,config).available,1);
 game.cleared.test7=1; data.dungeons.set('test7',{rank:7});
  const prize=drawStudyReward(game,data,config,'stone',()=>0);
 assert.equal(prize.rank,'star2'); assert.equal(prize.count,1);
 assert.equal(journalStatus(game,config).total,75);
 deleteStudy(game,row.id);
 assert.equal(journalStatus(game,config).debt,1);
 add(game,30); assert.equal(journalStatus(game,config).available,0);
 assert.throws(()=>drawStudyReward(game,data,config,'stone'));
 add(game,45); assert.equal(journalStatus(game,config).available,1);
 assert.equal(journalStatus(game,config,data).rank,'star7');
});
test('未使用チケットを削除・再登録してもランクを引き直せない',()=>{
 const game=fresh(); const row=add(game); deleteStudy(game,row.id); game.cleared.test7=1;add(game);
 assert.equal(journalStatus(game,config,data).rank,'star1');
});
test('旧チケット・最高踏破★の全報酬が実在し、端の乱数も正常、確率は100%',()=>{
 assert.equal(Object.keys(config.ranks).filter(key=>key.startsWith('star')).length,12);
 for(const [rank,table] of Object.entries(config.ranks)) {
  assert.equal(table.stoneWeights.reduce((a,b)=>a+b),100);
  assert.equal(table.essenceWeights.reduce((a,b)=>a+b),100);
  for(const kind of ['stone','powder','essence']) for(const value of [0,.6,.9,.99,.999999]) {
   const game=fresh(); add(game); game.studyJournal.ticketRanks[0]=rank;
   const result=drawStudyReward(game,data,config,kind,()=>value);
   assert.ok(data.materials.has(result.id)); assert.ok(result.count>0);
   assert.equal(game.storage.materials[result.id],result.count);
   assert.equal(journalStatus(game,config).available,0);
  }
 }
 assert.equal(config.tiers.reduce((s,r)=>s+r.weight,0),100);
});
test('日・月曜始まり週・月の集計は年越しと空白日を含む',()=>{
 const entries=[{date:'2025-12-31',minutes:30,category:'単語'},{date:'2026-01-01',minutes:60,category:'英会話'}, {date:'2026-01-05',minutes:15,category:'単語'}];
 assert.deepEqual(studyBuckets(entries,'day','2026-01-02',3).map(r=>r.minutes),[30,60,0]);
 assert.deepEqual(studyBuckets(entries,'week','2026-01-05',2).map(r=>r.minutes),[90,15]);
 assert.deepEqual(studyBuckets(entries,'month','2026-01-31',2).map(r=>r.minutes),[30,75]);
 assert.equal(localDate(new Date(2026,0,1,0,1)),'2026-01-01');
});
test('保存・再読み込み・新規開始で台帳を保ち、競合や容量不足は報酬を確定しない',()=>{
 const storage=new MemoryStorage(); const session=new GameSession({storage});
 assert.ok(session.startNew(fresh()));
 session.transactTown(game=>add(game));
 const other=new GameSession({storage});
 session.transactTown(game=>drawStudyReward(game,data,config,'powder',()=>0));
 assert.throws(()=>other.transactTown(game=>drawStudyReward(game,data,config,'powder',()=>0)));
 assert.equal(other.game.storage.materials.enchant_powder??0,0);
 const loaded=new GameSession({storage});
 assert.equal(journalStatus(loaded.game,config).available,0);
 assert.ok(loaded.startNew(fresh()));
 assert.equal(journalStatus(loaded.game,config).total,60);
 assert.equal(loaded.game.studyJournal.draws.length,1);
 loaded.transactTown(game=>add(game));
 const before=JSON.stringify(loaded.game);
 storage.setItem=()=>{throw new Error('quota');};
 assert.throws(()=>loaded.transactTown(game=>drawStudyReward(game,data,config,'powder',()=>0)));
 assert.equal(JSON.stringify(loaded.game),before);
});
