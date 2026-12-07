import assert from 'node:assert/strict';
import {makeGear,maxHp} from '../../js/character.js';
import {data,fixture,teach,act,chooseGear} from './legendary-magic.mjs';
import {actionOptions,skillMp} from '../../js/battle.js';
import test from 'node:test';
const v=(c,id)=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);
const gen=(c,g)=>{c.member.combatRulesGeneration=g;c.b.combatRulesGeneration=g;};
function bad(c,id,pattern,opts){
 const mp=c.member.mp,clock=c.b.actionClock,turn=c.b.turn?.i??0;
 assert.match(act(c,id,opts).blocked,pattern);
 assert.equal(c.b.pending,null);assert.equal(c.b.turn.i,turn);
 assert.equal(c.member.mp,mp);assert.equal(c.b.actionClock,clock);
}
test('生命収奪 uses actual target HP lost in Gen1, with legacy overkill unchanged',()=>{
 function see(g,hp,evasion=0){
  const c=fixture('demon_lord',{level:43,star:5,hp,evasion});
  gen(c,g);teach(c,'demon_lord_A05',3);
  c.member.hp=Math.floor(c.member.hp/2);const before=c.member.hp;
  act(c,'demon_lord_A05',{seed:2829});
  return {heal:c.member.hp-before,damage:hp-c.b.enemies[0].hp,cap:Math.floor(maxHp(data,c.member)*.1)};
 }
 assert.equal(see(1,1).heal,0);assert.equal(see(1,150).heal,15);
 const full=see(1,1e5);
 assert.equal(full.heal,Math.min(Math.floor(full.damage*.1),full.cap));
 assert.equal(see(1,150,1).heal,0);
 const legacy=see(0,1e5);
 assert.ok(legacy.heal>0);
 assert.equal(see(0,1).heal,legacy.heal);
});
test('高位詠唱 increases qualifying base-MP authority spells only, including final paid-to-zero MP',()=>{
 function effect(g,id,enabled,tome=false){
  const c=fixture('demon_lord',{level:43,star:5,count:3});gen(c,g);
  if(tome)c.member.equip.weapon=makeGear(c.game,chooseGear(c.member,'tome',5).id);
  if(id)teach(c,id);if(enabled)teach(c,'demon_lord_P04',3);
  if(id==='demon_lord_A08'||!id)c.b.allies[0].demonForm={remaining:2,bonus:.10,grantedClock:0};
  if(id==='demon_lord_A04')c.member.mp=skillMp(data,c.member,data.skills.get(id),{battle:c.b,actor:0});
  const before=c.b.enemies.reduce((a,e)=>a+e.hp,0);
  act(c,id,{seed:12345});
  return [before-c.b.enemies.reduce((a,e)=>a+e.hp,0),c.member.mp];
 }
 for(const id of ['demon_lord_A04','demon_lord_A08']){
  const no=effect(1,id,false),yes=effect(1,id,true);
  assert.ok(yes[0]>no[0]);assert.equal(yes[1],no[1]);
  assert.deepEqual(effect(0,id,true),effect(0,id,false));
 }
 for(const id of [null,'demon_lord_A01','demon_lord_A02','demon_lord_U01'])
  assert.deepEqual(effect(1,id,true,true),effect(1,id,false,true));
 assert.ok(effect(0,null,true,true)[0]>effect(0,null,false,true)[0]);
});
test('魔王化と術式記憶の stale actions do not consume time, MP or stored memory',()=>{
 const d=fixture('demon_lord',{count:3,level:43,star:5});
 for(const id of ['demon_lord_A07','demon_lord_A08','demon_lord_A09'])teach(d,id);
 assert.match(v(d,'demon_lord_A08').reason,/変身/);
 bad(d,'demon_lord_A08',/変身/);bad(d,'demon_lord_A09',/変身/);
 act(d,'demon_lord_A07');bad(d,'demon_lord_A07',/変身/);
 const s=fixture('sage',{count:3,level:43,star:5});
 for(const id of ['sage_A01','sage_A04','sage_A06','sage_A08','sage_U01'])teach(s,id);
 bad(s,'sage_A04',/記憶/,{element:'fire'});
 assert.match(v(s,'sage_A06').reason,/満タン/);
 bad(s,'sage_A06',/満タン/);
 act(s,'sage_A01',{element:'fire'});
 s.b=JSON.parse(JSON.stringify(s.b));
 assert.ok(!v(s,'sage_A04').elements.includes('fire'));
 assert.ok(v(s,'sage_A01').elements.includes('fire'));
 assert.ok(actionOptions(data,s.game,s.b,0).ultimate.elements.includes('fire'));
 bad(s,'sage_A04',/異なる元素/,{element:'fire'});
 assert.equal(s.b.allies[0].sageMemory.element,'fire');
 act(s,'sage_A04',{element:'ice'});
 assert.equal(s.b.allies[0].sageMemory,undefined);
});
