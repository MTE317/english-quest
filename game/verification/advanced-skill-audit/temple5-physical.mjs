import { loadAuditData } from './audit-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { changeJob,equipSkill } from '../../js/growth.js';
import { canEquip,makeGear,maxHp,maxMp } from '../../js/character.js';
import { createBattle,collectBattleHits,makeEnemy,setPending,resolvePending } from '../../js/battle.js';
import { writeFileSync } from 'node:fs';
const data=loadAuditData(),retuned=data.skillRulebook.get('pirate_A05');
function caseDamage({id,job='pirate',level=23,star=4,enh=0,enemy,old=false}){
 const sum={dmg:0,mp:0};
 for(let seed=1;seed<=48;seed++){
  if(old)data.skillRulebook.delete('pirate_A05');else data.skillRulebook.set('pirate_A05',retuned);
  const game=createNewGame(data,defaultPartySpecs(data));game.facilities.temple=5;game.gold=100000;
  changeJob(data,game,0,'pirate');const m=game.party[0];m.learned.push(id);(m.skillLevels??={})[id]=id==='pirate_A01'?5:3;equipSkill(data,m,id);
  if(job!=='pirate')changeJob(data,game,0,job);
  m.lv=level;
  const def=[...data.equipment.values()].find(d=>d.slot==='weapon'&&d.kind==='sword'&&d.star===star&&!d.unique&&canEquip(data,m,'weapon',{id:d.id}).ok);
  m.equip.weapon=makeGear(game,def.id);m.equip.weapon.enh=enh;
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  const e=makeEnemy(data,enemy,{lv:level});e.hp=100000;e.maxHp=100000;
  const b=createBattle(data,game,{enemies:[e],seed:Math.imul(seed,0x9e3779b1)});b.round=1;
  b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
  const mp=m.mp;setPending(b,{type:'skill',skillId:id,target:0},{wordId:'audit'});
  const hits=collectBattleHits(b,()=>resolvePending(data,game,b,true));
  sum.dmg+=hits.reduce((a,h)=>a+h.damage,0);sum.mp+=mp-m.mp;sum.weapon=def.id;sum.def=e.def;
 }
 return {...sum,dmg:Math.round(sum.dmg/48*100)/100,mp:sum.mp/48};
}
const matches=Object.entries(Object.fromEntries([...data.monsters].filter(([id,x])=>/ゴブリン|バール|アクアガード|骸骨騎士|黒騎士|ゴーレム/.test(x.name))))
 .map(([id])=>id).filter(id=>['goblin','map3_bounty_barl','map2_reservoir_aquaguard','map1_castle_knight','map1_castle_mordred','golem'].includes(id));
const result=matches.map(enemy=>({enemy,before:caseDamage({enemy,id:'pirate_A05',old:true}),after:caseDamage({enemy,id:'pirate_A05'}),starter:caseDamage({enemy,id:'pirate_A01'})}));
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
