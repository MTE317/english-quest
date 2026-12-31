// Controlled status/accuracy boundary fixtures. Compare same seed +/- one
// learned passive using real public battle resolution. This is not a frequency
// estimate of encounters or proof of every possible compound effect.
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {supplyJobMaterials} from '../job-material-fixture.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,canEquip} from '../../js/character.js';
import {changeJob,learnAndEquipSkill,upgradeSkill,learnedSkillLevel,skillMaxLevel,upgradeSkillBlock} from '../../js/growth.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
const d=await loadPublicGameData(),id=(job,key)=>'V2-'+job+'-'+key;
const cases=[
 {job:'alchemist',weapon:'tome',p:'P05',a:'A05',status:'petrify',affinity:'△'},
 {job:'assassin',weapon:'dagger',p:'P05',a:'A04',status:'bleed'},
 {job:'beastmaster',weapon:'whip',p:'P05',prep:'A01',a:'A03',status:'fear'},
 {job:'bounty_hunter',weapon:'gun',p:'P01',prep:'A01',hit:true},
 {job:'dancer',weapon:'fan',p:'P04',a:'A03',status:'charm',affinity:'△'},
 {job:'gunner',weapon:'gun',p:'P07',status:'paralysis'},
 {job:'hexer',weapon:'tome',p:'P05',incoming:'curse'},
 {job:'jester',weapon:'fan',p:'P04',prep:'A01',a:'A09',status:'taunt',affinity:'△'},
 {job:'paladin',weapon:'sword',p:'P03',incoming:'fear'},
 {job:'witch',weapon:'scythe',p:'P06',a:'A06',status:'toxic',affinity:'△'}
];
function template(c,lv){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 g.unlockedJobs.push(c.job);m.lv=35;m.ap=100000;supplyJobMaterials(d,g,0,c.job);
 if(m.job!==c.job)changeJob(d,g,0,c.job);
 assert.equal(m.job,c.job);
 for(const k of Object.keys(m.equip))m.equip[k]=null;
 const model=d.fixedEquipmentCatalog.atStar(3).find(x=>x.category==='weapon'&&x.subtype===c.weapon);
 const w=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,model.id,0);assert(canEquip(d,m,'weapon',w).ok);m.equip.weapon=w;
 const p=id(c.job,c.p);
 for(const key of [p,c.prep&&id(c.job,c.prep),c.a&&id(c.job,c.a)].filter(Boolean)){
    learnAndEquipSkill(d,m,key);assert([...m.loadout.actions,...m.loadout.passives].includes(key),key);
 }
 while(learnedSkillLevel(m,d.skills.get(p))<lv){assert(!upgradeSkillBlock(d,m,d.skills.get(p)));upgradeSkill(d,m,p);}
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 return g;
}
function go(c,t,seed,on){
 const g=structuredClone(t),m=g.party[0];if(!on)m.loadout.passives=[];
 const e=Object.assign(makeEnemy(d,'goblin'),{hp:100000,maxHp:100000,def:0,res:0,evasion:c.hit?.45:0,
   weak:[],strongWeak:[],resist:[],immune:[],statusAffinity:{[c.status??'poison']:c.affinity??'〇'},
   boss:false,tactics:undefined,skillProfile:undefined,sureHit:!!c.incoming,magicRate:0,str:100,mag:100});
 if(c.incoming)e.skillProfile={version:2,skills:[{id:'audit',name:'試験状態異常',kind:'attack',basic:true,element:'blunt',magic:false,type:'physical',power:.1,targets:1,mp:0,cooldown:0,weight:100,ailments:[{id:c.incoming,rate:.65}]}]};
 const b=createBattle(d,g,{seed,enemies:[e]});b.round=1;
 const cast=(a,target)=>{
   b.turn=null;b.pending=null;b.queue=[{side:'ally',i:0}];assert.equal(nextTurn(d,g,b).i,0);assert(prepareQuizAction(d,g,b));
   setPending(b,a?{type:'skill',skillId:id(c.job,a),target}:{type:'attack',target},{wordId:'night-status'});
   const res=resolvePending(d,g,b,true);assert(!res.blocked,res.blocked);
 };
 if(c.incoming){
   b.enemies[0].statuses.taunt={actor:0,turns:3};b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
   nextTurn(d,g,b);return !b.allies[0].statuses[c.incoming];
 }
 if(c.prep)cast(c.prep,c.prep==='A01'&&c.job==='bounty_hunter'?0:0);
 cast(c.a,0);
 return c.hit?b.enemies[0].hp<100000:Boolean(b.enemies[0].statuses[c.status]);
}
for(const c of cases){
 const p=id(c.job,c.p);
 for(const lv of new Set([1,skillMaxLevel(d.skills.get(p))])){
  try{
   const t=template(c,lv),rows=[];
   for(let i=0;i<64;i++){
    const seed=3011+i*99173;
    rows.push({seed,with:go(c,t,seed,true),without:go(c,t,seed,false)});
   }
   const plus=rows.filter(r=>r.with&&!r.without),minus=rows.filter(r=>!r.with&&r.without);
   console.log(JSON.stringify({id:p,lv,n:rows.length,observed:plus.length>0&&minus.length===0,with:rows.filter(r=>r.with).length,
      without:rows.filter(r=>r.without).length,plus:plus.length,minus:minus.length,example:plus[0],rows}));
  }catch(error){console.log(JSON.stringify({id:p,lv,error:String(error.stack)}));}
 }
}
