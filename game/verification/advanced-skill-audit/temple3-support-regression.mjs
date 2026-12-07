import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../../sim/balance.mjs';
import { actionOptions, createBattle, makeEnemy, resolvePending, setPending } from '../../js/battle.js';
import { maxHp, maxMp } from '../../js/character.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill } from '../../js/growth.js';

const data=loadData({worldLayout:'map5'});
function fixture(id,{legacy=false,passives=[]}={}){
 const specs=defaultPartySpecs(data);specs[0].job='apothecary';
 const game=createNewGame(data,specs),m=game.party[0];
 m.combatRulesGeneration=legacy?0:1;
 for(const p of game.party){p.lv=25;p.hp=maxHp(data,p);p.mp=maxMp(data,p);}
 for(const [skill,lv] of [[id,1],...passives]){
   m.learned.push(skill);(m.skillLevels??={})[skill]=lv;equipSkill(data,m,skill);
 }
 game.items.potion=2;
 const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:25})],seed:7});
 b.combatRulesGeneration=legacy?0:1;b.round=1;
 const a=b.allies[0];a.trioInitialized=true;a.medicine=3;
 const opt=()=>actionOptions(data,game,b,0).skills.find(x=>x.skill.id===id);
 const use=(target,extra={})=>{
   b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[{side:'ally',i:1}];
   setPending(b,{type:'skill',skillId:id,target,...extra},{wordId:'probe'});
   return resolvePending(data,game,b,true);
 };
 return {game,m,b,a,opt,use};
}
test('現行は効果なしの6処方で手番・MP・薬効・薬品を失わない。旧世代は旧挙動',()=>{
 for(const suffix of ['A01','A02','A03','A06','A08','A09']){
  const c=fixture('apothecary_'+suffix),mp=c.m.mp;
  assert.match(c.opt().reason,/味方がいない/);
  assert.ok(c.use(1,{itemId:'potion'}).blocked);
  assert.equal(c.m.mp,mp);
  assert.equal(c.b.turn.i,0);
  assert.equal(c.m.ultimateGauge,0);
  assert.equal(c.a.medicine,3);
  assert.equal(c.game.items.potion,2);
 }
 const c=fixture('apothecary_A06',{legacy:true});
 assert.equal(c.opt().reason,'');
 c.use(1,{itemId:'potion'});assert.equal(c.game.items.potion,1);
});
test('治療処方はHP欠損だけでも、治療できる状態異常だけでも合法',()=>{
 for(const [suffix,status] of [['A02','poison'],['A03','blind'],['A09','poison']]){
  const c=fixture('apothecary_'+suffix);
  c.game.party[1].hp=1;c.b.allies[1].statuses.curse={turns:3};
  c.b.allies[2].statuses[status]={turns:3};
  c.game.party[3].hp=1;
  assert.ok(c.opt().allyTargetReasons[1]);
  assert.equal(c.opt().allyTargetReasons[2],'');
  assert.equal(c.opt().allyTargetReasons[3],'');
  assert.equal(c.use(2).blocked,undefined);
  assert.equal(c.b.allies[2].statuses[status],undefined);
 }
 const c=fixture('apothecary_A06'),mp=c.m.mp;
 c.game.party[1].hp=1;c.use(1,{itemId:'potion'});
 assert.equal(c.game.items.potion,1);
 assert.equal(c.game.party[1].hp-1,188);
 assert.equal(mp-c.m.mp,2);
});
test('応急判断は基本直接処方、先回りは自分の有効な予防塗布だけに効く',()=>{
 const hc=({passives=[],effect,source=0,remaining=2,legacy=false}={})=>{
  const c=fixture('apothecary_A01',{legacy,passives:passives.map(id=>[id,3])});
  c.game.party[1].hp=1;
  if(effect)c.b.allies[1].masterEffects[effect]={source,remaining,statusResist:{statuses:['poison'],rate:.3}};
  c.use(1);return c.game.party[1].hp-1;
 };
 const plain=hc();
 assert.ok(hc({passives:['apothecary_P03']})>plain);
 assert.equal(hc({legacy:true,passives:['apothecary_P03']}),hc({legacy:true}));
 const p={passives:['apothecary_P05']};
 assert.equal(hc({...p,effect:'apothecary_U01'}),plain);
 assert.equal(hc({...p,effect:'apothecary_A04',source:2}),plain);
 assert.equal(hc({...p,effect:'apothecary_A04',remaining:0}),plain);
 assert.ok(hc({...p,effect:'apothecary_A04'})>plain);
});
test('光槍・土の印の調整後も倍率、前提と旧消費は維持',()=>{
 const c=fixture('apothecary_A01');
 for(const id of ['warrior_monk_A03','warrior_monk_A04']){
  const s=data.skills.get(id),now=effectiveSkill(data,c.m,s,{level:2,generation:1}),old=effectiveSkill(data,c.m,s,{level:2,generation:0});
  assert.equal(now.mp,4);assert.equal(old.mp,6);assert.equal(now.effect.m,old.effect.m);
  assert.deepEqual(now.effect.prerequisites,old.effect.prerequisites);
 }
});
