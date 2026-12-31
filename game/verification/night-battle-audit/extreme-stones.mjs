// Matched seed legal Lv120 capacity fixtures, NOT natural acquisition or
// a frequency estimate. The selected normal attack uses live battle resolver.
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp, canEquip } from '../../js/character.js';
import { makeFixedEquipmentGear } from '../../js/fixed-equipment.js';
import { createBattle, makeEnemy, nextTurn, prepareQuizAction, setPending, resolvePending, collectBattleHits } from '../../js/battle.js';
import { emptyMagicStoneState, expeditionMagicStoneSnapshot, validateMagicStoneLoadout } from '../../js/magic-stone-state.js';
import { stoneCritical, stonePenetration } from '../../js/magic-stone-combat.js';
import { magicStoneCatalog } from '../../js/magic-stone-catalog.js';

const d=await loadPublicGameData(), kits={
  none:[],
  burst:['gem_blade_race_dragon_high','gem_all_pursuit_lock_low','gem_all_atk_weak_low'],
  penetration:['gem_blade_race_dragon_low','gem_all_pursuit_lock_low','gem_all_atk_def_pierce_high'],
  mixed:['gem_blade_race_dragon_low','gem_all_pursuit_lock_low','gem_all_atk_weak_low','gem_all_atk_crit_low','gem_all_atk_def_pierce_low']
};
function go(seed,items,{immune=false,forceCrit=false}={}){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
  m.lv=120;for(const k of Object.keys(m.equip))m.equip[k]=null;
  m.loadout={actions:[],passives:[],ultimate:[]};
  const w=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,'weapon_sword_1h_s12',0);
  assert(canEquip(d,m,'weapon',w).ok);m.equip.weapon=w;
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  const instances=items.map((itemId,slotIndex)=>({uid:'ms:'+(slotIndex+1),itemId,ownerMemberId:m.id,slotIndex}));
  if(items.length)assert.equal(validateMagicStoneLoadout(instances,{level:120,group:'blade'}).used,5);
  g.magicStoneV1={...emptyMagicStoneState(),nextUid:instances.length+1,instances};
  const e=Object.assign(makeEnemy(d,'goblin'),{hp:1000000,maxHp:1000000,def:300,res:300,evasion:0,
    weak:immune?[]:['slash'],strongWeak:[],resist:[],immune:immune?['slash']:[],types:['dragon'],statusAffinity:{}});
  const b=createBattle(d,g,{enemies:[e],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  assert.equal(Boolean(b.magicStoneLoadouts),Boolean(items.length));
  b.round=1;b.enemies[0].stoneLockUntil=2;
  // This is deliberately a controlled critical headroom fixture; the
  // source buff is not claimed to be attainable in natural play.
  if(forceCrit)b.allies[0].buffs.crt=[1,2];
  b.queue=[{side:'ally',i:0}];
  assert.equal(nextTurn(d,g,b).i,0);assert(prepareQuizAction(d,g,b));
  setPending(b,{type:'attack',target:0},{wordId:'night-stone-extreme'});
  const mp=m.mp,result=collectBattleHits(b,()=>assert(!resolvePending(d,g,b,true).blocked));
  const damage=1000000-b.enemies[0].hp;
  assert(Number.isSafeInteger(damage)&&damage>=0&&m.hp>=0&&m.mp>=0);
  assert.equal(b.magicStoneRoot,undefined);
  assert.equal(m.mp,mp);
  return {damage,critical:b.log.some(l=>l.includes('会心')),rng:b.rng,hits:result.length};
}
for(const forceCrit of [false,true]){
  const rows=[];
  for(let t=0;t<32;t++){
    const seed=67003+t*11531;
    const builds=Object.fromEntries(Object.entries(kits).map(([id,items])=>[id,go(seed,items,{forceCrit})]));
    for(const [id,run] of Object.entries(builds))assert.equal(run.rng,builds.none.rng,id);
    rows.push({seed,builds});
  }
  const summary=Object.fromEntries(Object.keys(kits).map(id=>[id,{total:rows.reduce((a,r)=>a+r.builds[id].damage,0),
    crit:rows.filter(r=>r.builds[id].critical).length,miss:rows.filter(r=>r.builds[id].damage===0).length}]));
  assert(summary.burst.total>summary.none.total*1.5);
  assert(summary.penetration.total>summary.none.total);
  assert(summary.mixed.total>summary.none.total);
  console.log(JSON.stringify({kind:'attack',forceCrit,summary,rows}));
}
for(const seed of [67003,78534,90065])for(const [id,items] of Object.entries(kits))assert.equal(go(seed,items,{immune:true}).damage,0,id);
// Isolate exact supported cap boundaries; existing innate values above those
// caps remain unchanged instead of being weakened by equipping a stone.
const makeRoot=(...ids)=>({originSkillId:'NORMAL',stones:ids.map(id=>magicStoneCatalog.item(id))});
const pierce=makeRoot('gem_all_atk_def_pierce_high','gem_all_atk_res_pierce_high');
const crit=makeRoot('gem_all_atk_crit_high');
assert.equal(stonePenetration(pierce,true,.6),.7);assert.equal(stonePenetration(pierce,false,.85),.9);
assert.equal(stonePenetration(pierce,true,.8),.8);assert.equal(stoneCritical(crit,true,2.9),3);
assert.equal(stoneCritical(crit,true,3.1),3.1);
console.log(JSON.stringify({kind:'boundary',physicalPenetration:stonePenetration(pierce,true,.6),
 magicalPenetration:stonePenetration(pierce,false,.85),critical:stoneCritical(crit,true,2.9),
 immuneCases:3*Object.keys(kits).length,existingInnatePreserved:true}));
