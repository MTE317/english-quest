import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBattle,makeEnemy,skillMp } from '../js/battle.js';
import { maxHp,maxMp } from '../js/character.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { changeJob,equipSkill,learnSkill } from '../js/growth.js';
import { masterDamageBonus } from '../js/job-combat.js';
import { describeSkillForUI } from '../js/skill-effects.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
const d=await loadLiveData();

function fixture(id){
 const s=d.skills.get(id),g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
 g.unlockedJobs.push(s.job);g.gold=30000;m.equip={};
 supplyJobMaterials(d,g,0,s.job);
 changeJob(d,g,0,s.job);m.lv=35;m.ap=500;
 m.loadout={actions:[],passives:[],ultimate:null};
 learnSkill(d,m,id);equipSkill(d,m,id);
 const e=makeEnemy(d,'slime'),b=createBattle(d,g,{enemies:[e],seed:2027});
 return {g,m,b,e,description:describeSkillForUI(d,s)};
}
test('暗黒騎士の被HPと敵状態のダメージ補正を発動条件どおり説明する',()=>{
 const brink=fixture('V2-dark_knight-P04'), max=maxHp(d,brink.m);
 brink.m.hp=Math.floor(max*.3)+1;
 assert.equal(masterDamageBonus(d,brink.g,brink.b,0,0,null),0);
 brink.m.hp--;
 assert.equal(masterDamageBonus(d,brink.g,brink.b,0,0,null),.35);
 assert.match(brink.description,/HPが最大値の30%以下/);
 const fear=fixture('V2-dark_knight-P08');
 assert.equal(masterDamageBonus(d,fear.g,fear.b,0,0,null),0);
 fear.e.statuses.fear={turns:3,n:1};
 assert.equal(masterDamageBonus(d,fear.g,fear.b,0,0,null),.3);
 assert.match(fear.description,/恐怖状態の敵/);
});
test('商人の節約上手は低MPの非奥義だけに適用される',()=>{
 const f=fixture('V2-merchant-P04'), max=maxMp(d,f.m),s=d.skills.get('V2-merchant-A01');
 f.m.mp=Math.floor(max*.3)+1;
 const above=skillMp(d,f.m,s,{battle:f.b,actor:0});
 f.m.mp--;
 assert(skillMp(d,f.m,s,{battle:f.b,actor:0})<above);
 assert.match(f.description,/MPが最大値の30%以下/);
});
