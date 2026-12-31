// Synthetic conditions for on-hit/evasion/gear-dependent passives which
// cannot be reliably observed in ordinary zero-evasion baseline fixtures.
// The actual public battle resolver and learned/equipped skills are used.
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../difficulty-design/live-data.mjs';
import { supplyJobMaterials } from '../job-material-fixture.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { canEquip, maxHp, maxMp } from '../../js/character.js';
import { makeFixedEquipmentGear } from '../../js/fixed-equipment.js';
import { changeJob, learnAndEquipSkill, skillMaxLevel, upgradeSkill, upgradeSkillBlock, learnedSkillLevel } from '../../js/growth.js';
import { createBattle, makeEnemy, nextTurn, prepareQuizAction, setPending, resolvePending, battleStats } from '../../js/battle.js';

const d = await loadPublicGameData();
const specs = [
  {id:'V2-assassin-P04', weapon:'dagger', mode:'bleed'},
  {id:'V2-hunter-P06', weapon:'bow', mode:'hit'},
  {id:'V2-thief-P08', weapon:'dagger', mode:'cover', shield:'small_shield'},
  {id:'V2-ninja-P06', weapon:'dagger', mode:'evade'},
  {id:'V2-spellblade-P07', weapon:'dagger', mode:'mixed'},
];
function fixture(spec, lv){
  const skill=d.skills.get(spec.id),g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
  g.unlockedJobs.push(skill.job);
  for(const k of Object.keys(m.equip))m.equip[k]=null;
  supplyJobMaterials(d,g,0,skill.job);
  changeJob(d,g,0,skill.job);
  assert.equal(m.job,skill.job);
  m.lv=35;m.ap=100000;
  for(const k of Object.keys(m.equip))m.equip[k]=null;
  const model=d.fixedEquipmentCatalog.atStar(3).find(x=>x.category==='weapon'&&x.subtype===spec.weapon&&(spec.shield?x.fixed.hands===1:true));
  assert.ok(model);
  const w=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,model.id,0);
  assert(canEquip(d,m,'weapon',w).ok);
  m.equip.weapon=w;
  if(spec.shield){
    const def=d.fixedEquipmentCatalog.atStar(3).find(x=>x.category==='shield'&&x.subtype===spec.shield);
    const shield=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,def.id,0);
    assert(canEquip(d,m,'offhand',shield).ok);
    m.equip.offhand=shield;
  }
  learnAndEquipSkill(d,m,spec.id);
  assert(m.loadout.passives.includes(spec.id));
  while(learnedSkillLevel(m,skill)<lv){assert(!upgradeSkillBlock(d,m,skill));upgradeSkill(d,m,spec.id);}
  assert.equal(learnedSkillLevel(m,skill),lv);
  if(spec.active){learnAndEquipSkill(d,m,spec.active);assert(m.loadout.actions.includes(spec.active));}
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  return g;
}
function execute(template,spec,seed,passive){
  const g=structuredClone(template),m=g.party[0];
  if(!passive)m.loadout.passives=m.loadout.passives.filter(id=>id!==spec.id);
  const e=Object.assign(makeEnemy(d,'goblin'),{hp:100000,maxHp:100000,res:0,def:0,evasion:spec.mode==='hit'?.45:0,
    weak:[],strongWeak:[],resist:[],immune:[],statusAffinity:{},skillProfile:undefined,tactics:undefined,sureHit:spec.mode==='cover',
    attackElement:'slash',str:120,mag:120,magicRate:0});
  for(let i=1;i<g.party.length;i++)g.party[i].hp=0;
  const b=createBattle(d,g,{enemies:[e],seed});
  b.round=1;
  const enemy=b.enemies[0],a=b.allies[0];
  if(spec.mode==='bleed')enemy.statuses.bleed={turns:3,n:1,potency:1,actor:2};
  if(spec.mode==='evade')a.buffs.eva=[.5,3];
  const stat=battleStats(d,g,b,0),before=m.hp;
  b.queue=['cover','evade'].includes(spec.mode)?[{side:'enemy',i:0},{side:'ally',i:0}]:[{side:'ally',i:0}];
  const turn=nextTurn(d,g,b);
  if(!['cover','evade'].includes(spec.mode)){
    assert.equal(turn.i,0);assert(prepareQuizAction(d,g,b));
    setPending(b,spec.active?{type:'skill',skillId:spec.active,target:0,targets:[0]}:{type:'attack',target:0},{wordId:'night-probe'});
    assert(!resolvePending(d,g,b,true).blocked);
  }
  return {damage:100000-enemy.hp,hpLost:before-m.hp,evasion:stat.evasion,log:b.log.slice(-5)};
}
for(const spec of specs)for(const lv of new Set([1,skillMaxLevel(d.skills.get(spec.id))])){
  try{
    const template=fixture(spec,lv),rows=[];
    for(let n=0;n<32;n++){
      const seed=71031+n*719;
      const wit=execute(template,spec,seed,true),without=execute(template,spec,seed,false);
      rows.push({seed,with:wit,without});
    }
    const different=rows.filter(r=>['damage','hpLost','evasion'].some(k=>r.with[k]!==r.without[k]));
    console.log(JSON.stringify({id:spec.id,lv,seeds:rows.length,observed:different.length>0,differences:different.length,example:different[0],rows}));
  }catch(error){console.log(JSON.stringify({id:spec.id,lv,error:String(error.stack)}));}
}
