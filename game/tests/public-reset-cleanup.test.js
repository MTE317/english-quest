import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {LEARNING_KEY} from '../js/storage.js';

const data=await loadPublicGameData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const retired=['common','commonPassiveRefund','mastery'];
test('公開新規セーブは廃止共通技能・武器熟練度を生成しない。現行装備と技能・学習保護を維持',()=>{
 const g=fresh(),storage=new MemoryStorage(),session=new GameSession({storage});
 assert.ok(g.party.every(m=>retired.every(k=>!Object.hasOwn(m,k))));
 const learned=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
 storage.setItem(LEARNING_KEY,learned);
 assert.ok(session.startNew(g));startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:101});startNextBattle(data,session);
 const b=structuredClone(session.run.battle),party=structuredClone(session.game.party),snapshot=structuredClone(session.run.snapshot.party);
 for(const state of [session.game,session.run.snapshot]){
  for(const m of state.party)Object.assign(m,{common:['mana_afterglow'],commonPassiveRefund:25,mastery:{sword:200}});
 }
 assert.ok(session.save());
 const reopened=new GameSession({storage});normalizeSessionGame(data,reopened);
 assert.deepEqual(reopened.game.party,party);assert.deepEqual(reopened.run.snapshot.party,snapshot);
 assert.deepEqual(reopened.run.battle,b);assert.equal(storage.getItem(LEARNING_KEY),learned);
 assert.ok(reopened.save());
});
test('公開町・所持品の入口に旧工房・旧エンチャント図鑑・旧転職購入と旧所持品へ戻る分岐がない',()=>{
 const town=readFileSync(new URL('../js/pages/town-page.js',import.meta.url),'utf8');
 const party=readFileSync(new URL('../js/pages/party-page.js',import.meta.url),'utf8');
 assert.doesNotMatch(town,/\b(?:workshopView|enchantCatalogView|equipmentCatalogView|lootCatalogView|changeJobAndRecommend)\b/);
 assert.match(town,/stoneWorkshop\(data,session/);
 assert.match(town,/confirmStoneOperation\(session, data, 'changeJob'/);
 assert.match(town,/magicStoneCatalogView\(data,session/);
 const storage=party.slice(party.indexOf('function showStorage('),party.indexOf('const jobName'));
 assert.doesNotMatch(storage,/\bstorageView\(/);assert.match(storage,/fixedStorageView\(/);
 assert.match(party,/normalizeSessionGame\(data, session\); if \(!session.readOnly\) session.save\(\)/);
});
