import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {masterDamageBonus} from '../js/job-combat.js';
import {skillDetails} from '../js/ui/skill-details.js';
import {allyEffectSections} from '../js/ui/battle-view.js';

const data=await loadLiveData();
data.balance.battle_formulas.ally_rand=[1,1];
data.balance.battle_formulas.crit_cap=0;
const pirate='V2-pirate-U01', mage='V2-black_mage-U01', bard='V2-bard-U01';
const charge=pirate+':kill';
function scene(kills=0,count=3){
  const game=createNewGame(data,defaultPartySpecs(data));
  for(const m of game.party){
    m.lv=20;
    m.hp=maxHp(data,m);
    m.mp=maxMp(data,m);
    m.ultimateGauge=100;
    m.loadout={actions:['V2-warrior-A01','V2-black_mage-A01'],passives:[],ultimate:[pirate,mage,bard]};
    m.learned=[...m.loadout.actions,...m.loadout.ultimate];
  }
  const enemies=Array.from({length:count},(_,i)=>({
    ...makeEnemy(data,'slime'),hp:i<kills?1:100000,maxHp:100000,
    weak:[],strongWeak:[],immune:[],resist:[],evasion:0,
  }));
  const b=createBattle(data,game,{enemies,seed:42});
  b.round=1;
  return {game,b};
}
function play({game,b},i,skillId,element){
  b.queue=[{side:'ally',i}];
  assert.deepEqual(nextTurn(data,game,b),{side:'ally',i});
  b.rng=42;
  const target=b.enemies.findIndex(e=>e.hp>0), hp=b.enemies.map(e=>e.hp);
  setPending(b,skillId?{type:'skill',skillId,element,target}:{type:'attack',target},null);
  assert.equal(resolvePending(data,game,b,true).blocked,undefined);
  return b.enemies.map((e,j)=>hp[j]-e.hp);
}
test('総員斬り込みは撃破数にかかわらず全体攻撃後に1回だけ強化し、通常強化と分けて管理する',()=>{
  const damage=[];
  for(const kills of [0,1,2]){
    const s=scene(kills);
    damage.push(play(s,0,pirate)[2]);
    assert.equal(s.game.party[0].ultimateGauge,0);
    for(const ally of s.b.allies){
      assert.equal(ally.masterEffects[pirate].weaponDamage,.15);
      assert.equal(ally.masterEffects[pirate].roundThrough,6);
      assert.equal(ally.masterEffects[charge]?.nextDamage.rate,kills ? .5 : undefined);
    }
    if(kills)assert.match(JSON.stringify(allyEffectSections(data,s.game,s.b,1)),/残り1回.*通常攻撃・武器技ダメージ \+50%/);
  }
  assert.equal(new Set(damage).size,1);
});
test('撃破強化は魔法・反撃には乗らず、セーブ後も各自の通常攻撃・武器技で独立に消費する',()=>{
  const s=scene(1);
  play(s,0,pirate);
  const control=structuredClone(s);
  for(const a of control.b.allies)delete a.masterEffects[charge];
  const loaded=JSON.parse(JSON.stringify(s));
  assert.deepEqual(play(loaded,5,'V2-black_mage-A01'),play(control,5,'V2-black_mage-A01'));
  assert(loaded.b.allies[5].masterEffects[charge]);
  const counter=z=>masterDamageBonus(data,z.game,{...z.b,voluntaryActor:1},1,1,null,[],null,{reaction:true});
  assert.equal(counter(loaded),counter(control));
  for(const [i,id] of [[1,undefined],[0,'V2-warrior-A01']]){
    const first=play(loaded,i,id)[1],regular=play(control,i,id)[1];
    assert(first>regular);
    assert(!loaded.b.allies[i].masterEffects[charge]);
    assert(loaded.b.allies[i].masterEffects[pirate]);
    assert.deepEqual(play(loaded,i,id),play(control,i,id));
  }
  assert(loaded.b.allies[2].masterEffects[charge]);
});
test('撃破強化は戦闘不能・石化中の仲間には付かず、再発動しても蓄積しない',()=>{
  const s=scene(1);
  s.game.party[3].hp=0;
  s.b.allies[4].statuses.petrify={turns:5};
  play(s,0,pirate);
  s.b.enemies[1].hp=1;
  play(s,1,pirate);
  for(const i of [3,4])assert(!s.b.allies[i].masterEffects[charge]);
  for(const i of [0,1,2,5])assert.equal(s.b.allies[i].masterEffects[charge].nextDamage.rate,.5);
});
test('星墜としは炎・氷・雷の選択属性で弱点・大弱点だけを強化する',()=>{
  for(const element of ['fire','ice','thunder']){
    const s=scene(0,5);
    s.b.allies[5].sovereignLastMagic=['wind'];
    for(const [i,key] of ['weak','strongWeak','resist','immune'].entries())s.b.enemies[i][key]=[element];
    const [weak,strong,resist,immune,neutral]=play(s,5,mage,element);
    assert(Math.abs(weak-neutral*1.5*1.1)<=2);
    assert(Math.abs(strong-neutral*2*1.1)<=2);
    assert(Math.abs(resist-neutral*.5)<=2);
    assert.equal(immune,0);
    assert.deepEqual(s.b.allies[5].sovereignLastMagic,[element]);
  }
});
test('3職の詳細、AP、天響の大合唱の既存IDと4能力強化を維持する',()=>{
  const s=scene();
  for(const id of [mage,pirate,bard]){
    const skill=data.skills.get(id);
    assert.equal(skill.apToLearn,300);
    assert.equal(skill.mp,0);
    const details=skillDetails(data,s.game.party[0],skill);
    if(id===mage)assert(details.rows.some(r=>r.label.includes('大弱点')&&r.value==='+10%'));
    if(id===pirate)assert(details.rows.some(r=>r.label.includes('撃破時')&&r.value==='+50%'));
  }
  assert.equal(data.skills.get(bard).name,'天響の大合唱');
  play(s,4,bard);
  assert(s.b.log.some(line=>line.includes('天響の大合唱')));
  for(const a of s.b.allies)assert.deepEqual(a.masterEffects[bard].values,{str:.35,mag:.35,def:.35,res:.35});
});
