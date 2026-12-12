import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readJson,seededRng} from '../../tests/helpers.js';
import {installIntroEquipmentTrial} from '../../js/intro-equipment-trial.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending} from '../../js/battle.js';
import {equipFromStorage,canEquip,maxHp,maxMp,weaponPower,spellPower} from '../../js/character.js';
import {chooseAction} from '../../../sim/balance.mjs';
const [a,b,seedCount]=process.argv.slice(2);
const parse=path=>JSON.parse(readFileSync(path,'utf8')).results.public80.runs[0].equipmentAudit.entryFights;
const current=parse(a),preview=parse(b);
assert.equal(current.length,preview.length);
const assertKey=x=>JSON.stringify(x);
const key=x=>assertKey([x.site,x.floor,x.foes,x.game.party.map(m=>[m.job,m.lv]),x.game.party.map(m=>m.persist??[])]);
let pairs=current.map((x,i)=>[x,preview[i]]).filter(([x,y])=>key(x)===key(y)&&y.asked>x.asked);
const sameSkills=([x,y])=>assertKey(x.game.party.map(m=>[m.learned,m.skillLevels??{},m.loadout]))===assertKey(y.game.party.map(m=>[m.learned,m.skillLevels??{},m.loadout]));
pairs=pairs.sort((a,b)=>(b[1].asked-b[0].asked)-(a[1].asked-a[0].asked));
console.error(JSON.stringify(pairs.map(([x,y])=>[x.ordinal,x.site,x.floor,x.asked,y.asked,sameSkills([x,y]),x.foes])));
const data=await loadLiveData();
const enabled=name=>({...readJson(name),enabled:true});
installIntroEquipmentTrial(data,enabled('intro_equipment_trial.json'),[2,3,4,5,6,7].map(i=>enabled('star'+i+'_equipment_trial.json')),enabled('cloak_accessory_equipment_trial.json'));
const avg=a=>+(a.reduce((n,x)=>n+x,0)/a.length).toFixed(2);
function setup(control,trial,entry,seed,manualGun=false){
 const game=structuredClone(entry.game);
 for(let i=0;i<game.party.length;i++){
  const m=game.party[i];
  m.hp=Math.min(control.game.party[i].hp,trial.game.party[i].hp,maxHp(data,m));
  m.mp=Math.min(control.game.party[i].mp,trial.game.party[i].mp,maxMp(data,m));
 }
 if(manualGun){
  const m=game.party[3], gun=game.storage.gear.find(x=>x.uid===23&&x.id==='dr1_aim_gun');
  assert(gun,'the matched refresh case must own the earned gun already');
  assert(canEquip(data,m,'weapon',gun).ok,'one legal weapon swap only');
  equipFromStorage(data,game,m,'weapon',gun.uid);
 }
 const ids=Object.keys(game.items);
 for(const id of ids)game.items[id]=Math.min(control.game.items[id]??0,trial.game.items[id]??0);
 const config=control.battle;
 const battle=createBattle(data,game,{enemies:structuredClone(config.enemies),seed,firstBattle:config.firstBattle,canFlee:config.canFlee,
   healingRulesGeneration:config.healingRulesGeneration,onHitStackingGeneration:config.onHitStackingGeneration,horizonMpBudget:config.horizonMpBudget??null});
 return {game,battle};
}
function battleReplay(c,t,e,seed,manualGun=false){
 const {game,battle:b}=setup(c,t,e,seed,manualGun), rng=seededRng(seed^0x31a981c2);
 let q=0, ticks=0, netMp=0; const kinds={}, attackSkills={};
 while(!b.result&&ticks++<1000){
  if(!nextTurn(data,game,b))break;
  if(!prepareQuizAction(data,game,b))continue;
  const i=b.turn.i,m=game.party[i],before=m.mp;
  const action=chooseAction(data,game,b,actionOptions(data,game,b,i));
  const kind=action.skillId?data.skills.get(action.skillId)?.kind:action.type;
  kinds[kind]=(kinds[kind]??0)+1;
  if(kind==='attack'&&action.skillId)attackSkills[action.skillId]=(attackSkills[action.skillId]??0)+1;
  setPending(b,action,{wordId:'fixture'});
  resolvePending(data,game,b,rng()<.8);
  netMp+=before-m.mp;q++;
 }
 return {q,netMp,result:b.result,kinds,attackSkills};
}
function force(c,t,e,seed,i,shared){
 const {game,battle:b}=setup(c,t,e,seed);
 const target=b.enemies.reduce((j,x,k,all)=>all[j].hp>=x.hp?j:k,0);
 const m=game.party[i];
 if(m.hp<=0)return null;
 b.round=1;b.turn={side:'ally',i,bleedProcessed:true};
 const action=shared?{type:'skill',skillId:shared,target}:{type:'attack',target};
 if(shared&&!actionOptions(data,game,b,i).skills.some(x=>x.skill.id===shared&&!x.reason))return null;
 const before=b.enemies.reduce((n,x)=>n+x.hp,0),mp=m.mp;
 setPending(b,action,{wordId:'fixture'});resolvePending(data,game,b,true);
 return {damage:before-b.enemies.reduce((n,x)=>n+x.hp,0),mp:mp-m.mp};
}
const scores=[];
for(const [x,y] of pairs.slice(0,2)){
 const seeds=Array.from({length:Number(seedCount??12)},(_,i)=>(x.battle.rng^Math.imul(i+1,7654321))>>>0);
 const rows=[x,y].map(e=>seeds.map(seed=>battleReplay(x,y,e,seed)));
 const manualRows=seeds.map(seed=>battleReplay(x,y,y,seed,true));
 const bh=[x,y,y].map((e,i)=>{
  const {game,battle:b}=setup(x,y,e,seeds[0],i===2);
  const m=game.party[3];b.round=1;b.turn={side:'ally',i:3,bleedProcessed:true};
  return {weapon:m.equip.weapon.id,uid:m.equip.weapon.uid,enh:m.equip.weapon.enh,startingHp:m.hp,startingMp:m.mp,
   legal:actionOptions(data,game,b,3).skills.map(x=>[x.skill.id,x.reason??null])};
 });
 const combine=arr=>arr.reduce((m,r)=>{for(const [k,n] of Object.entries(r))m[k]=(m[k]??0)+n;return m},{});
 const forced=[];
 for(const i of [0,5]){
  const attack=(m)=>m.loadout.actions.find(id=>data.skills.get(id)?.kind==='attack');
  const shared=attack(x.game.party[i])===attack(y.game.party[i])?attack(x.game.party[i]):null;
  const pairRows=([x,y]).map(e=>({
    job:e.game.party[i].job,weapon:e.game.party[i].equip.weapon?.id,power:weaponPower(data,e.game.party[i],e.game.party[i].equip.weapon),spell:spellPower(data,e.game.party[i]),
    attempts:[null,shared].filter((s,k)=>k===0||s).map(id=>{
     const results=seeds.map(seed=>force(x,y,e,seed,i,id)).filter(Boolean);
     return {skill:id,count:results.length,dmg:results.length?avg(results.map(r=>r.damage)):null,mp:results.length?avg(results.map(r=>r.mp)):null};
    })
  }));
  forced.push({actor:i,shared,paired:pairRows});
 }
 scores.push({ordinal:x.ordinal,site:x.site,floor:x.floor,foes:x.foes,sameLearnedAndLoadouts:sameSkills([x,y]),orig:[x.asked,y.asked],
  alignment:x.game.party.map((m,i)=>[Math.min(m.hp,y.game.party[i].hp),Math.min(m.mp,y.game.party[i].mp)]),
  bh,sameEntry:[...rows,manualRows].map(rs=>({wins:rs.filter(r=>r.result==='win').length,total:rs.length,questions:avg(rs.map(r=>r.q)),netMp:avg(rs.map(r=>r.netMp)),actions:combine(rs.map(r=>r.kinds)),attackSkills:combine(rs.map(r=>r.attackSkills))})),forced});
}
console.log(JSON.stringify(scores,null,2));
