// The merged C50 probe and Weight C were previously measured separately.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {configs,fixture,seedAt} from '../difficulty-design/fixed.mjs';
import {makeGear,canEquip,commonWeaponSupport,maxHp,maxMp,gearDef,aptitudeGrade} from '../../js/character.js';
import {equipmentWeight,syncWeightGeneration} from '../../js/equipment-weight.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {learnAndEquipSkill} from '../../js/growth.js';
import {actionOptions,collectBattleHits,createBattle,makeEnemy,resolvePending,setPending} from '../../js/battle.js';

const live=await loadLiveData({legacySkillFixtures:true});
assert.equal(live.balance.equipment_weight.enabled,false);
const candidate={...live,balance:{...live.balance,equipment_weight:{...live.balance.equipment_weight,enabled:true}}};
const normal=['legacy','weight-only'];
const modes=[...normal,'c50-only','combined'];
const samples=8, rows=[];
const typeIds=['unarmed','fist','staff','spear','gun'];
const lineup=['monk','knight','thief','hunter','black_mage','white_mage'];
function quant(xs){return +(xs.reduce((x,y)=>x+y,0)/xs.length).toFixed(2);}
for(const star of [1,3,5,7]){
  const [site]=configs[star-1], node=live.worldRoutes.nodes.find(n=>n.id===site);
  const target=makeEnemy(live,node.bossId,{dungeonId:site,boss:true});
  const shared=fixture(live,star,target,4,lineup,'boss');
  const lo=shared.g.party[0];
  if(!lo.learned.includes('monk_A03')) learnAndEquipSkill(live,lo,'monk_A03');
  assert(lo.loadout.actions.includes('monk_A03'));
  for(const enh of [0,10])for(const kind of typeIds)for(const mode of modes){
    const weighted=mode==='weight-only'||mode==='combined', data=weighted?candidate:live;
    const g=structuredClone(shared.g), m=g.party[0];
    if(weighted)syncWeightGeneration(data,g,null,{town:true});
    const def=kind==='unarmed'?null:dropRefreshPool(live,star).find(x=>x.category==='weapon'&&x.kind===kind)?.defs[0];
    if(kind!=='unarmed'&&!def)continue;
    m.equip.weapon=def?makeGear(g,def.id,{rarity:'rare',enh}):null;
    const equip=m.equip.weapon;
    if(equip) assert(canEquip(data,m,'weapon',equip).ok);
    if(weighted)assert(equipmentWeight(data,m).ok);
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    const bonus=equip?commonWeaponSupport(data,m,equip,{discipline:'qigong'}):0;
    if(kind==='gun'||kind==='unarmed')assert.equal(bonus,0);
    const out=Array.from({length:samples},(_,i)=>{
      const state=structuredClone(g);
      const b=createBattle(data,state,{enemies:[structuredClone(target)],seed:seedAt(i,0x63ff2cd1),firstBattle:true});
      b.round=1;b.turn={side:'ally',i:0};
      if(!normal.includes(mode)) b.combatFormula={mode:'split',equipmentElements:'C50',enemySplit:false,
        referenceProfiles:{monk_A03:{weights:{str:1},equipment:['common',.40]}}};
      const valid=actionOptions(data,state,b,0).skills.find(x=>x.skill.id==='monk_A03');
      assert(valid&&!valid.reason,`${kind}:${valid?.reason}`);
      setPending(b,{type:'skill',skillId:'monk_A03',target:0},{wordId:'qigong-bridge'});
      let result;
      const hits=collectBattleHits(b,()=>{result=resolvePending(data,state,b,true);});
      assert(!result.blocked);
      return hits.filter(x=>x.target.side==='enemy').reduce((s,x)=>s+(x.damage??0),0);
    });
    rows.push({star,enh,kind,mode,enemy:target.monsterId,equip:equip&&gearDef(data,equip).id,
      oldGrade:def&&aptitudeGrade(live,m.job,def),weight:equipmentWeight(data,m)?.total??null,
      supportedAmount:bonus,appliedSupport:normal.includes(mode)?0:bonus*.4,meanDamage:quant(out),samples});
  }
}
console.log(JSON.stringify({anchor:'970491f0',n:samples,rows}));
