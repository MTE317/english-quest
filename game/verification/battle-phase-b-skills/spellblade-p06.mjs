import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp} from '../../js/character.js';
import {changeJob,learnSkill,equipSkill,upgradeSkill} from '../../js/growth.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,setPending,resolvePending,collectBattleHits} from '../../js/battle.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
const weapons=d.fixedEquipmentCatalog.models.filter(x=>x.category==='weapon');
const elemental=weapons.filter(x=>x.fixed.native_element.split('|').some(el=>['fire','ice','thunder'].includes(el)));
assert.equal(elemental.length,0);
const p='V2-spellblade-P06';
function run(withP,seed,skill='V2-spellblade-A09',grade=1){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];g.unlockedJobs=d.jobs.map(x=>x.id);m.equip={};m.loadout={actions:[],passives:[],ultimate:[]};m.ap=100000;m.lv=35;
 if(skill.startsWith('V2-warrior-'))learnSkill(d,m,skill);
 changeJob(d,g,0,'spellblade');
 if(!m.learned.includes(skill))learnSkill(d,m,skill);
 equipSkill(d,m,skill);
 if(withP){learnSkill(d,m,p);for(let i=1;i<grade;i++)upgradeSkill(d,m,p);equipSkill(d,m,p);}
 m.equip.weapon=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,'weapon_sword_1h_s3',0);
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 const b=createBattle(d,g,{enemies:[{...makeEnemy(d,'goblin',{lv:1}),hp:1e7,maxHp:1e7,evasion:0,weak:[],resist:[],immune:[],strongWeak:[]}],seed});
 b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};setPending(b,{type:'skill',skillId:skill,target:0},{answerIndex:0});
 return collectBattleHits(b,()=>assert.ok(!resolvePending(d,g,b,true).blocked)).filter(h=>h.target.side==='enemy').reduce((n,h)=>n+h.damage,0);
}
for(const skill of ['V2-spellblade-A09','V2-warrior-A01']){
 const sum=(withP,lv)=>Array.from({length:12},(_,i)=>run(withP,100+i*12317,skill,lv)).reduce((a,b)=>a+b,0);
 console.log(JSON.stringify({weaponModels:weapons.length,elemental:elemental.length,skill,seeds:12,base:sum(false,1),lv1:sum(true,1),lv5:sum(true,5)}));
}
