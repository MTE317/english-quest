import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { seededRng } from '../../tests/helpers.js';
import { rushFixture } from './fixture.mjs';
import assert from 'node:assert/strict';

// 初期6人の武器種・持ち方と防具重量を維持。共通装備だけ、探索香なし、全勝・全回収。
const {data,node,fight}=rushFixture(await loadLiveData());
const game=createNewGame(data,defaultPartySpecs(data));
const needs={};
for(const m of game.party){
  const weapon=data.equipment.get(m.equip.weapon.id).kind;
  const weight=data.equipment.get(m.equip.body.id).armorWeight;
  for(const key of [weapon,...['head','body','arm'].map(s=>weight+':'+s)])needs[key]=(needs[key]??0)+1;
}
const selected=data.balance.loot_refresh.bossRushCommon[node.key];
const samples=Number(process.argv[2]??400);
for(const [midboss,boss] of [[0,0],[2,2],[selected.midboss,selected.boss],[4,8]]){
  data.balance.loot_refresh.bossRushCommon=midboss?{[node.key]:{...selected,midboss,boss}}:{};
  const rounds=[];
  let total=0, common=0, named=0, mana=0, weapons=0;
  for(let seed=1;seed<=samples;seed++){
    const rng=seededRng(seed*81203);
    const remaining={...needs};
    let count=24, round=0, pendingWeapons=6;
    while(count){
      assert.ok(++round<2000);
      total++;
      for(const index of [0,1]){
        const loot=fight(game,rng,index);
        mana+=loot.materials.find(row=>row.id==='mana_star_9')?.count??0;
        for(const gear of loot.gear){
          const def=data.equipment.get(gear.id);
          if(def.unique){named++;continue;}
          common++;
          const key=def.armorWeight?def.armorWeight+':'+def.slot:def.kind;
          if(remaining[key]>0 && (def.slot!=='weapon'||def.individualHands===(key==='tome'?2:1))){
            remaining[key]--;count--;
            if(def.slot==='weapon'&&!--pendingWeapons) weapons+=round;
          }
        }
      }
    }
    rounds.push(round);
  }
  rounds.sort((a,b)=>a-b);
  const mean=n=>+(n/total).toFixed(3);
  console.log({samples,midboss,boss,common:mean(common),named:mean(named),mana:mean(mana),
    meanWeapons:weapons/samples,meanRounds:total/samples,p50:rounds[Math.ceil(samples*.5)-1],p90:rounds[Math.ceil(samples*.9)-1]});
}
