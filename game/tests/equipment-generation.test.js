import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage, readCsv } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY, SAVE_KEY } from '../js/storage.js';
import { makeGear, canEquip, gearEffects, computeStats, maxHp } from '../js/character.js';
import { createBattle, makeEnemy } from '../js/battle.js';
import { startRun, returnToTown, returnAfterDefeat } from '../js/dungeon.js';
import { weaponHands } from '../js/dual-wield.js';
import { adaptEquipmentEffectDefinition, installEquipmentRulebook } from '../js/equipment-rulebook.js';
import { uniqueCandidates, rollSet, rerollValue, rerollBlockReason } from '../js/enchantment-roll.js';
import { enchant } from '../verification/legacy-adventure-v3/workshop.js';

const zero=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
const staged=()=>structuredClone(zero);
const one=()=>{const d=staged();d.equipmentRules.activeHandsGeneration=1;return d;};
const fresh=()=>createNewGame(zero,defaultPartySpecs(zero));
const watch=(storage)=>new GameSession({storage,now:()=>1});
const backup=SAVE_KEY+'.beforeEquipmentGeneration';
const itemCount=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean)),
  ...(g.equipmentQuarantine??[]).map(q=>q.gear)].length;

test('採用待ち110件は設計CSVと一致。明示した旧世代0で検証',()=>{
 const active=one();
 const rows=readCsv('../docs/design/individual-equipment-20261206/results/hand-migration.csv').rows;
 assert.equal(rows.length,110);
 assert.equal(Object.keys(zero.equipmentRules.handsGenerations[1]).length,rows.length);
 assert.equal(zero.equipmentRules.activeHandsGeneration,0);
 assert.equal(zero.equipmentRules.activeAffixGeneration,0);
 for(const r of rows){
  assert.equal(weaponHands(zero,zero.equipment.get(r.id)),+r.oldHands,r.id);
  assert.equal(weaponHands(active,active.equipment.get(r.id)),+r.newHands,r.id);
 }
 assert.throws(()=>installEquipmentRulebook(staged(),{activeHandsGeneration:1,activeAffixGeneration:0,
   handsGenerations:{1:{fake:2}}}),/不正/);
});

function equippedOld() {
 const g=fresh(), a=g.party[0], b=g.party[1];
 a.equip.weapon=makeGear(g,'cr3_axe',{enh:7,rarity:'unique',affixes:{STR:6},affixOrigins:{STR:'unique'}});
 const shield=makeGear(g,'shield_t1',{enh:6,rarity:'epic',affixes:{HP:7}});
 shield.enchants=[{stat:'RES',value:3}];shield.locked=true;
 a.equip.offhand=shield;
 b.equip.weapon=makeGear(g,'staff_t1'); // 旧両手 → 新片手。サブを自動で生まない
 const twin=makeGear(g,'cr3_axe',{enh:10,rarity:'unique',affixes:{STR:12}});
 twin.crafted=true;delete twin.affixOrigins;
 g.storage.gear.push(twin);
 return {g,shield,twin};
}

test('安全な町で片手→両手のサブを同一物として戻し、両手→片手・元の値は保持。原本も保存',()=>{
 const d=one(), {g,shield,twin}=equippedOld();
 const count=itemCount(g), storage=new MemoryStorage(), s=watch(storage); s.startNew(g);
 storage.setItem(LEARNING_KEY,'keep-learning');
 const previous=storage.getItem(SAVE_KEY);
 const m=s.game.party[0], hpBefore=m.hp, mpBefore=m.mp, main=m.equip.weapon.uid;
 normalizeGame(d,s.game);assert.equal(s.game.equipmentRulesGeneration,1);
 assert.equal(m.equip.weapon.uid,main);
 assert.equal(m.equip.offhand,null);
 assert.deepEqual(s.game.storage.gear.find(x=>x.uid===shield.uid),shield);
 assert.deepEqual(s.game.storage.gear.find(x=>x.uid===twin.uid),twin);
 assert.equal(s.game.party[1].equip.offhand,null);
 assert.equal(canEquip(d,s.game.party[1],'offhand',shield).ok,true);
 assert.equal(m.hp,maxHp(d,m));assert.equal(m.mp,computeStats(d,m).mp);
 assert.equal(itemCount(s.game),count);
 assert.ok(s.save());assert.equal(storage.getItem(backup),null);
 const reopened=watch(storage);normalizeGame(d,reopened.game);
 assert.deepEqual(reopened.game,s.game);
 assert.equal(storage.getItem(LEARNING_KEY),'keep-learning');
});

test('現行保存に失敗しても変更前のセーブを上書きしない',()=>{
 const d=one(), {g}=equippedOld(), storage=new MemoryStorage(), s=watch(storage);
 s.startNew(g);
 const old=storage.getItem(SAVE_KEY), write=storage.setItem.bind(storage);
 storage.setItem=(k,v)=>{if(k===SAVE_KEY)throw Error('QuotaExceededError');write(k,v);};
 normalizeGame(d,s.game);
 assert.equal(s.save(),false);
 assert.equal(storage.getItem(SAVE_KEY),old);
 assert.equal(watch(storage).game.equipmentRulesGeneration,undefined);
});

test('旧遠征は味方・敵・出題・行動順を保ち、通常帰還でも全滅でも町でだけ世代を切り替える',()=>{
 for(const wipe of [false,true]) {
  const d=one(), {g,shield}=equippedOld(), storage=new MemoryStorage(), session=watch(storage);session.startNew(g);
  startRun(zero,session,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:1637});
  session.setBattle(createBattle(zero,session.game,{enemies:[makeEnemy(zero,'slime',{lv:1})],seed:323}));
  session.run.battle.pending={actor:0,action:{type:'attack',target:0},question:{wordId:'keep',answerIndex:1}};
  session.save();
  const beforeBattle=structuredClone(session.run.battle), beforeHp=session.game.party.map(m=>m.hp);
  const re=watch(storage);
  normalizeGame(d,re.game,re.run);
  assert.deepEqual(re.run.battle,beforeBattle);
  assert.deepEqual(re.game.party.map(m=>m.hp),beforeHp);
  assert.equal(re.game.party[0].equip.offhand.uid,shield.uid);
  assert.equal(re.run.snapshot.party[0].equip.offhand.uid,shield.uid);
  assert.equal(re.game.party[0].equipmentRulesGeneration,0);
  assert.equal(canEquip(d,re.game.party[0],'offhand',shield).ok,true);
  const count=itemCount(re.game);
  if(wipe){
   re.run.battle.result='defeat';
   for (const m of re.game.party) m.hp=0;
   returnAfterDefeat(d,re,town=>normalizeGame(d,town));
  } else {
   re.run.battle=null;re.run.state='cleared';returnToTown(d,re);normalizeGame(d,re.game);re.save();
  }
  assert.equal(re.run,null);
  assert.equal(re.game.equipmentRulesGeneration,1);
  assert.equal(re.game.party[0].equip.offhand,null);
  assert.deepEqual(re.game.storage.gear.find(g=>g.uid===shield.uid),shield);
  assert.equal(itemCount(re.game),count);
  if(wipe) assert.ok(re.game.party.every(m=>m.hp===maxHp(d,m)));
 }
});

test('未知IDは原個体を隔離しUIDを予約。重複UIDなら変更前に移行中止',()=>{
 const d=one(),{g}=equippedOld(), unk={uid:9999,id:'old_unknown',enh:8,affixes:{STR:23}};
 g.storage.gear.push(unk);
 const count=itemCount(g);
 const bad=structuredClone(g);bad.storage.gear[0].uid=bad.party[0].equip.weapon.uid;
 const before=structuredClone(bad);
 assert.throws(()=>normalizeGame(d,bad),/UID/);assert.deepEqual(bad,before);
 normalizeGame(d,g);
 assert.deepEqual(g.equipmentQuarantine,[{gear:unk,slot:'storage'}]);
 assert.ok(g.nextUid>unk.uid);
 assert.equal(itemCount(g),count);
 const after=structuredClone(g);normalizeGame(d,g);assert.deepEqual(g,after);
});

test('世代0の数値再抽選は元の候補表、世代1は新候補。固定効果は抽選せず、raw値は閲覧で変えない',()=>{
 const d=one();d.equipmentRules.activeAffixGeneration=1;
 const id='cr3_axe', base=d.equipment.get(id);
 const supported=new Set(['STR','DEF','HP','CRT','MAG','ELEM_RES:fire']);
 const designed={fixedEffects:{'ELEM_RES:fire':-15},uniquePool:{STR:100,DEF:4,HP:18,CRT:5}};
 const def=adaptEquipmentEffectDefinition(base,designed,supported);
 d.equipment.set(id,def);
 assert.throws(()=>adaptEquipmentEffectDefinition(base,{...designed,uniquePool:{'ELEM_RES:fire':4}},supported),/重複/);
 assert.throws(()=>adaptEquipmentEffectDefinition(base,{...designed,fixedEffects:{UNKNOWN:3}},supported),/未実装/);
 const g=fresh(), gear=makeGear(g,id,{enh:10,rarity:'unique',affixes:{STR:5},affixOrigins:{STR:'unique'}});
 const before=structuredClone(gear), old=d.legacyEquipmentAffixes.unique[id].STR;
 assert.equal(rerollValue(d,def,gear,'STR',()=>.5,1),old);
 assert.equal(rerollBlockReason(d,def,{...gear,affixes:{'MISSING:effect':2}},'MISSING:effect').includes('見つかりません'),true);
 assert.equal(rerollValue(d,def,{...gear,affixGeneration:1},'STR',()=>.5,1),100);
 assert.equal(gearEffects(gear,def)['ELEM_RES:fire'],-15);
 computeStats(d,g.party[0]);assert.deepEqual(gear,before);
 for (let i=0;i<40;i++) assert.ok(!Object.hasOwn(rollSet(d,def,'unique',()=>i/40).affixes,'ELEM_RES:fire'));
 assert.deepEqual(uniqueCandidates(d,def),designed.uniquePool);
 g.storage.materials.enchant_powder=10; enchant(d,g,gear,null,()=>.2);
 assert.equal(gear.affixGeneration,1);
});

test('同カテゴリーの別個体は個別の片手・両手で判定し、旧二刀流の習得を消さない',()=>{
 const d=one(),g=fresh(),m=g.party[0];
 m.lv=20; m.equip.weapon=makeGear(g,'axe_t1');const sub=makeGear(g,'cr3_axe',{enh:4,affixes:{STR:9}});
 m.learned=['berserker_P06'];m.loadout={actions:[],passives:['berserker_P06'],ultimate:null};
 m.equipmentRulesGeneration=0;
 assert.equal(canEquip(d,m,'offhand',sub).ok,true);
 m.equip.offhand=sub;
 normalizeGame(d,g);
 assert.equal(weaponHands(d,d.equipment.get('axe_t1')),1);
 assert.equal(weaponHands(d,d.equipment.get('cr3_axe')),2);
 assert.equal(m.equip.offhand,null);
 assert.deepEqual(g.storage.gear.find(gear=>gear.uid===sub.uid),sub);
 assert.ok(m.learned.includes('berserker_P06'));
 assert.equal(canEquip(d,m,'offhand',makeGear(g,'axe_t2')).ok,true);
});

test('着用中の未知IDも隔離する。旧初期装備の補填で同じ枠に別の品を作らない',()=>{
 const d=one(),g=fresh(),member=g.party[0];
 const old=member.equip.arm;
 member.equip.arm={...old,id:'old_unknown_arm'};
 delete g.equipmentTransition;
 const slots=itemCount(g);
 normalizeGame(d,g);
 assert.equal(member.equip.arm,null);
 assert.equal(itemCount(g),slots);
 assert.deepEqual(g.equipmentQuarantine,[{gear:{...old,id:'old_unknown_arm'},slot:'arm',memberId:member.id}]);
});
