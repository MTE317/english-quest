import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,battleRewards,stealableIds,attackProfile} from '../js/battle.js';
import {specialRewardEnemies} from '../js/enemy-redesign-special.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';
import {materialsForEnemy} from '../js/loot.js';
import {readCombatFormula} from '../js/combat-formula.js';

const data=await loadPublicGameData();
const makeGame=()=>createNewGame(data,defaultPartySpecs(data));
function command(game,b,target=0,actor=0) {
  b.round=Math.max(b.round,1);b.pending=null;b.turn={side:'ally',i:actor};
  b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
  setPending(b,{type:'attack',target},{wordId:'test'});
  resolvePending(data,game,b,true);
}

test('engine: direct reflection returns once without dealing HP loss or adding status',()=>{
  const game=makeGame(),enemy=makeEnemy(data,'slime',{lv:1,dungeonId:'map1_grassland'});
  enemy.hp=enemy.maxHp=100000;enemy.evasion=0;enemy.immune=[];
  enemy.redesignSpecial={reflector:{magic:false}};
  const b=createBattle(data,game,{enemies:[enemy],seed:37});
  let actor=game.party.findIndex((m,i)=>attackProfile(data,m,b.allies[i],enemy,null,false,()=>1,readCombatFormula(b)).kind==='phys');
  assert.ok(actor>=0);
  const before=game.party[actor].hp;
  command(game,b,0,actor);
  assert.equal(enemy.hp,enemy.maxHp);
  assert.ok(game.party[actor].hp<before);
  assert.equal(Object.keys(b.enemySpecialState.reflection).length,0);
  assert.equal(b.log.filter(x=>x.includes('に反射！')).length,1);
});
test('engine: split keeps original rewards, stable target indices and no extra steal',()=>{
  const game=makeGame(),enemy=makeEnemy(data,'slime',{lv:1,dungeonId:'map1_grassland'});
  enemy.hp=enemy.maxHp=10000;enemy.evasion=0;enemy.def=enemy.res=0;
  enemy.redesignSpecial={kind:'split',threshold:40,children:[['子A','blunt',.5,false,1],['子B','blunt',.5,false,1]]};
  const b=createBattle(data,game,{enemies:[enemy],seed:11});
  const before=battleRewards(data,game,b,{dungeonId:'map1_grassland'});
  enemy.hp=4000;command(game,b);
  assert.equal(b.enemies.length,3);assert.equal(b.enemies[0].redesignRetired,true);
  const resumed=JSON.parse(JSON.stringify(b)),parts=resumed.enemies.slice(1);
  assert.ok(parts.every(p=>stealableIds(data,p).length===0));
  assert.ok(parts.every(p=>p.redesignSpecialOriginals[0]===0));
  parts[0].hp=0;assert.equal(specialRewardEnemies(resumed,{won:false})[0].hp,10000);
  parts[1].hp=0;resumed.result=null;
  nextTurn(data,game,resumed);
  assert.equal(resumed.result,'win');
  const defeated=specialRewardEnemies(resumed,{won:true});
  assert.equal(defeated.length,1);assert.equal(defeated[0].hp,0);
  const after=battleRewards(data,game,resumed,{dungeonId:'map1_grassland'});
  assert.deepEqual(after,before);
  const previous=game.catalog.defeats?.slime??0;
  recordMonsterDefeats(game,defeated,{won:true});
  assert.equal(game.catalog.defeats.slime,previous+1);
  assert.deepEqual(materialsForEnemy(data,'map1_grassland',{...enemy,redesignCaptured:true},()=>0),[]);
});
