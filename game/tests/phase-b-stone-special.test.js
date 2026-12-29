import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp,canEquip} from '../js/character.js';
import {changeJob,jobSkills,learnBlock,learnSkill,equipSkill,upgradeSkill} from '../js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending,collectBattleHits,actionOptions,nextTurn,prepareQuizAction} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
function actorFixture(job,wtype,items,seed,{skill,ultimate=false}={}){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
  g.unlockedJobs=d.jobs.map(j=>j.id);
  m.equip={};m.lv=35;m.ap=100000;m.loadout={actions:[],passives:[],ultimate:[]};
  if(m.job!==job)changeJob(d,g,0,job);
  const model=d.fixedEquipmentCatalog.models.find(x=>x.category==='weapon'&&x.subtype===wtype&&x.star<=3);
  m.equip.weapon=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,model.id,0);
  assert.ok(canEquip(d,m,'weapon',m.equip.weapon).ok);
  if(ultimate){
    for(const s of jobSkills(d,job,m))if(!s.isFinal&&!learnBlock(d,m,s))learnSkill(d,m,s.id);
    const a=jobSkills(d,job,m).find(s=>!s.isFinal&&s.effect.levels.length===4);
    for(let i=0;i<4;i++)upgradeSkill(d,m,a.id);
    m.ultimateGauge=100;
  }
  if(skill){learnSkill(d,m,skill);equipSkill(d,m,skill);}
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  g.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,instances:items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:m.id,slotIndex:i}))};
  const e=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:1000000,maxHp:1000000,evasion:0,def:0,res:0,weak:[],strongWeak:[],immune:[],resist:[],statusAffinity:{poison:'◎'}});
  const b=createBattle(d,g,{enemies:[e],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  assert.equal(Boolean(b.magicStoneLoadouts),Boolean(items.length));
  b.round=1;
  return {g,b,m};
}
function open(f){
 f.b.turn=null;f.b.queue=[{side:'ally',i:0}];
 assert.deepEqual(nextTurn(d,f.g,f.b),{side:'ally',i:0});assert.ok(prepareQuizAction(d,f.g,f.b));
}
function act(f,action,correct=true){
 const {g,b}=f;
 setPending(b,action,{answerIndex:0,wordId:'phase-b-probe'});
 const hits=collectBattleHits(b,()=>assert.ok(!resolvePending(d,g,b,correct).blocked));
 assert.equal(b.magicStoneRoot,undefined);
 return hits.filter(h=>h.target.side==='enemy');
}
function jump(items,seed,ultimate=false,correct1=true,correct2=true){
 const skill=ultimate?'V2-dragoon-U01':'V2-dragoon-A02', f=actorFixture('dragoon','spear',items,seed,{skill,ultimate});
 open(f);const before=f.m.mp,prep=act(f,{type:'skill',skillId:skill,target:0},correct1);
 assert.equal(prep.length,0);const paid=f.m.mp;assert.ok(f.b.allies[0].jump);
 if(items.length)assert.equal(f.b.allies[0].jump.magicStoneRoot.originSkillId,skill);
 const saved=JSON.parse(JSON.stringify(f.b));f.b=saved;
 open(f);const landing=actionOptions(d,f.g,f.b,0).landing;
 assert.ok(landing);const hits=act(f,landing,correct2);
 assert.equal(f.m.mp,paid);
 return {damage:hits.reduce((sum,h)=>sum+h.damage,0),paid:before-paid,proc:f.b.enemies[0].statuses.poison,procCount:f.b.enemies[0].statusHits.poison??0,ex:f.m.ultimateGauge};
}
test('jump resolves stones only on saved landing, not paid twice, no proc with wrong answer or ultimate',()=>{
 const kit=['gem_reach_proc_poison_low','gem_all_atk_weapon_skill_low'];
 let landed=0;
 for(let seed=1;seed<=20;seed++){
   const base=jump([],seed),magic=jump(kit,seed);
   assert.equal(magic.paid,base.paid);
   assert.ok(magic.damage>base.damage);
   if(magic.proc)landed++;
   assert.ok(magic.procCount<=1);
   assert.equal(jump(kit,seed,false,true,false).proc,undefined);
   assert.equal(jump(kit,seed,false,false,true).proc,undefined);
   const u=jump(kit,seed,true);
   assert.equal(u.ex,0);assert.equal(u.proc,undefined);assert.equal(u.paid,0);
 }assert.ok(landed>0);
});
