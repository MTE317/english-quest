import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {actionOptions,nextTurn,prepareQuizAction,resolvePending,setPending} from '../../js/battle.js';
import {learnBlock,learnSkill,equipBlock,equipSkill,upgradeSkillBlock,upgradeSkill,learnedSkillLevel} from '../../js/growth.js';
import {seededRng} from '../../tests/helpers.js';
import {chooseAction} from '../../../sim/balance.mjs';

const data=await loadLiveData(), paths=process.argv.slice(2);
assert(paths.length,'supply campaign snapshots');
const skills=['V2-white_mage-P01','V2-white_mage-P05'];
const plain=g=>({items:g.items,party:g.party.map(m=>[m.job,m.lv,m.equip,m.hp,m.mp])});
const playable=[];
function replay(snapshot,variant,seed){
  const g=structuredClone(snapshot.game), b=structuredClone(snapshot.battle);
  const healer=g.party.find(m=>m.job==='white_mage');
  assert(healer,'white mage must be present');
  const before=healer.ap;
  const levels={};
  if(variant) for(const id of skills){
    const skill=data.skills.get(id);
    assert.equal(skill?.kind,'passive');
    if(!healer.learned.includes(id)){
      assert.ok(!learnBlock(data,healer,skill),'cannot learn '+id);
      learnSkill(data,healer,id);
    }
    if(!healer.loadout.passives.includes(id)){
      assert.ok(!equipBlock(data,healer,skill),'cannot equip '+id);
      equipSkill(data,healer,id);
    }
    for(let n=0;n<4&&!upgradeSkillBlock(data,healer,skill);n++) upgradeSkill(data,healer,id);
    levels[id]=learnedSkillLevel(healer,skill);
  }
  assert.deepEqual(plain(g),plain(snapshot.game));
  assert.ok(healer.ap>=0&&healer.ap<=before);
  b.rng=seed>>>0;
  const answer=seededRng(seed^0x1e64c297);
  let questions=0,effHealing=0,whiteMpSpent=0,ticks=0,blocked=0;
  const casts={};
  while(!b.result&&questions<300&&ticks++<1500){
    if(!nextTurn(data,g,b))break;
    if(!prepareQuizAction(data,g,b))continue;
    const m=g.party[b.turn.i], options=actionOptions(data,g,b,b.turn.i);
    const command=chooseAction(data,g,b,options,{supportAware:true});
    const skill=data.skills.get(command.skillId);
    const h=g.party.map(c=>c.hp), mp=m.mp;
    setPending(b,command,{wordId:'synthetic-answer'});
    const result=resolvePending(data,g,b,answer()<.8);
    questions++;
    if(result?.blocked){blocked++;continue;}
    if(m===healer&&skill){
      casts[skill.id]=(casts[skill.id]??0)+1;
      if(['heal','heal_all'].includes(skill.kind))effHealing+=g.party.reduce((v,c,i)=>v+Math.max(0,c.hp-h[i]),0);
      whiteMpSpent+=Math.max(0,mp-m.mp);
    }
  }
  const boss=b.enemies.find(e=>e.boss&&!e.bounty);
  return {result:b.result??'censored',questions,rounds:b.round,bossHp:boss?.hp,effHealing,whiteMpSpent,blocked,casts,levels,apSpent:before-healer.ap};
}
for(const path of paths){
  const input=JSON.parse(readFileSync(path,'utf8'));
  for(const [index,run] of input.results.public80.runs.entries()){
    const seed=input.seedStart+index;
    for(const snapshot of run.bossStates??[]){
      const boss=snapshot.battle.enemies.find(e=>e.boss&&!e.bounty);
      if(snapshot.site!=='map5_sector_zero'||!boss)continue;
      for(const variant of [false,true]){
        const trials=Array.from({length:16},(_,sample)=>replay(snapshot,variant,Math.imul(sample+1,0x9e3779b1)^seed));
        playable.push({seed,site:snapshot.site,floor:snapshot.floor,battleNumber:snapshot.battleNumber,boss:boss.monsterId,variant,trials});
      }
    }
  }
}
assert(playable.length>0,'no first boss reached in the captured campaigns');
console.log(JSON.stringify(playable,null,2));
