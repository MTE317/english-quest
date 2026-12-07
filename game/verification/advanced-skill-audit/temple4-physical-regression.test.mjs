import test from 'node:test';
import assert from 'node:assert/strict';
import {loadAuditData} from './audit-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp} from '../../js/character.js';
import {equipSkill,effectiveSkill} from '../../js/growth.js';
import {actionOptions,createBattle,makeEnemy,resolvePending,setPending} from '../../js/battle.js';

const data=loadAuditData();
function fresh(job,legacy=false){
 const game=createNewGame(data,defaultPartySpecs(data).map((p,i)=>i?p:{...p,job}));
 const m=game.party[0];m.lv=18;m.equip.weapon=makeGear(game,job==='assassin'?'dagger_t5':'greatsword_t5');
 if(legacy)m.combatRulesGeneration=0;
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const e=Array.from({length:2},()=>Object.assign(makeEnemy(data,'map2_gate_sylvan',{lv:14}),{hp:25000,maxHp:25000,evasion:0}));
 const b=createBattle(data,game,{enemies:e,seed:7,ruleSnapshot:legacy?{combatRulesGeneration:0}:undefined});
 b.round=1;
 return {game,m,e,b,a:b.allies[0]};
}
function teach(c,id,l=1){
 c.m.learned.push(id);(c.m.skillLevels??={})[id]=l;equipSkill(data,c.m,id);
}
function opt(c,id){return actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);}
function act(c,id,target=0){
 c.b.turn={side:'ally',i:0,bleedProcessed:true};
 c.b.queue=[{side:'ally',i:1}];
 c.b.rng=7;
 setPending(c.b,{type:'skill',skillId:id,target},{wordId:'case'});
 return resolvePending(data,c.game,c.b,true);
}
test('倒れた決闘・受け流し・間合い・照準の標的は手番を浪費しない',()=>{
 for(const [job,id]of [['gladiator','gladiator_A01'],['gladiator','gladiator_A03'],['gladiator','gladiator_A08'],['assassin','assassin_A03']]){
  const c=fresh(job); teach(c,id); if(job==='assassin')teach(c,'assassin_A09');
  const {mp,ultimateGauge}=c.m;
  c.e[0].hp=0;
  assert.match(act(c,id).blocked,/生存|対象/);
  assert.deepEqual([c.m.mp,c.m.ultimateGauge,c.b.turn?.i],[mp,ultimateGauge,0]);
  assert.equal(c.b.pending,null);
  assert.match(opt(c,id).targetReasons[0],/生存|対象/);
  assert.equal(opt(c,id).targetReasons[1],'');
  act(c,id,1);
  assert.ok(c.m.mp<mp);
 }
});
test('照準は使用可能な武器攻撃がある時、現在は異常がなくても選べる',()=>{
 const c=fresh('assassin');teach(c,'assassin_A03');
 assert.match(opt(c,'assassin_A03').reason,/装備|セット|技能|武器/);
 teach(c,'assassin_A09',5);
 assert.equal(opt(c,'assassin_A03').reason,'');
 c.m.equip.weapon=makeGear(c.game,'bow_t5');
 assert.match(opt(c,'assassin_A03').reason,/装備|セット|技能|武器/);
});
test('照準50%は同じ対象の通常武器技のみ、異常なしでは増えず、旧世代を保持',()=>{
 const baseline=fresh('assassin'),wild=fresh('assassin'),status=fresh('assassin'),untargeted=fresh('assassin'),historic=fresh('assassin',true);
 for(const c of [baseline,wild,status,untargeted,historic]){teach(c,'assassin_A03');teach(c,'assassin_A09',5);teach(c,'assassin_A01',5);}
 for(const c of [wild,status,untargeted,historic])act(c,'assassin_A03');
 for(const c of [status,untargeted,historic]){c.e[0].statuses.bind={turns:7};c.e[1].statuses.bind={turns:7};}
 act(baseline,'assassin_A01');
 act(wild,'assassin_A01');
 act(status,'assassin_A01');
 act(untargeted,'assassin_A01',1);
 act(historic,'assassin_A01');
 assert.equal(baseline.e[0].hp,wild.e[0].hp);
 assert.ok(status.e[0].hp<baseline.e[0].hp);
 assert.equal(untargeted.e[1].hp,baseline.e[0].hp);
 assert.equal(effectiveSkill(data,historic.m,data.skills.get('assassin_A03'),{generation:0}).effect.rules.next_target_damage.rate,.2);
 assert.equal(effectiveSkill(data,status.m,data.skills.get('assassin_A03'),{generation:1}).effect.rules.next_target_damage.rate,.5);
 assert.equal(effectiveSkill(data,status.m,data.skills.get('assassin_A03'),{generation:1}).mp,2);
 assert.ok(!status.a.masterEffects.assassin_A03);
 assert.ok(untargeted.a.masterEffects.assassin_A03);
});
