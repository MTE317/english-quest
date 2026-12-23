import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionOptions,collectBattleHits,createBattle,makeEnemy,nextTurn,resolvePending,setPending } from '../js/battle.js';
import { maxHp,maxMp } from '../js/character.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { changeJob,equipSkill,learnSkill,learnedSkillLevel,skillMaxLevel,upgradeSkill } from '../js/growth.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const d=await loadLiveData();
function fixture(job,passive,seed=41,maximum=false){
 const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
 g.unlockedJobs.push(job);g.gold=30000;m.equip={};
 supplyJobMaterials(d,g,0,job);
 changeJob(d,g,0,job);m.lv=35;m.ap=3000;
 m.loadout={actions:[],passives:[],ultimate:null};
 for(const a of g.party){a.hp=maxHp(d,a);a.mp=maxMp(d,a);}
 const equip=(suffix)=>{
  const id='V2-'+job+'-'+suffix;
  learnSkill(d,m,id);equipSkill(d,m,id);return id;
 };
 if(passive){
  const id=equip(passive),skill=d.skills.get(id),level=maximum?skillMaxLevel(skill):1;
  for(let n=1;n<level;n++)upgradeSkill(d,m,id);
  assert.equal(learnedSkillLevel(m,skill),level);
 }
 const e={...makeEnemy(d,'slime'),hp:9000,maxHp:9000,str:110,mag:110,magicRate:0,skillProfile:undefined,
   tactics:undefined,attackElement:'blunt',weak:['light'],resist:[],strongWeak:[],immune:[],evasion:0};
 const b=createBattle(d,g,{enemies:[e],seed});
 b.round=1;
 const use=(suffix,target=0)=>{
  const id=equip(suffix);
  b.turn=null;b.queue=[{side:'ally',i:0}];
  assert.deepEqual(nextTurn(d,g,b),{side:'ally',i:0});
  assert.equal(actionOptions(d,g,b,0).skills.find(x=>x.skill.id===id).reason,'');
  setPending(b,{type:'skill',skillId:id,target},{answerIndex:0});
  assert.equal(resolvePending(d,g,b,true).blocked,undefined);
 };
 const incoming=target=>{
  e.statuses.taunt={actor:target,turns:1,n:1};
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const hp=g.party[target].hp;
  nextTurn(d,g,b);
  return hp-g.party[target].hp;
 };
 return {g,m,e,b,use,incoming};
}
test('人形物理軽減と瀕死救護を、実際に敵からの単体攻撃を受けて比較する',()=>{
 const damage=(passive,guard,maximum)=>{
  const f=fixture('puppeteer',passive,41,maximum);
  f.use('A01');
  if(guard)f.use('A04',1);
  const ally=f.g.party[1];
  ally.hp=Math.floor(maxHp(d,ally)*.29);
  const before=f.b.allies[0].puppet.hp;
  const allyDamage=f.incoming(1);
  return {unit:before-(f.b.allies[0].puppet?.hp??0),allyDamage};
 };
 const guarded=damage(null,true), cut=damage('P03',true);
 assert(guarded.unit>0 && cut.unit<guarded.unit);
 assert(damage('P03',true,true).unit<cut.unit);
 const bare=damage(null,false),rescue=damage('P06',false);
 assert(bare.allyDamage>0&&rescue.allyDamage<bare.allyDamage&&rescue.unit>0);
});
test('設置後の巡開始に機工士の機械追撃パッシブが実ダメージを増やす',()=>{
 const volley=(passive,maximum)=>{
  const f=fixture('machinist',passive,41,maximum);
  f.use('A01');
  f.b.turn=null;f.b.queue=[];
  const hits=collectBattleHits(f.b,()=>nextTurn(d,f.g,f.b));
  return hits.filter(x=>x.source?.side==='ally'&&x.target.side==='enemy').reduce((n,x)=>n+x.damage,0);
 };
 const without=volley(null),withPassive=volley('P04');
 assert(without>0&&withPassive>without);
 assert(volley('P04',true)>withPassive);
});
test('考古学者の弱点強化と被害軽減は、実際に鑑定した敵に対して発動する',()=>{
 const outgoing=(passive,scan,maximum)=>{
  const f=fixture('archaeologist',passive,41,maximum);
  if(scan)f.use('A01'); else {
    // Replay the attack with the same seed; scan does not deal damage.
    f.b.actionClock++;
  }
  f.b.rng=2027;
  f.use('A03');
  return 9000-f.e.hp;
 };
 const damage=outgoing(null,true);
 assert(damage>0);
 assert(outgoing('P03',true)>damage);
 assert(outgoing('P03',true,true)>outgoing('P03',true));
 assert.equal(outgoing('P03',false),outgoing(null,false));
 const incoming=(passive,scan,maximum)=>{
  const f=fixture('archaeologist',passive,41,maximum);
  if(scan)f.use('A01');
  f.b.rng=2027;
  return f.incoming(0);
 };
 const hit=incoming(null,true);
 assert(hit>0);
 assert(incoming('P04',true)<hit);
 assert(incoming('P04',true,true)<incoming('P04',true));
 assert.equal(incoming('P04',false),incoming(null,false));
});
