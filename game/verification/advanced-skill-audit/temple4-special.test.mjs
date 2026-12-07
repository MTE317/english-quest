import test from 'node:test';
import assert from 'node:assert/strict';
import {data,fixture,teach,act} from './temple4-special.mjs';
import {actionOptions, createBattle, skillMp, targetKind} from '../../js/battle.js';
import {changeJob,effectiveSkill} from '../../js/growth.js';

const option=(c,id)=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);
function blocked(c,id,regexp,extra){
 const mp=c.member.mp, clock=c.b.actionClock;
 assert.match(act(c,id,extra).blocked,regexp);
 assert.equal(c.member.mp,mp);
 assert.equal(c.b.turn.i,0);
 assert.equal(c.b.actionClock,clock);
 assert.equal(c.b.pending,null);
}

test('銃弾の不足・装填上限は手番を失わず、装填と消費は戦闘を保存しても保持する',()=>{
 const c=fixture('gunner');
 for(const id of ['gunner_A02','gunner_A03','gunner_A04'])teach(c,id,id==='gunner_A02'?3:1);
 assert.match(option(c,'gunner_A03').reason,/装填/);
 blocked(c,'gunner_A03',/装填/);
 act(c,'gunner_A02');
 assert.equal(c.b.allies[0].loaded,3);
 blocked(c,'gunner_A02',/上限/);
 c.b=JSON.parse(JSON.stringify(c.b));
 act(c,'gunner_A03');act(c,'gunner_A04');
 assert.equal(c.b.allies[0].loaded,1);
 assert.equal(effectiveSkill(data,c.member,data.skills.get('gunner_A04')).effect.m,1.35);
 assert.equal(effectiveSkill(data,c.member,data.skills.get('gunner_A04'),{generation:0}).effect.m,1.05);
});

test('契約不足・同一契約・変更後に使えない契約を拒否し、十分なら継承先でも切り替える',()=>{
 const c=fixture('summoner');
 for(const id of ['summoner_A01','summoner_A03','summoner_A07'])teach(c,id);
 assert.match(option(c,'summoner_A03').reason,/契約/);
 blocked(c,'summoner_A03',/契約/);
 act(c,'summoner_A01',{element:'earth'});
 assert.ok(!option(c,'summoner_A07').elements.includes('earth'));
 blocked(c,'summoner_A07',/別/, {element:'earth'});
 c.b.allies[0].contract.remaining=1;
 assert.ok(option(c,'summoner_A07').reason);
 blocked(c,'summoner_A07',/行動|契約/, {element:'fire'});
 c.b.allies[0].contract.remaining=2;
 c.b.allies[0].contract.charges=1;
 assert.ok(option(c,'summoner_A07').reason);
 blocked(c,'summoner_A07',/残回数|契約/, {element:'fire'});
 changeJob(data,c.game,0,'black_mage');
 c.member.mp=100;
 c.b=createBattle(data,c.game,{enemies:c.enemies,seed:45});
 act(c,'summoner_A01',{element:'earth'});
 act(c,null);
 act(c,'summoner_A07',{element:'fire'});
 assert.equal(c.b.allies[0].contract.element,'fire');
 assert.equal(c.b.allies[0].contract.charges,1);
 assert.equal(c.b.allies[0].contract.remaining,1);
 const fire=data.skills.get('summoner_A03');
 assert.equal(effectiveSkill(data,c.member,fire).mp,6);
 assert.equal(effectiveSkill(data,c.member,fire,{generation:0}).mp,12);
 const hp=c.b.enemies[0].hp;
 act(c,'summoner_A03');
 assert.ok(c.b.enemies[0].hp<hp);
});

test('土と水の契約解放は敵選択を不要にし、保存再開後も無指定で効果が出る。炎と旧世代には敵が必要',()=>{
 for(const element of ['fire','earth','water']){
  const c=fixture('summoner');
  for(const id of ['summoner_A01','summoner_A09'])teach(c,id);
  for(const member of c.game.party)member.hp=Math.floor(member.hp*.5);
  act(c,'summoner_A01',{element});
  c.b=JSON.parse(JSON.stringify(c.b));
  c.b.turn={side:"ally",i:0};
  const action={type:'skill',skillId:'summoner_A09',target:null};
  assert.equal(targetKind(data,action,c.member,c.b),element==='fire'?'enemy':'self');
  if(element==='fire'){
   blocked(c,'summoner_A09',/敵|対象/,{target:null});
   const hp=c.b.enemies[0].hp;
   act(c,'summoner_A09',{target:0});
   assert.ok(c.b.enemies[0].hp<hp);
   continue;
  }
  c.b.combatRulesGeneration=0;c.member.combatRulesGeneration=0;
  assert.equal(targetKind(data,action,c.member,c.b),'enemy');
  c.b.combatRulesGeneration=1;c.member.combatRulesGeneration=1;
  const hp=c.game.party[1].hp;
  act(c,'summoner_A09',{target:null});
  if(element==='earth')assert.ok(c.b.allies[1].masterEffects.summoner_A09.shield>0);
  else assert.ok(c.game.party[1].hp>hp);
 }
});
