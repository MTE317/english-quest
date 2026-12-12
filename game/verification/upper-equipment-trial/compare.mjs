import assert from 'node:assert/strict';
import {data,enable,fresh,mint,acquisition,supportedStars} from './fixtures.mjs';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending} from '../../js/battle.js';
import {canEquip,equipFromStorage,maxHp,maxMp,weaponPower,computeStats} from '../../js/character.js';
import {jobSkills,learnAndEquipSkill,learnBlock} from '../../js/growth.js';
import {makeEncounter} from '../../js/encounter.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../../js/enemy-tactics-rollout.js?v=7';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {seededRng} from '../../tests/helpers.js';
import {chooseAction} from '../../../sim/balance.mjs';

const star=Number(process.argv[2]),samples=Number(process.argv[3]??12);
assert(supportedStars.includes(star)&&Number.isInteger(samples)&&samples>0);
enable(star);
const levels=[3,10,16,23,30,38,46];
const current=acquisition(star).nodes.find(n=>!n.bossId)??acquisition(star).nodes[0];
const previous=star===2?{id:'map1_grassland'}:acquisition(star-1).nodes[0];
const baseline=fresh();
baseline.party.forEach(m=>{
  m.lv=levels[star-1];m.ap=300;
  const s=jobSkills(data,m.job,m).find(s=>s.id.includes('-A')&&!s.isFinal&&!learnBlock(data,m,s));
  if(s)learnAndEquipSkill(data,m,s.id);
});
function loadout(st,enh,source){
  const g=structuredClone(baseline);
  const spec=Object.fromEntries(g.party.map((m,i)=>[`${['sword','spear','staff','dagger','bow','tome'][i]}_t${st*2}`,[m,'weapon']]));
  spec[`medium_body_t${st*2}`]=[g.party[1],'body'];
  spec[`shield_t${st}`]=[g.party[1],'offhand'];
  const items=mint(g,source,Object.keys(spec));
  for(const [id,[member,slot]] of Object.entries(spec)){
    const item=items.get(id);
    assert.equal(item.introEquipmentTrial,1,id);
    // Common at the same fixed quality; the native rarity/enhancement curve supplies the delta.
    Object.assign(item,{rarity:'common',dropRarityFill:0,enh,affixes:{},affixOrigins:{},affixPositions:{}});
    g.storage.gear.push(item);
    if(!canEquip(data,member,slot,item).ok){
      // The current fixture includes a one-hand weapon for the tank and the
      // same three cap-budget items for both iterations. Fail closed on drift.
      throw Error(id+': '+canEquip(data,member,slot,item).reason);
    }
    equipFromStorage(data,g,member,slot,item.uid);
  }
  for(const m of g.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  return g;
}
const cohorts=[...([3,5,10].map(enh=>[`★${star-1}+${enh}`,loadout(star-1,enh,previous.id)])),[`★${star}+0`,loadout(star,0,current.id)]];
const avg=x=>Math.round(x.reduce((n,v)=>n+v,0)/x.length*100)/100;
function fight(kit,seed){
  const g=structuredClone(kit);
  const enemies=makeEncounter(data,current.id,1,seededRng(seed^541),{season:['spring','summer','autumn','winter'][seed%4],elites:false});
  applyEnemyTacticsForRun({dungeonId:current.id,enemyTacticsRevision:currentEnemyTacticsRevision},enemies);
  const b=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false}),answers=seededRng(seed^0x1b873593);
  const initialHp=g.party.reduce((n,m)=>n+m.hp,0),initialMp=g.party.reduce((n,m)=>n+m.mp,0);
  let questions=0,ticks=0;
  while(!b.result&&ticks++<800){
    if(!nextTurn(data,g,b))break;
    if(!prepareQuizAction(data,g,b))continue;
    setPending(b,chooseAction(data,g,b,actionOptions(data,g,b,b.turn.i),{supportAware:true}),{wordId:'equipment-upgrade-trial'});
    resolvePending(data,g,b,answers()<.8);questions++;
  }
  return {win:b.result==='win',result:b.result,questions,rounds:b.round,hp:initialHp-g.party.reduce((n,m)=>n+m.hp,0),mp:initialMp-g.party.reduce((n,m)=>n+m.mp,0)};
}
const results=cohorts.map(([name,g])=>{
  const runs=Array.from({length:samples},(_,i)=>fight(g,((i+1)*90223)>>>0));
  const knight=computeStats(data,g.party[1]),weights=g.party.map(m=>equipmentWeight(data,m));
  return {name,wins:runs.filter(r=>r.win).length,samples,runs:process.argv.includes('--raw')?runs:undefined,
    questions:avg(runs.map(r=>r.questions)),rounds:avg(runs.map(r=>r.rounds)),hpUsed:avg(runs.map(r=>r.hp)),mpUsed:avg(runs.map(r=>r.mp)),
    defender:{def:knight.def,res:knight.res},weaponPower:weaponPower(data,g.party[0],g.party[0].equip.weapon),
    load:weights.map(w=>`${w.total}/${w.cap}`)};
});
console.log(JSON.stringify({star,site:current.id,referenceLevel:levels[star-1],enemyRevision:currentEnemyTacticsRevision,results},null,2));
