import {loadData} from '../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeGear,maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,setPending,resolvePending,nextTurn} from '../js/battle.js';
const base=loadData({worldLayout:'map5'});
export function fixture(type='shield',job='knight',lv=30) {
 const data=structuredClone(base), game=createNewGame(data,defaultPartySpecs(data));
 data.balance.battle_formulas={...data.balance.battle_formulas,ally_rand:[1,1],enemy_rand:[1,1],crit_cap:0};
 for(const m of game.party){m.lv=lv;m.hp=100000;m.mp=10000;}
 const m=game.party[0];m.job=job;m.equip.weapon=makeGear(game,'sword_t1');m.equip.offhand=type?makeGear(game,type+'_t1'):null;
 m.loadout={actions:[],passives:[],ultimate:null};m.learned=[];
 const enemy=makeEnemy(data,'goblin',{lv:lv});
 Object.assign(enemy,{hp:1e7,maxHp:1e7,str:300,mag:300,def:40,res:40,spd:0,evasion:0,statusAffinity:{},weak:[],strongWeak:[],resist:[],immune:[],skillProfile:null,tactics:null});
 const b=createBattle(data,game,{enemies:[enemy],seed:8});b.round=1;
 return {data,game,m,b,enemy,ally:b.allies[0]};
}
export function teach(c,id,level=1,actor=0) {
 const m=c.game.party[actor],s=c.data.skills.get(id);m.learned=[...new Set([...m.learned,id])];
 m.skillLevels??={};m.skillLevels[id]=level;
 if(s.isFinal)m.loadout.ultimate=id;else {const key=s.kind==='passive'?'passives':'actions';m.loadout[key]=[...new Set([...m.loadout[key],id])];}
}
export function act(c,id,target=0,actor=0,correct=true) {
 c.b.turn={side:'ally',i:actor,bleedProcessed:true};c.b.queue=[{side:'ally',i:5}];
 setPending(c.b,id?{type:'skill',skillId:id,target}:{type:'attack',target},{});
 return resolvePending(c.data,c.game,c.b,correct);
}
export function enemyActs(c,{magic=false,sweep=false,target=0,status=null, power=300}={}) {
 const e=c.enemy;Object.assign(e,{str:power,mag:power,mp:10000,magicRate:magic?1:0,boss:sweep,attackElement:magic?'fire':'slash',status,statusRate:status?1:0,sureHit:true});
 e.skillProfile={skills:[{id:'test-hit',name:'検証攻撃',kind:'attack',basic:true,magic,mp:0,power:1,weight:1,element:e.attackElement,status,statusRate:status?1:0}]};
 if(sweep)e.skillProfile=null;
 e.statuses.taunt={actor:target,turns:10};
 c.b.round=sweep?3:c.b.round;c.b.turn=null;c.b.pending=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:5}];
 const before=c.game.party.map(m=>m.hp);nextTurn(c.data,c.game,c.b);
 return before.map((hp,i)=>hp-c.game.party[i].hp);
}
export function opportunity(c,actor=0) {c.b.turn=null;c.b.pending=null;c.b.queue=[{side:'ally',i:actor},{side:'ally',i:5}];nextTurn(c.data,c.game,c.b);}
