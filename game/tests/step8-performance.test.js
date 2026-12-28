import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {computeStats, maxHp, maxMp, affixSum, makeGear} from '../js/character.js';
import {createNewGame, defaultPartySpecs} from '../js/game-state.js';
import {memberMods} from '../js/growth.js';
import {bucketStart, studyBuckets, localDate} from '../js/study-journal.js';

const data = await loadLiveData();

test('能力値の一時的な効果再利用は装備・職業・レベル・異常の変更をまたがない',()=>{
  const game = createNewGame(data,defaultPartySpecs(data));
  for(const m of game.party){
    const starter=computeStats(data,m);
    const gear=m.equip.weapon;
    m.equip.weapon=makeGear(game,gear.id,{effectSchema:2,affixContext:{designVersion:4},affixes:{HP:50,MP:30,STR:7,DEX:4,CRT:5,EVA:2,STATUS_RES:100,REGEN:4,ENDURE:1}});
    const before=structuredClone(m);
    const equipped=computeStats(data,m);
    assert.deepEqual(m,before);
    assert.equal(equipped.hp,maxHp(data,m));
    assert.equal(equipped.mp,maxMp(data,m));
    assert.ok(equipped.hp>starter.hp);
    assert.ok(equipped.mp>starter.mp);
    assert.ok(affixSum(m,'STATUS_RES',data)<100); // V4 aggregate cap is preserved.
    assert.equal(memberMods(data,m).regen,.04);
    assert.equal(memberMods(data,m).endure,1);
    m.equip.weapon.affixes.HP+=30;
    m.equip.weapon.affixes.MP+=20;
    assert.ok(computeStats(data,m).hp>equipped.hp);
    assert.ok(computeStats(data,m).mp>equipped.mp);
    m.equip.weapon=gear;
    assert.deepEqual(computeStats(data,m),starter);
    m.lv=30;
    assert.ok(computeStats(data,m).hp>starter.hp);
    const leveled=computeStats(data,m);
    const job=m.job; m.job=job==='warrior'?'black_mage':'warrior';
    assert.notDeepEqual(computeStats(data,m),leveled);
    m.job=job;
    assert.deepEqual(computeStats(data,m),leveled);
    const maxHpDown=[...data.statusEffects].find(([,effect])=>effect.kind==='maxhp_down')?.[0];
    if(maxHpDown){m.persist.push(maxHpDown); assert.ok(computeStats(data,m).hp<leveled.hp); m.persist=[];}
    assert.deepEqual(computeStats(data,m),leveled);
  }
});

test('日週月の集計が従来の抽出方式と一致し、年境界・空範囲・複数分類も保持する',()=>{
  const entries=Array.from({length:1200},(_,i)=>({date:localDate(new Date(2025,11,1+i%120)),minutes:15*(1+i%4),category:['英会話','単語','その他'][i%3]}));
  for(const period of ['day','week','month']) for(const count of [0,1,7,12]){
    const anchor='2026-01-05';
    const end=new Date(bucketStart(anchor,period)+'T12:00:00');
    const previous=Array.from({length:count},(_,i)=>{
      const d=new Date(end),offset=i-count+1;
      if(period==='month')d.setMonth(d.getMonth()+offset);else d.setDate(d.getDate()+offset*(period==='week'?7:1));
      const date=localDate(d), matching=entries.filter(row=>bucketStart(row.date,period)===date);
      return {date,minutes:matching.reduce((s,row)=>s+row.minutes,0),categories:Object.fromEntries([...new Set(matching.map(row=>row.category))].map(category=>[category,matching.filter(row=>row.category===category).reduce((s,row)=>s+row.minutes,0)]))};
    });
    assert.deepEqual(studyBuckets(entries,period,anchor,count),previous);
  }
});
