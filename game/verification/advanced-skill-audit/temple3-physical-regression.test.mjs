import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAuditData } from './audit-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { makeGear,maxHp,maxMp } from '../../js/character.js';
import { equipSkill,effectiveSkill } from '../../js/growth.js';
import { actionOptions,createBattle,makeEnemy,resolvePending,setPending } from '../../js/battle.js';

const data=loadAuditData();
function fresh(job){
 const game=createNewGame(data,defaultPartySpecs(data).map((p,i)=>i? p:{...p,job}));
 const m=game.party[0];m.lv=14;
 m.equip.weapon=makeGear(game,job==='dragoon'?'spear_t3':'greatsword_t3');
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const e=makeEnemy(data,'map4_ash_drake',{lv:20});e.hp=e.maxHp=25000;
 const b=createBattle(data,game,{enemies:[e],seed:7});
 b.round=1;
 return {game,m,e,b,a:b.allies[0]};
}
function teach(c,id,l=1){
 c.m.learned.push(id);(c.m.skillLevels??={})[id]=l;equipSkill(data,c.m,id);
}
function opt(c,id){return actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id).reason;}
function act(c,id) {
 c.b.turn={side:'ally',i:0,bleedProcessed:true};
 c.b.queue=[{side:'ally',i:1}];
 setPending(c.b,{type:'skill',skillId:id,target:0},{wordId:'case'});
 return resolvePending(data,c.game,c.b,true);
}
function stays(c,id,pattern){
 const {hp,mp,ultimateGauge}=c.m;const {rng}=c.b;
 assert.match(opt(c,id),pattern);
 assert.match(act(c,id).blocked,pattern);
 assert.deepEqual([c.m.hp,c.m.mp,c.m.ultimateGauge,c.b.rng,c.b.turn?.i],[hp,mp,ultimateGauge,rng,0]);
}
test('HP不足の保留済み技能はMP・HP・手番を保持、準備で払えるなら選べる',()=>{
 const c=fresh('dark_knight');
 teach(c,'dark_knight_A09');teach(c,'dark_knight_A06');
 c.m.hp=Math.floor(maxHp(data,c.m)*.075);
 stays(c,'dark_knight_A09',/HP/);
 assert.equal(opt(c,'dark_knight_A06'),'');
 act(c,'dark_knight_A06');
 assert.equal(opt(c,'dark_knight_A09'),'');
 const hp=c.m.hp;
 act(c,'dark_knight_A09');
 assert.ok(c.m.hp>0&&c.m.hp<hp);
 assert.ok(!c.a.masterEffects.dark_knight_A06);
});
test('準備は現在のセットと武器を確認するが、恐怖の解除前でも準備を選べる',()=>{
 for(const [job,prep,follow]of [['dark_knight','dark_knight_A06','dark_knight_A09'],['dragoon','dragoon_A06','dragoon_A02']]){
  const c=fresh(job);
  teach(c,prep);
  stays(c,prep,/装備|セット|技能/);
  teach(c,follow);
  c.a.statuses.fear={turns:2};
  assert.equal(opt(c,prep),'');
  assert.match(opt(c,follow),/恐怖/);
  c.m.equip.weapon=makeGear(c.game,'bow_t1');
  assert.match(opt(c,prep),/装備|セット|技能/);
 }
});
test('竜鱗割り・踏み切りの呼吸は習得段階を保持し、旧世代の倍率とMPは違えない',()=>{
 const c=fresh('dragoon');
 for(const [id,lv,oldMp,newMp]of [['dragoon_A06',1,3,2],['dragoon_A05',3,6,6]]){
  teach(c,id,lv);
  const s=data.skills.get(id),prev=effectiveSkill(data,c.m,s,{generation:0}),live=effectiveSkill(data,c.m,s,{generation:1});
  assert.equal(prev.mp,oldMp);
  assert.equal(live.mp,newMp);
  if(id==='dragoon_A06'){assert.equal(prev.effect.rules.next_jump_damage.rate,.2);assert.equal(live.effect.rules.next_jump_damage.rate,.65);}
  else {
   assert.equal(prev.effect.rules.type_def_ignore.rate,.35);
   assert.equal(live.effect.rules.type_def_ignore.rate,.35);
   assert.ok(live.effect.rules.condition_damage.some(x=>x.types.includes('dragon')));
  }
  assert.equal(c.m.skillLevels[id],lv);
 }
});
