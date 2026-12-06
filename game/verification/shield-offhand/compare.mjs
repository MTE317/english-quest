import { writeFileSync } from 'node:fs';
import { loadData, rngFor, fight, prepareNextBattle } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { learnBlock, learnSkill, equipBlock, equipSkill } from '../../js/growth.js';
import { makeEncounter } from '../../js/encounter.js';
import { makeGear, maxHp, maxMp, canEquip } from '../../js/character.js';
import { recoverAfterBattle } from '../../js/dungeon.js';
const data=loadData({worldLayout:'map5'});
const variants=['twohand','dual','small_shield','shield','great_shield'];
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const tiers=[1,2,3,5,6], levels=[6,12,18,24,28];
const accuracyList=[.65,.8,.95], seasons=data.seasons.map(x=>x.id);
const sum=(values)=>values.reduce((a,b)=>a+b,0);
const average=(values)=>values.length ? +(sum(values)/values.length).toFixed(3) : '';
const defAt=(kind,star)=>[...data.equipment.values()].find(d=>d.kind===kind&&d.star===star&&!d.unique&&!d.recipeId
 && (d.slot==='weapon' || d.slot==='shield') && d.source.includes('制作'));
const detail=[];
for (const node of nodes){
  const dg=data.dungeons.get(node.id), region=node.region??1, star=tiers[region-1], level=levels[region-1];
  const template=createNewGame(data,defaultPartySpecs(data));
  Object.assign(template.items,{potion:5,ether:3,revive_salts:2,antidote:2});
  for(const m of template.party){
    m.lv=level;m.ap=100;
    for(const slot of ['weapon','head','body','arm']){
      const old=data.equipment.get(m.equip[slot].id);
      const def=[...data.equipment.values()].find(d=>d.star===star&&d.slot===slot&&!d.unique&&!d.recipeId
        &&(slot==='weapon'?d.kind===old.kind:d.armorWeight===old.armorWeight));
      m.equip[slot]=makeGear(template,def.id);
    }
    for(const sk of data.skills.values()){
      if(sk.job!==m.job||sk.isFinal)continue;
      if(!learnBlock(data,m,sk))learnSkill(data,m,sk.id);
      if(!equipBlock(data,m,sk))equipSkill(data,m,sk.id);
    }
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const floors=data.dungeonFloors.filter(x=>x.dungeonId===node.id);
  for(const a of accuracyList)for(const [si,season] of seasons.entries()) {
    const seed=62941+8191*si+977*Number(node.key);
    for(const variant of variants) {
      const game=structuredClone(template);
      // Change the first sword-using frontline member only; five other members and their affordable baseline remain paired.
      const member=game.party.find(m=>m.job==='knight')??game.party[0];
      const main=defAt(variant==='twohand'?'greatsword':'sword',star);
      member.equip.weapon=makeGear(game,main.id,{rarity:'common'});
      const sub=variant==='twohand'?null:defAt(variant==='dual'?'sword':variant,star);
      member.equip.offhand=sub?makeGear(game,sub.id,{rarity:'common'}):null;
      if(sub&&!canEquip(data,member,'offhand',member.equip.offhand).ok)throw new Error(sub.id);
      member.hp=maxHp(data,member);member.mp=maxMp(data,member);
      const initial={...game.items}, hpMax=sum(game.party.map(m=>maxHp(data,m))), mpMax=sum(game.party.map(m=>maxMp(data,m)));
      let questions=0, fought=0, win=true;
      const rng=rngFor(seed);
      battleLoop:for(const row of floors)for(let index=0;index<row.battles;index++){
        if(fought)prepareNextBattle(data,game);
        const boss=Boolean(row.lastBattleIsBoss && index===row.battles-1);
        const enemies=makeEncounter(data,dg.id,row.floor,rng,{boss,season,elites:false});
        const run=fight(data,game,enemies,seed+31*fought,a,fought===0);
        fought++;questions+=run.questions;
        if(!run.win){win=false;break battleLoop;}
        if(row!==floors.at(-1)||index<row.battles-1)recoverAfterBattle(data,game);
      }
      detail.push({region,variant,win,questions,hp:sum(game.party.map(m=>m.hp))/hpMax,
        mp:sum(game.party.map(m=>m.mp))/mpMax,items:sum(Object.entries(initial).map(([id,c])=>c-(game.items[id]??0)))});
    }
  }
}
const fields=['map','variant','expeditions','wins','meanQuestionsOnWin','meanHpRemainingOnWin','meanMpRemainingOnWin','meanItemsOnWin'];
const lines=[fields.join(',')];
for(const map of [1,2,3,4,5,'all'])for(const v of variants){
  const rows=detail.filter(x=>(map==='all'||x.region===map)&&x.variant===v), wins=rows.filter(x=>x.win);
  lines.push([map,v,rows.length,wins.length,...['questions','hp','mp','items'].map(k=>average(wins.map(x=>x[k])))].join(','));
}
writeFileSync(new URL('paired-expeditions.csv',import.meta.url),lines.join('\n')+'\n');
console.log(lines.join('\n'));
