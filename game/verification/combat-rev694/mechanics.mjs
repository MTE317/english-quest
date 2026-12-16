import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {equippedGame} from '../../tests/combat-fixtures.js';
import {maxHp,maxMp} from '../../js/character.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,battleStats,allyStatusChance} from '../../js/battle.js';

const data=await loadLiveData();
const ally=i=>({side:'ally',i}), enemy=i=>({side:'enemy',i});
const attack={id:'test',name:'試験技',kind:'attack',basic:true,element:'blunt',magic:false,power:1,weight:10,targets:1,mp:0,cooldown:0};
function fixture(job='bard',count=4){
  const game=equippedGame(data,[job,'warrior','warrior','warrior','warrior','warrior'].map((job,i)=>({job,name:'味方'+i,icon:'x'})));
  for(const m of game.party){
    m.lv=35;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    m.loadout={actions:[],passives:[],ultimate:null};
  }
  const foe={...makeEnemy(data,'slime'),hp:999999,maxHp:999999,str:8,mag:8,spd:0.01,mp:999,maxMp:999,
    actionCount:count,skillProfile:{version:2,skills:[attack]},sureHit:true,buffs:{},debuffs:{},statuses:{},weak:[],resist:[],immune:[]};
  const b=createBattle(data,game,{enemies:[foe],seed:41});b.round=1;

  return {game,b,foe};
}
function action(f,actor,cmd,correct=true){
  f.b.turn=null;f.b.queue=[ally(actor)];f.game.party[actor].mp=maxMp(data,f.game.party[actor]);
  assert.equal(nextTurn(data,f.game,f.b)?.i,actor);
  setPending(f.b,cmd,{answerIndex:0});
  assert.equal(resolvePending(data,f.game,f.b,correct).blocked,undefined);
}
function cast(f,id,target=0,extra={}){
  const m=f.game.party[0],s=data.skills.get(id);
  if(!m.learned.includes(id))m.learned.push(id);
  if(s.isFinal){m.loadout.ultimate=id;m.ultimateGauge=100;}
  else if(!m.loadout.actions.includes(id))m.loadout.actions.push(id);
  action(f,0,{type:'skill',skillId:id,target,...extra});
}
function round(f){
  f.b.turn=null;f.b.queue=[];f.b.pending=null;
  const before=f.b.round;
  nextTurn(data,f.game,f.b);
  assert.equal(f.b.round,before+1);
}
function enemyDamage(correct,magic=false,seed=731){
  const f=fixture('warrior');
  for(const m of f.game.party.slice(1))m.hp=0;
  f.foe.skillProfile.skills=[{...attack,magic,element:magic?'fire':'blunt'}];
  if(correct!==null)action(f,0,{type:'redesignGuard'},correct);
  f.b.rng=seed;f.b.turn=null;f.b.queue=[enemy(0),enemy(0),enemy(0),enemy(0),ally(0)];
  const before=f.game.party[0].hp;
  nextTurn(data,f.game,f.b);
  return before-f.game.party[0].hp;
}

const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
for(const count of [1,2,4])for(const magic of [false,true]){
 const all=[];
 for(const decision of ['none','correct','incorrect','correct-then-incorrect']){
  const xs=[];
  for(let seed=1;seed<=32;seed++){
   const f=fixture('warrior',count);
   for(const p of f.game.party.slice(1))p.hp=0;
   f.foe.skillProfile.skills=[{...attack,magic,element:magic?'fire':'blunt'}];
   if(decision==='correct-then-incorrect')action(f,0,{type:'redesignGuard'},true);
   if(decision!=='none')action(f,0,{type:'redesignGuard'},decision==='correct');
   f.b.rng=seed;f.b.turn=null;f.b.queue=[...Array.from({length:count},()=>enemy(0)),ally(0)];
   const m=f.game.party[0],hp=m.hp; let acts=0;
   nextTurn(data,f.game,f.b,{onEnemyAction:()=>acts++});
   xs.push({loss:hp-m.hp,acts,mp:m.mp,defense:f.b.allies[0].redesignGuard});
  }
  all.push({decision,n:xs.length,hpLost:avg(xs.map(x=>x.loss)),actions:avg(xs.map(x=>x.acts)),mp:avg(xs.map(x=>x.mp)),guard:xs[0].defense});
 }
 console.log(JSON.stringify({check:'defense',magic,count,arms:all}));
}
for(const [id,,,kind,,turns] of readFileSync(new URL('../../../data/status_effects.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(','))){
 for(const count of [1,4]){
  const xs=[];
  for(let seed=1;seed<=32;seed++){
   const f=fixture('warrior',count);
   f.foe.statuses[id]={turns:+turns,n:1};
   f.b.rng=seed;
   const hp=f.foe.hp,mp=f.foe.mp;
   let actions=0;
   for(let i=0;i<count;i++){
    f.b.turn=null; f.b.queue=[enemy(0),ally(0),...Array.from({length:count-i-1},()=>enemy(0))];
    nextTurn(data,f.game,f.b,{onEnemyAction:()=>actions++});
   }
   xs.push({actions,hp:hp-f.foe.hp,mp:mp-f.foe.mp,remain:f.foe.statuses?.[id]?.turns??0});
  }
  console.log(JSON.stringify({check:'status-observed-on-enemy',id,kind,count,n:xs.length,...Object.fromEntries(Object.keys(xs[0]).map(k=>[k,avg(xs.map(x=>x[k]))]))}));
 }
}
for(const [job,id] of [['bard','V2-bard-A01'],['knight','V2-knight-A05'],['hexer','V2-hexer-A03']]){
 const f=fixture(job);
 const get=()=>f.b.allies.flatMap(a=>Object.entries(a.masterEffects??{})).concat(Object.entries(f.foe.masterDebuffs??{})).filter(([k])=>k===id||k.startsWith(id+':')).map(([,v])=>({turns:v.turns??v.remaining,through:v.roundThrough??null}));
 let castAttempts=0;
 do { cast(f,id);castAttempts++; } while(!get().length && castAttempts<10);
 const afterCast=get();
 assert.ok(afterCast.length, 'No effect observed after bounded setup attempts: '+id);
 for(let i=0;i<3;i++)action(f,job==='bard'?1:0,{type:'redesignGuard'},true);
 const afterThreeAllyActions=get();
 const remainingByRound=[];
 for(let i=0;i<6;i++){round(f);remainingByRound.push(get().length);}
 console.log(JSON.stringify({check:'duration-sample',id,castAttempts,afterCast,afterThreeAllyActions,remainingByRound}));
}

for(const id of [...readFileSync(new URL('../../../data/status_effects.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')[0]),'statdown']){
 const chances=[];
 for(const answer of [null,true,false]){
  const f=fixture('warrior');
  if(answer!==null)action(f,0,{type:'redesignGuard'},answer);
  chances.push({answer,chance:allyStatusChance(data,f.game,f.b,0,id,.6)});
 }
 console.log(JSON.stringify({check:'ally-status-engine-probability-not-observed-infliction',id,rawRate:.6,chances}));
}
