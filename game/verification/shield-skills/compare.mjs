// Fixed equipment / learned-skill comparison using the production combat engine.
import {writeFileSync} from 'node:fs';
import {loadData,rngFor,chooseAction,prepareNextBattle} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip} from '../../js/character.js';
import {makeEncounter} from '../../js/encounter.js';
import {recoverAfterBattle} from '../../js/dungeon.js';
import {createBattle,nextTurn,actionOptions,prepareQuizAction,setPending,resolvePending,finishBattle} from '../../js/battle.js';
import {learnBlock,learnSkill,equipBlock,equipSkill} from '../../js/growth.js';
const data=loadData({worldLayout:'map5'});
const variants=[
 ['小盾回避','small_shield',['thief_P07','thief_P05'],null],
 ['盾攻守','shield',[],'warrior_A10'],
 ['盾反撃','shield',[],'gladiator_A10'],
 ['大盾護衛','great_shield',[],'knight_A01'],
 ['大盾物理','great_shield',['knight_P06'],'knight_A10'],
 ['盾魔法','shield',['paladin_P06'],null],
 ['二刀流','dual',['gladiator_P06'],null],
 ['両手武器',null,[],null],
 ['戦士継承','great_shield',['knight_P06'],'knight_A10'],
];
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending),tiers=[1,2,3,5,6],levels=[6,12,18,24,28];
const skillCount={},rows=[];
function teach(m,id,L=1){m.learned=[...new Set([...m.learned,id])];m.skillLevels??={};m.skillLevels[id]=L;const key=data.skills.get(id).kind==='passive'?'passives':'actions';m.loadout[key].push(id);}
function fight(game,enemies,seed,accuracy,actor,special){
 const b=createBattle(data,game,{enemies,seed,canFlee:false}),answer=rngFor(seed^0x5f3759df);let questions=0,used=0;
 while(nextTurn(data,game,b)&&questions<400){
  const i=b.turn.i,opts=actionOptions(data,game,b,i);let action=chooseAction(data,game,b,opts);
  if(i===actor&&special){
   const ready=opts.skills.find(x=>x.skill.id===special&&!x.reason),a=b.allies[i];
   const target=special==='knight_A01'?game.party.map((m,t)=>({m,t})).filter(x=>x.t!==i&&x.m.hp>0).sort((x,y)=>x.m.hp/maxHp(data,x.m)-y.m.hp/maxHp(data,y.m))[0]?.t:0;
   const use=special==='knight_A01'?!a.masterCover:special==='warrior_A10'||used%2===0;
   if(ready&&use&&target!=null)action={type:'skill',skillId:special,target};used++;
  }
  if(!prepareQuizAction(data,game,b))continue;
  if(action.skillId)skillCount[action.skillId]=(skillCount[action.skillId]??0)+1;
  setPending(b,action,{wordId:'simulation'});resolvePending(data,game,b,answer()<accuracy);questions++;
 }
 if(b.result==='win')finishBattle(data,game,b);return {win:b.result==='win',questions};
}
for(const node of nodes){
 const region=node.region??1,star=tiers[region-1],template=createNewGame(data,defaultPartySpecs(data));
 Object.assign(template.items,{potion:5,ether:3,revive_salts:2,antidote:2});
 for(const m of template.party){m.lv=levels[region-1];m.ap=100;
  for(const slot of ['weapon','head','body','arm']){const old=data.equipment.get(m.equip[slot].id);const def=[...data.equipment.values()].find(d=>d.star===star&&d.slot===slot&&!d.unique&&!d.recipeId&&(slot==='weapon'?d.kind===old.kind:d.armorWeight===old.armorWeight));m.equip[slot]=makeGear(template,def.id);}
  for(const s of data.skills.values())if(s.job===m.job&&!s.isFinal&&!s.effect.shield_skill){if(!learnBlock(data,m,s))learnSkill(data,m,s.id);if(!equipBlock(data,m,s))equipSkill(data,m,s.id);}
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 const floors=data.dungeonFloors.filter(x=>x.dungeonId===node.id),actor=template.party.findIndex(m=>m.job==='knight');
 for(const accuracy of [.65,.8,.95])for(const [name,type,passives,special] of variants){
  const game=structuredClone(template),m=game.party[actor];if(name==='戦士継承')m.job='warrior';
  m.equip.weapon=makeGear(game,`${type?'sword':'greatsword'}_t${star}`);m.equip.offhand=type?makeGear(game,`${type==='dual'?'sword':type}_t${star}`):null;
  m.loadout={actions:[],passives:[],ultimate:null};teach(m,'warrior_A01',Math.min(region,5));
  for(const id of passives)teach(m,id,id==='gladiator_P06'?1:Math.min(region,3));
  if(special)teach(m,special,Math.min(region,special==='warrior_A10'?5:special==='knight_A01'?1:3));
  if(m.equip.offhand&&!canEquip(data,m,'offhand',m.equip.offhand).ok)throw Error(name);
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  const seed=8177+977*Number(node.key),rng=rngFor(seed);let win=true,questions=0,fought=0;
  battleLoop:for(const row of floors)for(let n=0;n<row.battles;n++){
   if(fought)prepareNextBattle(data,game);
   const enemies=makeEncounter(data,node.id,row.floor,rng,{boss:row.lastBattleIsBoss&&n===row.battles-1,season:'spring',elites:false});
   const r=fight(game,enemies,seed+31*fought,accuracy,actor,special);questions+=r.questions;fought++;
   if(!r.win){win=false;break battleLoop;}if(row!==floors.at(-1)||n<row.battles-1)recoverAfterBattle(data,game);
  }
  rows.push({map:region,node:node.id,name,accuracy,win,questions,hp:game.party.reduce((n,m)=>n+m.hp,0)/game.party.reduce((n,m)=>n+maxHp(data,m),0)});
 }
 console.log(`MAP${region} ${node.id}: ${rows.length} expeditions`);
}
const lines=['map,build,expeditions,wins,meanQuestionsOnWin,meanHpRemainingOnWin'];
for(const map of [1,2,3,4,5,'all'])for(const [name]of variants){const all=rows.filter(r=>(map==='all'||r.map===map)&&r.name===name),wins=all.filter(r=>r.win),avg=k=>wins.length?(wins.reduce((n,r)=>n+r[k],0)/wins.length).toFixed(3):'';lines.push([map,name,all.length,wins.length,avg('questions'),avg('hp')].join(','));}
writeFileSync(new URL('paired-expeditions.csv',import.meta.url),lines.join('\n')+'\n');
writeFileSync(new URL('skill-usage.json',import.meta.url),JSON.stringify(skillCount,null,2)+'\n');
writeFileSync(new URL('expeditions.json',import.meta.url),JSON.stringify(rows)+'\n');
