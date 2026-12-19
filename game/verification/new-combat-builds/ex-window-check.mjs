// The same authored incoming AoE, paid by the current enemy profile. The
// charge and HP are staged to isolate a one-window EX decision, not a route.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { fixture } from '../difficulty-design/fixed.mjs';
import { makeEnemy,nextTurn,collectBattleHits } from '../../js/battle.js';
import { maxHp,maxMp } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { createStage7,equipStage7,stage7Options,stage7Resolve,startStage7Battle } from '../combat-stage7/runtime.mjs';

const site='map3_ocean_palace', foe='map3_palace_neptos';
const ids=['warrior_U01','knight_U01','white_mage_U01'];
const sum=xs=>xs.reduce((a,b)=>a+b,0);

export async function compareWindow(){
  const base=await loadLiveData({legacySkillFixtures:true}), boss=makeEnemy(base,foe,{boss:true,dungeonId:site});
  const source=fixture(base,4,boss,4).g;
  const arm=(choice,hpFraction)=>{
    const trial=createStage7(base,source,{verification:true});
    const {data,game}=trial;
    const actor=game.party.findIndex(m=>m.job==='warrior'), leader=game.party[actor];
    leader.learned=[...new Set([...leader.learned,...ids])];
    leader.visitedJobs=[...new Set([...leader.visitedJobs,'warrior','knight','white_mage'])];
    for(const id of ids)equipStage7(trial,leader,id);
    for(const m of game.party){
      for(const k of ['arm','head','body','offhand'])if(!equipmentWeight(data,m).ok)m.equip[k]=null;
      m.hp=Math.max(1,Math.floor(maxHp(data,m)*hpFraction));m.mp=maxMp(data,m);
    }
    leader.ultimateGauge=100;
    const enemy=structuredClone(boss);
    const skill=enemy.skillProfile.skills.find(s=>s.id===foe+'_signature');
    assert.equal(skill.kind,'charge');assert.equal(skill.targets,'all');
    const b=startStage7Battle(trial,{enemies:[enemy],seed:814213});
    // Recreate an already announced charge; change neither its target logic nor values.
    b.round=3;b.turn={side:'ally',i:actor,bleedProcessed:true};b.queue=[];
    enemy.redesignCharge={round:3,skill,targets:game.party.map((_,i)=>i)};
    const hp=()=>game.party.map(m=>m.hp);
    const before=hp(),act=skillId=>{
      const option=stage7Options(trial,b,actor).ultimates.find(x=>x.skill.id===skillId);
      assert.equal(option?.reason,'');
      stage7Resolve(trial,b,{type:'skill',skillId,target:0},null,true);
    };
    if(choice==='guard')act('knight_U01');
    if(choice==='healEarly')act('white_mage_U01');
    if(choice==='saveThenHeal')stage7Resolve(trial,b,{type:'redesignGuard'},null,true);
    const hpAfterChoice=hp(),moves=[];
    const hits=collectBattleHits(b,()=>nextTurn(data,game,b,{onEnemyAction:(_i,name)=>moves.push(name)}),{recoveries:true});
    assert.equal(moves.length,1,'fixture should consume exactly one enemy action');
    const afterIncoming=hp();
    const ko=afterIncoming.filter(n=>n===0).length;
    const healPossible=leader.hp>0&&leader.ultimateGauge>=100;
    if(choice==='saveThenHeal'&&healPossible&&!b.result){
      // Isolate the next available action, not a claim about initiative order.
      b.turn={side:'ally',i:actor,bleedProcessed:true};
      act('white_mage_U01');
    }
    return {choice,hpFraction,startingPartyHp:sum(before),partyHpAfterChoice:sum(hpAfterChoice),
      partyHpAfterIncoming:sum(afterIncoming),partyHpAfterFollowUp:sum(hp()),koBeforeFollowUp:ko,
      livingAfterFollowUp:hp().filter(n=>n>0).length,exAfterFollowUp:leader.ultimateGauge,enemyMove:moves[0],
      hpDamage:sum(hits.filter(h=>h.target.side==='ally').map(h=>h.damage??0))};
  };
  const rows=[.15,.35,.65].flatMap(f=>['guard','healEarly','saveThenHeal'].map(c=>arm(c,f)));
  assert(rows.every(x=>x.enemyMove===rows[0].enemyMove),'unpaired enemy action');
  return rows;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await compareWindow(),null,2));
