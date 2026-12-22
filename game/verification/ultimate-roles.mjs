// Run in a separate Node process per star, e.g. node game/verification/ultimate-roles.mjs 3 10
import assert from 'node:assert/strict';
import {fixture,formations,profiles,spec,prepareBenchmarkEnemies} from './star-winrate/measure.mjs';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../js/dungeon.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,elementMul} from '../js/battle.js';
import {chooseAction} from '../../sim/balance.mjs';
import {defaultPartySpecs} from '../js/game-state.js';

const star=Number(process.argv[2]), n=Number(process.argv[3]??10);
assert(star>=3&&star<=7&&n>0);
const live=await loadLiveData(), pin={};
pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin), combat=activeWorldEnemyCombatRules(d);
spec.jobs=defaultPartySpecs(d).map(s=>s.job);
const base=fixture(d,profiles.find(p=>p.star===star&&p.stage===3)).game;
const nodes=d.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending&&d.dungeonFloors.some(r=>r.dungeonId===x.id));
const groups={pack:[],boss:[]};
for(const node of nodes){
  const pool=formations(d,node,star===7?n*10:n,812);
  for(const [role,rows] of Object.entries({pack:[...pool.normal,...pool.strong].filter(x=>x.foes.length>=2),boss:pool.boss})){
    for(const row of rows)groups[role].push({...row,site:node.id});
  }
}
const id=job=>'V2-'+job+'-U01';
const party=d.skills.get(id('pirate')).effect.rules.sea_party_weapon;
const black=d.skills.get(id('black_mage')).effect.rules;
const variants=[
  ['pirate-old','pirate',.25,0],['pirate-A','pirate',.20,.40],['pirate-B','pirate',.15,.50],
  ['pirate-C','pirate',.10,.65],['overlord','overlord'],
  ['mage-old','black_mage',0],['mage-A','black_mage',.10],['mage-B','black_mage',.15],['mage-C','black_mage',.20],['sage','sage']
];
function fight({foes,seed,site,floor},[variant,job,rate,kill]){
  if(job==='pirate')Object.assign(party,{rate,onKill:kill});
  if(job==='black_mage')black.weak_damage=rate;
  const game=structuredClone(base), magic=job==='black_mage'||job==='sage';
  const actor=game.party.findIndex(m=>m.job===(magic?'black_mage':'warrior'));
  const owner=game.party[actor], skillId=id(job);
  // Isolate the first charged cast, independent of job unlock and AP progression.
  if(!owner.learned.includes(skillId))owner.learned.push(skillId);
  owner.loadout.ultimate=[skillId];
  owner.ultimateGauge=100;
  const b=createBattle(d,game,{enemies:prepareBenchmarkEnemies(foes,{...combat,dungeonId:site,floor}),seed,canFlee:false});
  let actions=0,cast=0,damage=0,kills=0,spent=0;
  const hp=()=>b.enemies.reduce((sum,e)=>sum+Math.max(0,e.hp),0);
  const key=id('pirate')+':kill';
  while(!b.result&&actions<300){
    if(!nextTurn(d,game,b))break;
    if(!prepareQuizAction(d,game,b))continue;
    const i=b.turn.i,o=actionOptions(d,game,b,i);
    const fire=i===actor&&!cast&&!o.ultimate?.reason;
    let act;
    if(fire){
      const enemies=b.enemies.filter(e=>e.hp>0);
      act={type:'skill',skillId,target:b.enemies.findIndex(e=>e.hp>0)};
      if(magic){
        const score=el=>enemies.reduce((s,e)=>s+elementMul(d,e,el),0);
        act.element=[...d.skills.get(skillId).effect.rules.choose_element].sort((a,b)=>score(b)-score(a))[0];
      }
    }else{
      act=chooseAction(d,game,b,o,{supportAware:true});
      if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))act={type:'redesignGuard'};
    }
    const living=b.enemies.filter(e=>e.hp>0).length;
    const before=hp(),boost=b.allies[i].masterEffects[key];
    setPending(b,act,{wordId:'ultimate-roles'});
    const r=resolvePending(d,game,b,true);
    assert(!r.blocked,JSON.stringify({site,variant,act,blocked:r.blocked}));
    actions++;
    if(fire){cast++;damage=before-hp();kills=living-b.enemies.filter(e=>e.hp>0).length;}
    if(boost&&!b.allies[i].masterEffects[key])spent++;
  }
  assert(['win','lose'].includes(b.result),site+' timeout');
  return {star,site,floor,seed,variant,win:Number(b.result==='win'),actions,cast,damage,kills,spent};
}
for(const [role,rows] of Object.entries(groups)){
  const samples=rows.sort((a,b)=>a.seed-b.seed).slice(0,n);
  assert.equal(samples.length,n);
  for(const row of samples)for(const variant of variants)console.log(JSON.stringify({role,...fight(row,variant)}));
}
