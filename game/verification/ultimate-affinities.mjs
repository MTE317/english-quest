// Controlled comparison, separate from the natural turn order in ultimate-roles.mjs.
// No encounter weights. Each published enemy supplies one set of affinities.
import assert from 'node:assert/strict';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {catalogMonsters} from '../js/monster-catalog.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeGear,maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending} from '../js/battle.js';

const data=await loadLiveData();
data.balance.battle_formulas.ally_rand=[1,1];
data.balance.battle_formulas.crit_cap=0;
const pirate=data.skills.get('V2-pirate-U01').effect.rules.sea_party_weapon;
const mage=data.skills.get('V2-black_mage-U01').effect.rules;
const elements=job=>data.skills.get('V2-'+job+'-U01').effect.rules.choose_element;
const base=createNewGame(data,defaultPartySpecs(data));
const actor=job=>base.party.findIndex(m=>m.job===job);
base.party[actor('warrior')].equip.weapon=makeGear(base,'axe_t2');
base.party[actor('warrior')].equip.offhand=null;
for(const p of base.party){
  p.lv=10;
  p.hp=maxHp(data,p);
  p.mp=maxMp(data,p);
  p.ultimateGauge=100;
}
function play(foes,job,element,history,kill=false){
  const game=structuredClone(base),enemies=structuredClone(foes);
  const skillId='V2-'+job+'-U01', index=actor(element?'black_mage':'warrior');
  game.party[index].learned=[skillId];
  game.party[index].loadout.ultimate=[skillId];
  if(kill)enemies.push({...makeEnemy(data,'slime'),hp:1,weak:[],resist:[],immune:[],strongWeak:[]});
  const b=createBattle(data,game,{enemies,seed:42});
  b.round=1;
  if(history)b.allies[index].sovereignLastMagic=[history];
  const turns=element?[index]:[index,actor('knight'),actor('thief')];
  for(const i of turns){
    b.queue=[{side:'ally',i}];
    assert.deepEqual(nextTurn(data,game,b),{side:'ally',i});
    b.rng=42;
    setPending(b,i===index?{type:'skill',skillId,element,target:0}:{type:'attack',target:0},null);
    assert(!resolvePending(data,game,b,true).blocked);
    if(kill&&i===index)assert.equal(b.enemies.at(-1).hp,0);
  }
  return b.enemies.slice(0,foes.length).map(e=>100000-e.hp);
}
const foes=catalogMonsters(data).map(({id})=>({
  ...makeEnemy(data,id),lv:10,def:30,res:30,hp:100000,maxHp:100000,spd:30,boss:false,gearGapStar:1,
}));
function compare(label,left,right){
  assert.equal(left.length,right.length);
  const wins=left.filter((x,i)=>x>right[i]).length;
  const ties=left.filter((x,i)=>x===right[i]).length;
  console.log({label,wins,ties,losses:left.length-wins-ties,mean:left.reduce((a,b)=>a+b)/left.length});
}
function best(job,history){
  const result=[];
  for(let i=0;i<foes.length;i+=7){
    const group=foes.slice(i,i+7);
    const scores=elements(job).map(el=>play(group,job,el,history));
    result.push(...group.map((_,j)=>Math.max(...scores.map(row=>row[j]))));
  }
  return result;
}
const sage=best('sage'), ice=best('sage','ice');
for(const rate of [0,.10,.15,.20]){
  mage.weak_damage=rate;
  const black=best('black_mage');
  compare('mage '+rate,black,sage);
  compare('mage '+rate+' after ice',black,ice);
}
for(const kill of [false,true]){
  const hit=job=>foes.map(enemy=>play([enemy],job,null,null,kill)[0]);
  const overlord=hit('overlord');
  for(const [rate,onKill] of [[.25,0],[.2,.4],[.15,.5],[.10,.65]]){
    Object.assign(pirate,{rate,onKill});
    compare('pirate '+rate+' + '+onKill+' kill='+kill,hit('pirate'),overlord);
  }
}
