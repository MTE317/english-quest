import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {SLOTS,gearDef} from '../js/character.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {emptyMagicStoneState,assertMagicStoneState} from '../js/magic-stone-state.js';
import {magicStoneContext,executeTownMagicStoneCommand} from '../js/magic-stone-town.js';
import {previewRecommendedLoadout, commitRecommendedLoadout} from '../js/recommendation-transaction.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js?v=save-v5-1';

const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const c=data.fixedEquipmentCatalog;
class MemoryStorage {
  m=new Map();fail=false;
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){if(this.fail)throw Error('storage full');this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
function setup(){
  const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  const m=game.party[0];m.lv=20;
  const group=magicStoneCatalog.weaponGroup(gearDef(data,m.equip.weapon).kind);
  const dedicated=magicStoneCatalog.listItems().find(x=>x.group===group&&x.unlockStar===1&&x.cost===1);
  const common=magicStoneCatalog.listItems().find(x=>x.group==='all'&&x.unlockStar===1&&x.cost===1);
  assert.ok(dedicated&&common);
  game.magicStoneV1={...emptyMagicStoneState(),nextUid:4,instances:[
    {uid:'ms:1',itemId:dedicated.itemId,ownerMemberId:m.id,slotIndex:0},
    {uid:'ms:2',itemId:common.itemId,ownerMemberId:null,slotIndex:null},
    {uid:'ms:3',itemId:common.itemId,ownerMemberId:game.party[1].id,slotIndex:0},
  ]};
  return {game,m,group,dedicated,common};
}
const ids=m=>Object.fromEntries(SLOTS.map(s=>[s,m.equip[s]?.uid??null]));
function grant(g,id,quality=0){const gear=makeFixedEquipmentGear(c,g,id,quality);g.storage.gear.push(gear);return gear;}
const gearUids=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(g=>g.uid).sort((a,b)=>a-b);
const open=(game,storage=new MemoryStorage())=>{const s=new GameSession({storage});assert.ok(s.startNew(game));return s;};
const proposal=(g,m,fields={})=>({memberId:m.id,equipment:ids(m),...fields});

test('equipment-only swaps same-group weapon without moving locked stone; stored protection remains sale-only',()=>{
  const {game,m}=setup(),better=grant(game,m.equip.weapon.id,3);
  better.locked=true;
  const old=m.equip.weapon.uid;
  m.magicStoneLocks=['ms:1'];
  const before=structuredClone(game),all=gearUids(game);
  const preview=previewRecommendedLoadout(data,game,proposal(game,m,{mode:'equipment',equipment:{...ids(m),weapon:better.uid}}));
  assert.deepEqual(game,before);
  assert.equal(preview.draft.party[0].equip.weapon.uid,better.uid);
  assert.equal(preview.draft.party[0].equip.weapon.locked,true);
  assert.deepEqual(preview.draft.magicStoneV1,before.magicStoneV1);
  const session=open(game);
  const result=commitRecommendedLoadout(session,data,preview);
  assert.equal(result.equip.weapon.uid,better.uid);
  assert.equal(session.game.storage.gear.filter(g=>g.uid===old).length,1);
  assert.deepEqual(gearUids(session.game),all);
  assert.doesNotThrow(()=>normalizeGame(data,structuredClone(session.game)));
});

test('removed modes and injected stone assignments cannot mutate any member',()=>{
  const {game,m}=setup(),before=structuredClone(game);
  for(const fields of [{mode:'stones'},{mode:'both'},{stoneUids:['ms:3']},{lockedStoneUids:[]}]){
    assert.throws(()=>previewRecommendedLoadout(data,game,proposal(game,m,fields)),/装備のみ/);
  }
  assert.deepEqual(game,before);
});

test('a weapon change cannot silently return an incompatible item',()=>{
  const {game,m,group}=setup();
  const alternate=c.atStar(1).find(x=>x.category==='weapon'&&x.fixed.hands===1&&magicStoneCatalog.weaponGroup(x.subtype)!==group);
  assert.ok(alternate);
  const gear=grant(game,alternate.id,1);
  const desired={...ids(m),weapon:gear.uid,offhand:null};
  const before=structuredClone(game);
  assert.throws(()=>previewRecommendedLoadout(data,game,proposal(game,m,{equipment:desired})),/返却内容/);
  assert.deepEqual(game,before);
});

test('final gear validation permits higher stars and blocks tampering, locked slots, duplicate series and foreign instances',()=>{
  const {game,m}=setup();
  const candidate=grant(game,m.equip.weapon.id,3);
  const high=grant(game,c.atStar(12).find(x=>x.series===c.get(m.equip.weapon.id).series).id);
  const base=proposal(game,m,{mode:'equipment'});
  const {draft}=previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:high.uid}});
  assert.equal(draft.party[0].equip.weapon.uid,high.uid);
  assert.notEqual(m.equip.weapon.uid,high.uid);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:game.party[1].equip.weapon.uid}}),/所持品/);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:0}}),/所持品/);
  m.equipmentLocks={weapon:true};
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:candidate.uid}}),/固定/);
  delete m.equipmentLocks;
  const acc=c.atStar(1).find(x=>x.category==='accessory');
  const a=grant(game,acc.id),b=grant(game,acc.id,1);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),accessory1:a.uid,accessory2:b.uid}}),/系列/);
  const heavy=c.atStar(1).find(x=>x.category==='weapon'&&x.fixed.hands===2);
  const w=grant(game,heavy.id),shield=grant(game,c.atStar(1).find(x=>x.category==='shield').id);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:w.uid,offhand:shield.uid}}),/サブ装備|盾|両手/);
});

test('commit revalidates instead of trusting the dialog snapshot; stale ownership and storage failure are atomic',()=>{
  const {game,m}=setup(),better=grant(game,m.equip.weapon.id,3);
  const storage=new MemoryStorage(),session=open(game,storage);
  const p=previewRecommendedLoadout(data,session.game,proposal(game,m,{equipment:{...ids(m),weapon:better.uid}}));
  const before=structuredClone(session.game),raw=storage.getItem(SAVE_KEY);
  p.draft.gold=1;p.draft.storage.gear=[]; // untrusted preview display
  storage.fail=true;
  assert.throws(()=>commitRecommendedLoadout(session,data,p),/保存/);
  assert.deepEqual(session.game,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  storage.fail=false;
  commitRecommendedLoadout(session,data,p);
  assert.equal(session.game.gold,before.gold);
  assert.deepEqual(gearUids(session.game),gearUids(before));
  assert.equal(session.game.party[0].equip.weapon.uid,better.uid);
  assert.deepEqual(session.game.magicStoneV1,before.magicStoneV1);
  const reload=new GameSession({storage});
  assert.deepEqual(reload.game,session.game);
  assert.throws(()=>commitRecommendedLoadout(session,data,p),/状態が変わ/);
  const changedPlan=previewRecommendedLoadout(data,session.game,proposal(game,session.game.party[0]));
  changedPlan.plan.stoneUids=[null,'ms:2',null,null];
  assert.throws(()=>commitRecommendedLoadout(session,data,changedPlan),/候補を確認/);
  const p2=previewRecommendedLoadout(data,session.game,proposal(game,session.game.party[0]));
  reload.transactTown(g=>{g.gold+=1});
  assert.throws(()=>commitRecommendedLoadout(session,data,p2),/別の画面/);
});

test('a saved legacy lock can still be cleared by manual release in the workshop',()=>{
  const {game,m}=setup(),storage=new MemoryStorage();
  m.magicStoneLocks=['ms:1'];
  const session=open(game,storage);
  assert.deepEqual(new GameSession({storage}).game.party[0].magicStoneLocks,['ms:1']);
  const cmd={type:'unequip',uid:'ms:1',requestId:'manual:release',expectedRevision:session.game.magicStoneV1.revision};
  executeTownMagicStoneCommand(session,data,cmd);
  assert.equal(session.game.party[0].magicStoneLocks,undefined);
  assert.equal(session.game.magicStoneV1.instances[0].ownerMemberId,null);
  assert.doesNotThrow(()=>assertMagicStoneState(session.game));
});

test('ordinary guard remains fail-closed without catalog context; explicit resolver permits exact compatible same group',()=>{
  const {game,m}=setup(),better=grant(game,m.equip.weapon.id,1);
  const session=open(game);
  const mutate=g=>{
    const member=g.party[0], index=g.storage.gear.findIndex(x=>x.uid===better.uid);
    g.storage.gear.push(member.equip.weapon);
    member.equip.weapon=g.storage.gear.splice(index,1)[0];
  };
  assert.throws(()=>session.transactTown(mutate),/返却内容/);
  const ctx=magicStoneContext(data,session.game);
  assert.doesNotThrow(()=>session.transactTown(mutate,undefined,ctx));
  assert.equal(session.game.party[0].equip.weapon.uid,better.uid);
  const next=c.atStar(1).find(x=>x.category==='weapon'&&x.fixed.hands===1&&magicStoneCatalog.weaponGroup(x.subtype)!==ctx.weaponGroup(session.game.party[0]));
  assert.throws(()=>session.transactTown(g=>{g.party[0].equip.weapon=makeFixedEquipmentGear(c,g,next.id,0);},undefined,ctx),/返却内容/);
});
test('final gear weight is enforced without intermediate equip order dependence',()=>{
  const {game}=setup();
  const bard=game.party.find(x=>x.job==='bard');
  bard.lv=110;
  const parts={...ids(bard)};
  const heavy=(slot)=>c.atStar(12).find(x=>x.slot===slot&&x.subtype==='heavy');
  for(const slot of ['head','body','arm'])parts[slot]=grant(game,heavy(slot).id).uid;
  const p={memberId:bard.id,equipment:parts};
  assert.throws(()=>previewRecommendedLoadout(data,game,p),/装備重量/);
});
