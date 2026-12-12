import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {configs,fixture} from '../difficulty-design/fixed.mjs';
import {commonWeaponSupport,computeStats,makeGear,canEquip} from '../../js/character.js';
import {makeEnemy} from '../../js/battle.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {affinityShares,componentDamage,grouped,incoming,statusChance,resourceBudget} from './candidate.mjs';

const rows=(...xs)=>xs.map(([key,rate,element])=>({key,rate,element}));
const factor=(o,e,c)=>grouped('offensive',o)*grouped('elemental',e)*grouped('conditional',c);
const round=n=>Math.round(n*10000)/10000;
const probe={theoretical:[],qigong:[],controls:[],mp:[],barrier:[]};
for(const scenario of [
 ['no bonuses',[],[],[]],
 ['single focus',rows(['weaponSkill',.4]),rows(['element',.5]),rows(['weak',.3])],
 ['all group caps',rows(['weaponSkill',.4],['weaponType',.6],['generic',.6]),rows(['element',1.5]),rows(['species',.6],['status',.6])],
 ['all caps + backlash',rows(['weaponSkill',.4],['weaponType',.6],['generic',.6],['generic',-.3]),rows(['element',1.5]),rows(['species',.6],['status',.6])],
]) {
  const [label,o,e,c]=scenario,value=factor(o,e,c);
  probe.theoretical.push({label,multiplier:round(value),criticalWeak:round(value*6),sensitivityCeiling6:round(Math.min(6,value))});
}
const data=await loadLiveData();
for(const star of [1,4,7]) {
  const [site]=configs[star-1], node=data.worldRoutes.nodes.find(x=>x.id===site);
  const enemy=makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  const {g}=fixture(data,star,enemy,2,['monk','knight','thief','hunter','black_mage','white_mage']);
  const m=g.party[0];
  for(const kind of ['unarmed','fist','staff','spear','gun'])for(const enh of [0,5,10]) {
    const id=kind==='unarmed'?null:kind+'_t2';
    // Common support is keyed by actual ★, so use same deterministic drop
    // choices as the standard roster, not a forged equipment level.
    const def=id&&dropRefreshPool(data,star).flatMap(r=>r.defs)
      .find(d=>d.slot==='weapon'&&d.kind===kind&&!d.unique);
    if(id)assert(def,kind+':'+star);
    const gear=def?makeGear(g,def.id,{rarity:'rare',enh}):null;
    if(gear)Object.assign(gear,{dropRarityGeneration:1,dropRarityFill:data.balance.loot_refresh.rarityFirst.gapFill[2],
      dropRarityEnhance:data.balance.loot_refresh.rarityFirst.enhanceGapPerLevel,dropRarityStarOneBase:data.balance.loot_refresh.rarityFirst.starOneWeaponBase,dropRefresh:true});
    const old={...m,equip:{...m.equip,offhand:null,weapon:gear}};
    const weighted={...old,equipmentWeightGeneration:1};
    assert(!gear||canEquip(data,weighted,'weapon',gear).ok);
    for(const [mode,member,rate] of [['legacy',old,0],['weight only',weighted,0],['prototype only',old,.4],['both',weighted,.4]]) {
      const stats=computeStats(data,member);
      const eligible=commonWeaponSupport(data,member,gear,{discipline:'qigong'});
      const raw=componentDamage({power:stats.str+rate*eligible,shares:affinityShares({kind:'ability',skill:['none']}),
        kind:'physical',target:{def:enemy.def,res:enemy.res}});
      probe.qigong.push({star,site,target:enemy.monsterId,level:member.lv,weapon:gear?.id??null,kind,enh,mode,
        eligible,applied:round(eligible*rate),weight:equipmentWeight(data,weighted).total,str:stats.str,enemyDef:enemy.def,enemyRes:enemy.res,
        beforeMultiplier:raw.damage});
    }
  }
}
for(const id of ['poison','stun','freeze','sleep'])for(const resistance of [.5,1,1.5]) {
  const control=id!=='poison';
  const p=(hits,guarded=false)=>statusChance({id,equipment:[.15,.15],passive:[.5],resistance,boss:true,control,hits,guarded});
  probe.controls.push({id,resistance,first:p(0),sixAttackers:round(1-(1-p(0))**6),sixAfterSameStatus:round(1-(1-p(1))**6),onProtectedRound:p(0,true)});
}
for(const c of [.25,.5,1]) {
  const b=resourceBudget(600,c);let total=0, normal=0;
  for(let round=0;round<30;round++)for(let party=0;party<6;party++) {
    total+=b.generate(20,100);normal+=b.normal(100,100);
  }
  probe.mp.push({capShare:c,generated:total,normalSeparate:normal,remaining:b.remaining});
}
for(const guard of [0,.5,.8]) {
  const dmg=incoming({amount:1000,resistance:.8,genericCut:.7,guard,barrier:0,floorBeforeGuard:false});
  const remaining=Array.from({length:10},(_,i)=>incoming({amount:1000,resistance:.8,genericCut:.7,guard,barrier:Math.max(0,500-i*dmg.beforeBarrier),floorBeforeGuard:false}).hp);
  probe.barrier.push({guard,beforeBarrier:dmg.beforeBarrier,floorBeforeGuard:incoming({amount:1000,resistance:.8,genericCut:.7,guard,floorBeforeGuard:true}).beforeBarrier,hpLoss10:remaining.reduce((a,b)=>a+b,0),
    refreshEveryHitHpLoss:incoming({amount:1000,resistance:.8,genericCut:.7,guard,barrier:500,floorBeforeGuard:false}).hp});
}
assert(probe.qigong.some(r=>r.mode==='both'&&r.kind==='staff'&&r.applied>0));
assert(probe.qigong.every(r=>r.kind!=='gun'||r.applied===0));
assert(probe.barrier.every(r=>r.hpLoss10>0&&r.refreshEveryHitHpLoss===0));
const output=JSON.stringify(probe,null,2)+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('stress-results.json',import.meta.url),output);
else process.stdout.write(output);
