import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {battleMaxHp,createBattle,makeEnemy,setPending,resolvePending} from '../js/battle.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const staffPassive='V2-white_mage-P08';

function fixture() {
  const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  for(const member of game.party) {
    member.lv=30;
    member.hp=maxHp(data,member);
    member.mp=maxMp(data,member);
  }
  // Isolated mechanics fixture: use actual skills, fixed starter gear and engine.
  // Learning/unlock chronology is not part of this test.
  for(const [idx,job,skills] of [[1,'paladin',['V2-paladin-A02']],
      [3,'white_mage',['V2-white_mage-A01','V2-white_mage-A02',staffPassive]],
      [4,'cook',['V2-cook-A08']]]) {
    const member=game.party[idx];member.job=job;
    if(!member.visitedJobs.includes(job))member.visitedJobs.push(job);
    member.learned=skills;
    member.loadout={actions:skills.filter(s=>s!==staffPassive),passives:skills.filter(s=>s===staffPassive),ultimate:[]};
    member.mp=maxMp(data,member);
  }
  const enemy=Object.assign(makeEnemy(data,'goblin',{lv:1}),{hp:100000,maxHp:100000});
  const battle=createBattle(data,game,{enemies:[enemy],seed:100});
  return {game,battle,target:game.party[0],ally:battle.allies[0]};
}
function cast(f,actor,skill,correct=true) {
  f.battle.round=1;f.battle.turn={side:'ally',i:actor,bleedProcessed:true};
  const before=f.game.party[actor].mp;
  setPending(f.battle,{type:'skill',skillId:skill,target:0},{});
  const r=resolvePending(data,f.game,f.battle,correct);
  assert.equal(r.blocked,undefined);
  assert.ok(f.game.party[actor].mp<before,skill);
}
test('聖杖の心得は実際に回復が許可された対象の余剰のみを障壁化し、呪い中の直接防護は別扱い',()=>{
  const ordinary=fixture(), cursed=fixture();
  for(const f of [ordinary,cursed])f.target.hp=maxHp(data,f.target)-1;
  cursed.ally.statuses.curse={turns:99,n:1};
  cast(ordinary,3,'V2-white_mage-A02');
  assert.equal(ordinary.target.hp,maxHp(data,ordinary.target));
  assert.ok(ordinary.ally.masterEffects['staff:3'].shield>0);
  assert.ok(ordinary.ally.masterEffects['staff:3'].shield<=maxHp(data,ordinary.target)*.10);

  const before=cursed.target.hp;
  cast(cursed,3,'V2-white_mage-A02');
  assert.equal(cursed.target.hp,before);
  assert.equal(cursed.ally.masterEffects['staff:3'],undefined);
  assert.ok(cursed.ally.statuses.curse);
  cast(cursed,1,'V2-paladin-A02');
  assert.ok(cursed.ally.masterEffects.blessing?.shield>0);
  assert.equal(cursed.target.hp,before);
});
test('戦闘中の最大HP上昇で増えた未回復分は聖杖の余剰障壁へ二重計上しない',()=>{
  const f=fixture();
  cast(f,4,'V2-cook-A08');
  const normal=maxHp(data,f.target),inBattle=battleMaxHp(data,f.game,f.battle,0);
  assert.ok(inBattle>normal);
  f.target.hp=normal-100;
  cast(f,3,'V2-white_mage-A01');
  assert.ok(f.target.hp>normal);
  assert.ok(f.target.hp<inBattle);
  assert.equal(f.ally.masterEffects['staff:3'],undefined);

  // A real surplus with the same temporary HP buff still creates a barrier.
  f.game.party[3].mp=maxMp(data,f.game.party[3]);
  f.target.hp=inBattle-1;
  cast(f,3,'V2-white_mage-A01');
  assert.equal(f.target.hp,inBattle);
  assert.ok(f.ally.masterEffects['staff:3'].shield>0);
  assert.ok(f.ally.masterEffects['staff:3'].shield<=normal*.10);
});
