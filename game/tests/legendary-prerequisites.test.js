import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { changeJob, effectiveSkill, equipSkill, learnBlock, learnSkill, jobSkills, ultimateSkills, upgradeSkill } from '../js/growth.js';
import { legendarySpecs } from '../../scripts/legendary-jobs-01-03-plans.mjs';
import { finalLegendarySpecs } from '../../scripts/legendary-jobs-04-06-plans.mjs';

const data=realGameData();
const specs=[...legendarySpecs,...finalLegendarySpecs];
function unlockedMember(id) {
  const g=createNewGame(data,defaultPartySpecs(data));
  assert.throws(()=>changeJob(data,g,0,id),/選べない/);
  g.unlockedJobs=[id];
  changeJob(data,g,0,id);
  g.party[0].ap=9999;
  return g;
}

test('伝説6職の技能前提が同職の完全IDと指定レベルを保持し、全段階で設計と一致する', () => {
  let edges=0;
  for(const j of specs)for(const source of j.skills){
    const s=data.skills.get(source.id);
    assert.ok(s);
    assert.deepEqual(s.effect.prerequisites,source.prerequisites,s.id);
    for(const req of s.effect.prerequisites){
      assert.equal(typeof req.id,'string',s.id);
      assert.ok(req.id.startsWith(j.id+'_'));
      assert.ok(data.skills.has(req.id),s.id);
      assert.ok(Number.isInteger(req.level)&&req.level>=1,s.id);
      edges++;
    }
    for(let level=2;level<=source.maxLevel;level++){
      const member={learned:[s.id],skillLevels:{[s.id]:level}};
      assert.deepEqual(effectiveSkill(data,member,s).effect.prerequisites,source.prerequisites,s.id);
    }
  }
  assert.equal(edges,77);
});

test('習得操作で伝説6職の全技能へ到達し、同職10種類を覚えてから奥義装着と保存再開ができる',()=>{
  for(const j of specs){
    const g=unlockedMember(j.id),m=g.party[0], all=jobSkills(data,j.id), fin=all.find(s=>s.isFinal);
    assert.match(learnBlock(data,m,fin),/0\/10/);
    const visited=new Set();
    function teach(s){
      if(visited.has(s.id))return;
      for(const req of s.effect.prerequisites??[]){
        const parent=data.skills.get(req.id);
        teach(parent);
        let level=m.skillLevels?.[parent.id]??1;
        while(level<req.level){upgradeSkill(data,m,parent.id);level++;}
      }
      const before=m.ap;
      assert.equal(learnBlock(data,m,s),'',s.id);
      learnSkill(data,m,s.id);
      assert.equal(before-m.ap,s.apToLearn,s.id);
      visited.add(s.id);
    }
    for(const s of all.filter(s=>!s.isFinal))teach(s);
    teach(fin);equipSkill(data,m,fin.id);
    const save=normalizeGame(data,structuredClone(g)).party[0];
    assert.equal(ultimateSkills(data,save)[0].id,fin.id);
    assert.deepEqual(new Set(save.learned),new Set(all.map(s=>s.id)));
  }
});

test('剣聖の三昧の太刀、賢者の高位複合術で前提Lv2を省略せず判定する',()=>{
  for(const [job,id,parent] of [
    ['sword_saint','sword_saint_A09','sword_saint_A07'],
    ['sage','sage_A09','sage_A04'],
  ]){
    const m=unlockedMember(job).party[0],s=data.skills.get(id), previous=data.skills.get(parent);
    const path=new Set();
    function teach(s){
      if(path.has(s.id))return;
      for(const p of s.effect.prerequisites??[]){
        teach(data.skills.get(p.id));
        for(let lv=m.skillLevels?.[p.id]??1;lv<p.level;lv++)upgradeSkill(data,m,p.id);
      }
      learnSkill(data,m,s.id);path.add(s.id);
    }
    for(const p of s.effect.prerequisites)teach(data.skills.get(p.id));
    assert.match(learnBlock(data,m,s),new RegExp(previous.name+'」Lv2'));
    upgradeSkill(data,m,previous.id);
    assert.equal(learnBlock(data,m,s),'',id);
  }
});
