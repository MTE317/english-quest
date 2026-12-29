import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {changeJob,learnSkill,equipSkill,upgradeSkill,usedCapacity} from '../js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending,collectBattleHits} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const monk='V2-monk-P09',ninja='V2-ninja-P05',overlord='V2-overlord-P05';
function run(passives,partyFollowup,stone,seed){
  const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  g.unlockedJobs=data.jobs.map(j=>j.id);
  for(const i of [0,1]){
    const m=g.party[i],original=m.job;
    const gear=m.equip;
    m.equip={};m.lv=110;m.ap=100000;
    m.loadout={actions:[],passives:[],ultimate:[]};
    for(const id of i===0?passives:partyFollowup?[overlord]:[]){
      const s=data.skills.get(id);
      if(m.job!==s.job)changeJob(data,g,i,s.job);
      learnSkill(data,m,id);
      for(let l=0;l<4;l++)upgradeSkill(data,m,id);
      equipSkill(data,m,id);
    }
    if(m.job!==original)changeJob(data,g,i,original);
    m.equip=gear;
    assert.ok(usedCapacity(data,m).passives<=15);
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const m=g.party[0];
  if(stone)g.magicStoneV1={...emptyMagicStoneState(),nextUid:2,instances:[{uid:'ms:1',itemId:'gem_all_atk_normal_low',ownerMemberId:m.id,slotIndex:0}]};
  const enemy={...makeEnemy(data,'goblin',{lv:1}),hp:1000000,maxHp:1000000,evasion:0,def:0,res:0};
  const b=createBattle(data,g,{enemies:[enemy],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
  assert.equal(Boolean(b.magicStoneLoadouts),stone);
  setPending(b,{type:'attack',target:0},{answerIndex:0});
  const hits=collectBattleHits(b,()=>assert.ok(!resolvePending(data,g,b,true).blocked)).filter(h=>h.target.side==='enemy');
  return {damage:hits.map(h=>h.damage),log:b.log.slice(-15),used:b.allies[1].sovereignFollowupRound};
}
test('ordinary, opening and party followups share one action slot; stones do not amplify a repeat',()=>{
  for(let seed=1;seed<=4;seed++){
    const plain=run([monk],false,false,seed);
    assert.equal(plain.damage.length,2,JSON.stringify(plain));
    const opening=run([ninja],false,false,seed);
    assert.equal(opening.damage.length,2,JSON.stringify(opening));
    const ally=run([],true,false,seed);
    assert.equal(ally.damage.length,2,JSON.stringify(ally));
    for(const result of [run([monk,ninja],false,false,seed),run([monk],true,false,seed),run([monk,ninja],true,true,seed)])
      assert.equal(result.damage.length,2,JSON.stringify(result));
    assert.equal(run([monk],true,false,seed).used,undefined);
    const stoned=run([monk],false,true,seed);
    assert.ok(stoned.damage[0]>plain.damage[0]);
    assert.equal(stoned.damage[1],plain.damage[1]);
  }
});
