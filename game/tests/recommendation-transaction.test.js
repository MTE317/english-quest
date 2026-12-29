import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {SLOTS,gearDef} from '../js/character.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {readMagicStoneState,emptyMagicStoneState,assertMagicStoneState,equippedMagicStones} from '../js/magic-stone-state.js';
import {magicStoneContext,executeTownMagicStoneCommand} from '../js/magic-stone-town.js';
import {previewRecommendedLoadout, commitRecommendedLoadout, setMagicStoneLock} from '../js/recommendation-transaction.js';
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
const proposal=(g,m,fields={})=>({memberId:m.id,mode:'both',equipment:ids(m),stoneUids:['ms:1',null,null,null,null],...fields});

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

test('stone-only and both recommendation retain individual lock slot and reject other member stones',()=>{
  const {game,m}=setup();
  m.magicStoneLocks=['ms:1'];
  const locked=proposal(game,m,{mode:'stones',stoneUids:['ms:1','ms:2',null,null,null]});
  const p=previewRecommendedLoadout(data,game,locked);
  assert.deepEqual(p.draft.party[0].equip,m.equip);
  assert.equal(p.draft.magicStoneV1.revision,1);
  assert.deepEqual(equippedMagicStones(p.draft,m.id).map(s=>s.uid),['ms:1','ms:2']);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...locked,stoneUids:[null,'ms:1',null,null,null]}),/固定/);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...locked,stoneUids:['ms:1','ms:3',null,null,null]}),/他の仲間/);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...locked,stoneUids:['ms:1','ms:1',null,null,null]}),/重複/);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...locked,lockedStoneUids:[]}),/固定内容/);
  assert.throws(()=>previewRecommendedLoadout(data,game,{...locked,mode:'equipment'}),/装備のみ/);
  const session=open(game);
  commitRecommendedLoadout(session,data,p);
  assert.equal(session.game.magicStoneV1.instances.length,game.magicStoneV1.instances.length);
  assert.equal(session.game.gold,game.gold);
  assert.deepEqual(session.game.storage.materials,game.storage.materials);
  assert.throws(()=>commitRecommendedLoadout(session,data,p),/状態が変わ/);
});

test('joint recommendation evaluates new weapon group and releases incompatible old stone only when mode permits',()=>{
  const {game,m,group}=setup();
  const alternate=c.atStar(1).find(x=>x.category==='weapon'&&x.fixed.hands===1&&magicStoneCatalog.weaponGroup(x.subtype)!==group);
  assert.ok(alternate);
  const gear=grant(game,alternate.id,1);
  const desired={...ids(m),weapon:gear.uid,offhand:null};
  assert.throws(()=>previewRecommendedLoadout(data,game,proposal(game,m,{mode:'equipment',equipment:desired})),/グループ/);
  const p=previewRecommendedLoadout(data,game,proposal(game,m,{equipment:desired,stoneUids:[null,'ms:2',null,null,null]}));
  assert.equal(p.draft.party[0].equip.weapon.uid,gear.uid);
  assert.equal(readMagicStoneState(p.draft).instances.find(x=>x.uid==='ms:1').ownerMemberId,null);
  assert.equal(readMagicStoneState(p.draft).instances.find(x=>x.uid==='ms:2').ownerMemberId,m.id);
  m.magicStoneLocks=['ms:1'];
  assert.throws(()=>previewRecommendedLoadout(data,game,p.plan),/固定/);
});

test('exact final gear validation blocks tampering, excessive level, locked slots, duplicate series, foreign instances',()=>{
  const {game,m}=setup();
  const candidate=grant(game,m.equip.weapon.id,3);
  const high=grant(game,c.atStar(12).find(x=>x.category==='weapon').id);
  const base=proposal(game,m,{mode:'equipment'});
  assert.throws(()=>previewRecommendedLoadout(data,game,{...base,equipment:{...ids(m),weapon:high.uid}}),/必要Lv/);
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
  const p=previewRecommendedLoadout(data,session.game,proposal(game,m,{equipment:{...ids(m),weapon:better.uid},stoneUids:['ms:1','ms:2',null,null,null]}));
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
  assert.equal(session.game.magicStoneV1.revision,1);
  const reload=new GameSession({storage});
  assert.deepEqual(reload.game,session.game);
  assert.throws(()=>commitRecommendedLoadout(session,data,p),/状態が変わ/);
  const changedPlan=previewRecommendedLoadout(data,session.game,proposal(game,session.game.party[0],{stoneUids:['ms:1','ms:2',null,null,null]}));
  changedPlan.plan.stoneUids=[null,'ms:2',null,null];
  assert.throws(()=>commitRecommendedLoadout(session,data,changedPlan),/候補を確認/);
  const p2=previewRecommendedLoadout(data,session.game,proposal(game,session.game.party[0],{stoneUids:['ms:1','ms:2',null,null,null]}));
  reload.transactTown(g=>{g.gold+=1});
  assert.throws(()=>commitRecommendedLoadout(session,data,p2),/別の画面/);
});

test('manual release clears recommendation lock, and lock preference survives save/reload',()=>{
  const {game,m}=setup(),storage=new MemoryStorage(),session=open(game,storage);
  assert.throws(()=>setMagicStoneLock(session,m.id,'ms:2',true),/装着中/);
  setMagicStoneLock(session,m.id,'ms:1',true);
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
test('final layout enforces weight and magic stone capacity; no intermediate equip order dependence',()=>{
  const {game,m,group}=setup();
  const bard=game.party.find(x=>x.job==='bard');
  bard.lv=110;
  const parts={...ids(bard)};
  const heavy=(slot)=>c.atStar(12).find(x=>x.slot===slot&&x.subtype==='heavy');
  for(const slot of ['head','body','arm'])parts[slot]=grant(game,heavy(slot).id).uid;
  const p={memberId:bard.id,mode:'equipment',equipment:parts,stoneUids:[null,null,null,null,null]};
  assert.throws(()=>previewRecommendedLoadout(data,game,p),/装備重量/);
  const additional=magicStoneCatalog.listItems().find(x=>(x.group===group||x.group==='all')&&x.unlockStar===1&&x.cost===1&&!game.magicStoneV1.instances.some(y=>magicStoneCatalog.item(y.itemId).effectId===x.effectId)&&!x.exclusive);
  assert.ok(additional);
  game.magicStoneV1.instances.push({uid:'ms:4',itemId:additional.itemId,ownerMemberId:null,slotIndex:null});
  game.magicStoneV1.nextUid=5;
  assert.throws(()=>previewRecommendedLoadout(data,game,proposal(game,m,{mode:'stones',stoneUids:['ms:1','ms:2','ms:4',null,null]})),/容量/);
});
