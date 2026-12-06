import assert from 'node:assert/strict';
import {csv,data,member,fit} from './fixture.mjs';
import {fight,prepareNextBattle} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {makeEnemy} from '../../../game/js/battle.js';
import {maxHp,maxMp} from '../../../game/js/character.js';
import {recoverAfterBattle} from '../../../game/js/dungeon.js';

const scenarios=[
 {id:'physical_group',star:2,lv:7,enemy:['map1_valley_hornbeetle','map1_valley_greymane','map1_valley_hornbeetle']},
 {id:'status_chain',star:3,lv:9,enemy:['map1_valley_weaver','map1_valley_wisp','map1_valley_mossstag'],chain:3},
 {id:'single_boss',star:3,lv:10,enemy:['map2_gate_bulk']},
 {id:'magic_and_curse',star:4,lv:16,enemy:['map1_castle_wraith','map1_castle_weaver']},
 {id:'fire_dragon',star:6,lv:26,enemy:['map4_den_baruk']},
 {id:'undergeared_dark',star:3,lv:13,enemy:['map5_null_orthez','map5_null_azravel'],chain:2},
 {id:'long_dark_boss',star:7,lv:29,enemy:['map5_null_orthez','map5_null_azravel'],chain:2},
];
const defaultJobs=['warrior','knight','thief','black_mage','white_mage','bard'];
const hands=['two','great_shield','dual','small_shield','shield','small_shield'];
const weights=['heavy','heavy','medium','light','light','medium'];
const rows=[];
export function play(sc,jobs,accuracy,seed,version,featured=false){
  const game=createNewGame(data,defaultPartySpecs(data));
  game.affixRulesGeneration=2;
  game.items={potion:4,ether:2,revive_salts:1,antidote:1};
  const fitted=[];
  game.party=jobs.map((j,i)=>{
    const m=member(j,sc.lv,hands[i]);m.id='m'+(i+1);
    const special={};
    if(featured){
      if(sc.star>=2&&i===2)special.arm='cr_venom_cuff';
      if(sc.star>=4&&i===4)special.cloak='cr_sunlit_stole';
      if(sc.star>=6&&i===1)special.body='u_baruk_cinder';
      if(sc.star>=7&&i===3)special.cloak='u_orthez_shroud';
      if(i===5)special.accessory2='cr_field_satchel';
    }
    fit(m,{star:sc.star,weight:weights[i],hand:hands[i],quality:'rare',enh:0,shop:3,seed:seed+i*731,version,special});
    for(const gear of Object.values(m.equip))if(gear)gear.uid+=i*10;
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);fitted.push(Object.values(m.equip).filter(Boolean).map(e=>e.id));
    return m;
  });
  let wins=0,questions=0,rounds=0,skillCount=0,opportunities=0,spent=0;const selected=new Set();
  for(let n=0;n<(sc.chain??1);n++){
    if(n)prepareNextBattle(data,game);
    const es=sc.enemy.map(id=>makeEnemy(data,id,{lv:sc.lv,boss:data.monsters.get(id).isBoss}));
    const r=fight(data,game,es,seed*311+n,accuracy,n===0);
    questions+=r.questions;rounds+=r.rounds;
    opportunities+=r.b.allies.reduce((t,a)=>t+(a.jobOpportunities??0),0);
    for(const [id,k] of Object.entries(r.skillChoices))if(k.selected){selected.add(id);skillCount+=k.selected;}
    if(!r.win)break;wins++;
    if(n+1<(sc.chain??1))recoverAfterBattle(data,game);
  }
  spent=8-Object.values(game.items).reduce((a,b)=>a+b,0);
  return {scenario:sc.id,jobs,accuracy,seed,version:featured?'signature':version,complete:+(wins===(sc.chain??1)),wonBattles:wins,
    questions,rounds,skillCount,selected:[...selected],hpFraction:game.party.reduce((v,m)=>v+m.hp,0)/game.party.reduce((v,m)=>v+maxHp(data,m),0),
    mpFraction:game.party.reduce((v,m)=>v+m.mp,0)/game.party.reduce((v,m)=>v+maxMp(data,m),0),suppliesUsed:spent,equipment:fitted};
}
for(const sc of scenarios)for(const accuracy of [.7,.85,1])for(const seed of [11,23,47,79]){
  for(const version of ['legacyBase','first','final','signature'])
    rows.push(play(sc,defaultJobs,accuracy,seed,version==='signature'?'final':version,version==='signature'));
}
for(let j=0;j<data.jobs.length;j+=6){
  const jobs=Array.from({length:6},(_,i)=>data.jobs[(j+i)%data.jobs.length].id);
  for(const accuracy of [.7,.85,1])rows.push(play(scenarios[2],jobs,accuracy,101+j,'final'));
}
assert.equal(new Set(rows.flatMap(r=>r.jobs)).size,50);
csv('combat.csv',rows);
