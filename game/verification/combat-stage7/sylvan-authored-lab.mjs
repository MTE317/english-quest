import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBattle, makeEnemy } from '../../js/battle.js';

export const BOSS_ID='map2_gate_sylvan';
export const DUNGEON_ID='map2_forest_king_gate';
const ledger=JSON.parse(readFileSync(new URL('../../../docs/design/boss-tactics-20261212/boss-design.json',import.meta.url),'utf8'));

function compileSylvan(data) {
  assert.equal(ledger.designOnly,true);
  const row=ledger.bosses.find(x=>x.id===BOSS_ID);
  assert.equal(row.location.id,DUNGEON_ID);
  assert.deepEqual(row.location.enemies,[BOSS_ID]);
  assert.deepEqual(row.actions.map(x=>x.id),['basic','roots','bark','regrowth']);
  const mapped=row.actions.map(a=>{
    assert(a.priority==null,'unmapped priority');
    assert(['physical','magic'].includes(a.type),'unmapped damage path');
    assert(a.name && a.weight>0 && Number.isSafeInteger(a.mp) && a.mp>=0 &&
      Number.isSafeInteger(a.cooldown) && a.cooldown>=0, 'invalid action price');
    const {id,name,kind,element,power,weight,mp,cooldown,maxUses}=a;
    return {id,name,kind,element,power,weight,mp,cooldown,maxUses,magic:a.type==='magic',targets:a.target};
  });
  const [basic,roots,bark,regen]=mapped;
  assert.deepEqual([basic.kind,basic.magic,basic.element,basic.targets,basic.mp,basic.cooldown,
    row.actions[0].condition,row.actions[0].effect],['attack',false,'blunt',2,0,0,'常時','—']);
  basic.basic=true;
  assert.deepEqual([roots.kind,roots.magic,roots.element,roots.targets],['attack',false,'earth',3]);
  const [,minimum]=/^味方(\d+)人以上$/.exec(row.actions[1].condition)??[];
  const [,bind,duration]=/^束縛(\d+)%・(\d+)対象行動$/.exec(row.actions[1].effect)??[];
  assert(minimum && bind>0 && bind<=100 && duration,'unmapped roots semantics');
  assert.equal(data.statusEffects.get('bind').turns,Number(duration),
    'engine uses global Bind duration; do not silently override it');
  roots.when={minPlayerTargets:Number(minimum)};
  roots.ailments=[{id:'bind',rate:Number(bind)/100}];
  assert.deepEqual([bark.kind,bark.magic,bark.targets,row.actions[2].condition],['buff',true,'self','DEFバフなし']);
  const [,buff,turns]=/^DEF\+(\d+)%・(\d+)対象行動$/.exec(row.actions[2].effect)??[];
  assert(buff>0 && buff<=100 && turns,'unmapped Bark effect');
  Object.assign(bark,{stat:'def',rate:Number(buff)/100,turns:Number(turns),when:{unbuffedStat:'def'}});
  assert.deepEqual([regen.kind,regen.magic,regen.targets,regen.maxUses],['heal',true,'self',2]);
  const [,hp]=/^自己HP(\d+)%以下・回復可能$/.exec(row.actions[3].condition)??[];
  const [,restore]=/^最大HP(\d+)%回復、火傷時半減候補$/.exec(row.actions[3].effect)??[];
  assert(hp>0 && hp<100 && restore>0 && restore<=50,'unmapped Regrowth semantics');
  // Both gates are explicit: a missing target HP gate falls back to 55% in the live engine.
  Object.assign(regen,{rate:Number(restore)/100,when:{selfHpAtMost:Number(hp),targetHpAtMost:Number(hp)}});
  return {version:2,level:row.currentLevel,role:row.grade,skills:mapped};
}

export function createSylvanLab(data,game,{verification=false,mode='live',seed}={}) {
  if (!['live','authored'].includes(mode) || (mode==='authored' && verification!==true))
    throw new Error('explicit verification required for authored Sylvan');
  let enemy=makeEnemy(data,BOSS_ID,{boss:true,dungeonId:DUNGEON_ID});
  if (mode==='authored') {
    enemy=authoredSylvanEnemy(data,enemy,{verification});
  }
  return createBattle(data,game,{enemies:[enemy],seed});
}

export function authoredSylvanEnemy(data,enemy,{verification=false}={}){
  assert(verification===true,'explicit verification required');
  assert.equal(enemy.monsterId,BOSS_ID);
  assert.equal(enemy.skillProfile?.version,2,'unexpected live dispatch generation');
  assert(!enemy.redesignCharge&&!Object.values(enemy.skillUses??{}).some(n=>n>0),'fresh battle only');
  const profile=compileSylvan(data);
  assert.equal(enemy.lv,profile.level,'tactics ledger level drift');
  return {...enemy,skillProfile:profile};
}
