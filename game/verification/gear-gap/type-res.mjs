// node game/verification/gear-gap/type-res.mjs STAR [draws=12] [gearGap=2] [role=normal]
// CSV: star,site,draw,speciesPct,elementPct,win,questions,outcome,element,armorFactor
// Compare equipment choices by replacing rare affixes, never adding extra slots.
// The 30/50% scenarios deliberately simulate higher caps than the live rule.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles,spec} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {defaultPartySpecs} from '../../js/game-state.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {gearDef,affixSum,maxHp,maxMp,equipmentRequiredLevel} from '../../js/character.js';
import {commonAffixV2Candidates} from '../../js/affix-rulebook-v2.js';
import {armorStarFactor} from '../../js/early-encounter-balance.js';

const live=await loadLiveData(), data=liveStats(live), rules=activeWorldEnemyCombatRules(live);
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const star=Number(process.argv[2]), count=Number(process.argv[3]??12);
const profile=profiles.find(p=>p.star===star&&p.stage===1);
const sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
const salt=20951, parties=new Map();
const gap=Number(process.argv[4]??2);
const role=process.argv[5]??'normal';
assert(Number.isInteger(star)&&star>=3&&star<=7&&Number.isInteger(count)&&count>0);
assert([0,2].includes(gap));
function party(lv){
  if(!parties.has(lv)){
    const {game,snapshot}=fixture(data,{...profile,lv,offset:-gap,rarities:[[2,100]],enh:[3],useful:1},{supplies:'starter-budget'});
    for(const m of snapshot)for(const slot of ['weapon','body','head','arm'])assert.equal(m.gear[slot]?.star,star-gap);
    parties.set(lv,game);
  }
  return structuredClone(parties.get(lv));
}
for(const node of sites)for(const [i,f] of formations(data,node,count,salt)[role].entries()){
  const seed=seedFor(salt,node.id,i);
  const lead=f.foes[0], key='TYPE_RES:'+lead.types[0];
  const element=String(lead.attackElement).split('|')[0];
  const attr='ELEM_RES:'+element;
  assert(data.affixV2.registry.has(key));
  assert(f.foes.every(e=>e.gearGapStar===star));
  const lv=Math.max(...f.foes.map(e=>e.lv));
  if(lv<equipmentRequiredLevel({star:star-gap},data))continue;
  const cases=[[0,0],[10,0],[20,0],[30,0],[50,0],[0,30],[20,30],[50,30]];
  for(const [cap,elem] of cases){
    const g=party(lv);
    // Only the primary species is targeted, and only during this benchmark.
    const rule=data.affixV2.registry.get(key);
    const liveCap=rule.cap;
    rule.cap=Math.max(liveCap,cap);
    for(const m of g.party){
      const pieces=['body','head','arm','cloak','accessory1','accessory2'].map(s=>m.equip[s]).filter(Boolean);
      let left=cap, extra=element==='none'?0:elem;
      for(const item of pieces){
        const legal=new Set(commonAffixV2Candidates(data,gearDef(data,item)).map(r=>r.id));
        const replace=Object.keys(item.affixes);
        for(const [id,value] of [[key,Math.min(cap===50?13:10,left)],[attr,Math.min(15,extra)]]){
          if(!value||!legal.has(id)||!replace.length)continue;
          const old=replace.pop();
          delete item.affixes[old];
          item.affixes[id]=value;
          if(id===key)left-=value;
          else extra-=value;
        }
      }
      assert.equal(left,0); assert.equal(extra,0);
      assert(affixSum(m,key,data)>=cap);
      m.hp=maxHp(data,m);
      m.mp=maxMp(data,m);
    }
    const enemies=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
    const b=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
    const r=runBattle(data,g,b,seed,1,'standard',{maxQuestions:800,priorityDiagnostic:{}});
    rule.cap=liveCap;
    assert.equal(r.questions,r.correct);
    console.log([star,node.id,i,cap,elem,+(r.outcome==='win'),r.questions,r.outcome,element,armorStarFactor(star,star-gap,star-gap,star-gap)].join(','));
  }
}
