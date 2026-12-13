import test from 'node:test';
import assert from 'node:assert/strict';
import { workshopEnhanceCap, facilityLevel } from '../js/facilities.js';
import { facilityValueMul } from '../js/enchantment-roll.js';
import { itemShopStock, checkRankUp } from '../js/town.js';
import { availableAlchemyRecipes } from '../js/workshop.js';
import { studyRewardKey, recordStudy, journalStatus } from '../js/study-journal.js';
test('rank-independent facility access and affix multiplier', () => {
  const data = { ranks: [{id:'E', facilityCap:1}], balance:{}, items:new Map([['p',{id:'p',source:'店',price:100,shopRank:11}]]), alchemyRecipes:[{id:'a',workshop_rank:11}] };
  const game = {rank:'E',rankPoints:999999,facilities:{workshop:1}};
  assert.equal(workshopEnhanceCap(data,game),10);
  assert.equal(facilityValueMul(data,game),1);
  assert.equal(facilityLevel(data,game,'alchemy'),11);
  assert.equal(itemShopStock(data,game).length,1);
  assert.equal(availableAlchemyRecipes(data,game).length,1);
  assert.deepEqual(checkRankUp(data,game),[]);
});
test('study tickets use highest cleared star, not fame, and preserve earned ticket', () => {
  const config={minutesPerDraw:60,categories:['単語'],ranks:{star1:{},star3:{}}};
  const data={dungeons:new Map([['third',{rank:3}]])};
  const game={rank:'S',cleared:{}};
  assert.equal(studyRewardKey(data,game,config),'star1');
  recordStudy(game,config,{date:'2026-01-01',category:'単語',minutes:60},'2026-01-01',data);
  game.cleared.third=1;
  assert.equal(studyRewardKey(data,game,config),'star3');
  assert.equal(journalStatus(game,config,data).rank,'star1');
});
