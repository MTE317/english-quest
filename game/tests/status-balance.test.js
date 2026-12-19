import test from 'node:test';
import assert from 'node:assert/strict';
import {realGameData} from './helpers.js';
import {equippedGame} from './combat-fixtures.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,enemyStatusChance,forcedTauntTarget,battleStats} from '../js/battle.js';
import {statusValueFor,statusBaseRateFor,statusRateCap,enemyStatusDuration,reassessEnemyProfile,playerAuthoredRate} from '../js/status-balance.js';
import {landingAction} from '../js/job-combat.js';
import {maxHp} from '../js/character.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {skillCureStatuses} from '../js/skill-cure-targets.js';
const data=realGameData({world:true});
const game=()=>equippedGame(data,['warrior','knight','thief','white_mage','bard','black_mage'].map(job=>({job,name:job,icon:'x'})));
test('候補B：敵味方で別の威力、付与率と効果抽選は分離・ボス再拘束は抑制',()=>{
 for(const [id,a,e] of [['poison',.12,.08],['toxic',.12,.08],['burn',.08,.06],['bleed',.15,.08],['paralysis',.7,.7],['blind',.8,.5],['confusion',.7,.5],['weaken',.2,.12]]){
  assert.equal(statusValueFor(data,id,'ally'),a,id);assert.equal(statusValueFor(data,id,'enemy'),e,id);
 }
 assert.ok(Math.abs(statusBaseRateFor(data,'fear',.4)-.28)<1e-9);
 assert.ok(Math.abs(statusBaseRateFor(data,'stun',.3)-.45)<1e-9);
 assert.equal(statusBaseRateFor(data,'stun',.8),.8);
 assert.equal(statusRateCap('stun',true),.40);
 const e={boss:true,statusAffinity:{stun:'★'},statusHits:{},controlGuardUntil:0};
 assert.equal(enemyStatusChance(data,e,1,'stun',1,true),.40);
 e.statusHits.stun=2;assert.ok(enemyStatusChance(data,e,1,'stun',1,true)<.40);
 e.controlGuardUntil=2;assert.equal(enemyStatusChance(data,e,1,'stun',1,true),0);
 assert.equal(enemyStatusDuration('fear',false,false,5),2);
 assert.equal(enemyStatusDuration('fear',true,false,5),1);
 assert.equal(playerAuthoredRate('freeze',.75,{kind:'attack',effect:{tgt:'all'}}),.35);
 assert.equal(playerAuthoredRate('freeze',.75,{kind:'status',effect:{tgt:'all'}}),.75);
});
test('実際の敵プロファイルに猛毒・スタンを設定し、再適用しても増殖しない',async()=>{
 const data=await loadLiveData();
 for(const [id,status] of [['poison_spider','toxic'],['goblin','stun']]){
  const g=game(),e=makeEnemy(data,id),before=structuredClone(e.skillProfile);
  const b=createBattle(data,g,{enemies:[e],seed:4});
  assert.ok(b.enemies[0].skillProfile.skills.some(s=>s.ailments?.some(a=>a.id===status)),id);
  const profile=structuredClone(e.skillProfile);
  reassessEnemyProfile(e,data.monsters.get(id).rank);
  assert.deepEqual(e.skillProfile,profile);
  assert.notDeepEqual(profile,before);
  assert.deepEqual(data.monsters.get(id).skillProfile,before);
 }
});
test('毒は1段固定、猛毒は3段上限、束縛時はSPDが低下する',()=>{
 const g=game(),e=makeEnemy(data,'goblin'),b=createBattle(data,g,{enemies:[e],seed:5});
 b.round=1;b.queue=[{side:'ally',i:0}];const m=g.party[0],hp=maxHp(data,m);
 m.hp=hp;b.allies[0].statuses.poison={turns:3,n:3};nextTurn(data,g,b);
 assert.equal(m.hp,hp-Math.round(hp*.12));
 b.turn=null;b.queue=[{side:'ally',i:0}];m.hp=hp;
 b.allies[0].statuses={toxic:{turns:3,n:3}};nextTurn(data,g,b);
 assert.equal(m.hp,hp-Math.round(hp*.36));assert.equal(b.allies[0].statuses.toxic.n,3);
 const spd=battleStats(data,g,b,0).spd;b.allies[0].statuses.bind={turns:2,n:1};
 assert.ok(battleStats(data,g,b,0).spd<spd);
});
test('味方の挑発は攻撃だけを強制し、発生元が倒れると解除する',()=>{
 const g=game(),es=[makeEnemy(data,'goblin'),makeEnemy(data,'goblin')],b=createBattle(data,g,{enemies:es,seed:7});
 b.allies[0].statuses.taunt={turns:2,actor:1};b.round=1;b.turn={side:'ally',i:0};
 assert.equal(forcedTauntTarget(data,b,0,{type:'attack',target:0},g.party[0]),1);
 assert.equal(forcedTauntTarget(data,b,0,{type:'redesignGuard'},g.party[0]),null);
 es.forEach(e=>{e.hp=e.maxHp=100000;e.evasion=0;});
 setPending(b,{type:'attack',target:0},{wordId:'test'});resolvePending(data,g,b,true);
 assert.equal(es[0].hp,es[0].maxHp);assert.ok(es[1].hp<es[1].maxHp);
 es[1].hp=0;assert.equal(forcedTauntTarget(data,b,0,{type:'attack',target:0},g.party[0]),null);
 assert.equal(b.allies[0].statuses.taunt,undefined);
});
test('解除手段は初期僧侶・後続専用解除に分ける',()=>{
 const labels=id=>skillCureStatuses(data,data.skills.get(id)).map(s=>s.id);
 if(data.skills.has('V2-white_mage-A03')){
  for(const id of ['toxic','stun','charm','taunt'])assert.ok(labels('V2-white_mage-A03').includes(id),id);
  assert.ok(labels('V2-white_mage-A10').includes('doom'));
  assert.ok(!labels('V2-white_mage-A03').includes('petrify'));
 }
});

test('挑発中の着地は行動表示と保存再開後の実攻撃で同じ敵を選ぶ',()=>{
 const g=game(),es=[makeEnemy(data,'goblin'),makeEnemy(data,'goblin')],b=createBattle(data,g,{enemies:es,seed:7});
 es.forEach(e=>{e.hp=e.maxHp=100000;e.evasion=0;});
 b.round=1;b.turn={side:'ally',i:0};
 // 飛行中に挑発された予約攻撃を再現。予約先は0のまま保持する。
 b.allies[0].landingReady={target:0,cm:1,boost:0,skill:{
  id:'landing-fixture',name:'着地回帰',kind:'attack',mp:0,elements:['blunt'],
  effect:{base:'weapon',m:1,element:'blunt',tgt:'single',jump_landing:true,tags:['active','physical','weapon'],rules:{}},
 }};
 b.allies[0].statuses.taunt={turns:2,actor:1};
 assert.equal(actionOptions(data,g,b,0).landing.target,1);
 setPending(b,{type:'landing',skillId:'landing-fixture',target:0},{wordId:'test'});
 const resumed=JSON.parse(JSON.stringify(b));
 const outcome=resolvePending(data,g,resumed,true);
 assert.equal(outcome?.blocked,undefined);
 assert.equal(resumed.enemies[0].hp,100000);
 assert.ok(resumed.enemies[1].hp<100000);
 const legacy=structuredClone(b);
 delete legacy.allies[0].statuses;
 assert.equal(landingAction(legacy,0).target,0);
 b.enemies[1].hp=0;
 assert.equal(actionOptions(data,g,b,0).landing.target,0);
});
