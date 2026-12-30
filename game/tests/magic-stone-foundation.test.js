import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { magicStoneCatalog, buildMagicStoneCatalog, magicStoneCapacity, nextMagicStoneCapacityLevel, loadMagicStoneSkillGuards } from '../js/magic-stone-catalog.js';
import { magicStoneGuard, isKnownMagicStoneSkill } from '../js/magic-stone-skill-guards.js';
import {magicStoneBattleLoadouts} from '../js/magic-stone-combat.js';
import {returnRetiredLures, expeditionMagicStoneSnapshot, emptyMagicStoneState, magicStoneProgressStar, magicStoneInventoryView, validateMagicStoneLoadout,
  assertMagicStoneState, readMagicStoneState, MAGIC_STONE_TOWN_TX } from '../js/magic-stone-state.js';
import { createMagicStoneRecipeCatalog, planMagicStoneCommand, quoteMagicStoneCraft,
  previewMagicStoneChange } from '../js/magic-stone-transactions.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';

const docs=new URL('../../docs/design/equipment-magic-stones-20261229/',import.meta.url);
const design=JSON.parse(readFileSync(new URL('stone-integration-b4/integration.json',docs),'utf8'));
const master=JSON.parse(readFileSync(new URL('magic-stone-candidate.json',docs),'utf8'));
const patch=JSON.parse(readFileSync(new URL('status-stones.json',docs),'utf8'));
const id=(g,e,r='low')=>`gem_${g}_${e}_${r}`;
const fire=id('blade','elem_fire'),ice=id('blade','elem_ice'),mp=id('all','support_mp'),heal=id('all','support_heal'),
  dragon=id('blade','race_dragon');
const material='ms_core_low',alt='ms_imprint_element_fire';
const recipes=createMagicStoneRecipeCatalog([fire,ice,mp,heal,dragon,id('blade','elem_fire','high')].map(itemId=>({
  itemId,gold:500,options:[[{id:material,qty:2}],[{id:alt,qty:3}]]
})),{complete:false});
const baseGame=()=>({gold:10000,party:[
  {id:'m1',name:'m1',lv:20,equip:{weapon:{uid:1,id:'sword'}}}, {id:'m2',name:'m2',lv:20,equip:{weapon:{uid:2,id:'sword'}}}],
  storage:{gear:[{uid:3,id:'axe'},{uid:4,id:'sword'}],materials:{[material]:100,[alt]:100}},
  magicStoneV1:emptyMagicStoneState()});
const context=(star=12,knownRaces=new Set(['dragon']))=>({
  star,knownRaces,recipes,weaponGroup:m=>magicStoneCatalog.weaponGroup(m.equip.weapon?.id),
  // Pure test adapter. Separate real adapter test covers the game methods.
  swapWeapon:(g,m,uid)=>{
    const prev=m.equip.weapon;
    if(uid===null)m.equip.weapon=null;
    else {
      const index=g.storage.gear.findIndex(w=>w.uid===uid);
      if(index<0)throw Error('所持品にその装備がない');
      m.equip.weapon=g.storage.gear.splice(index,1)[0];
    }
    if(prev)g.storage.gear.push(prev);
  },
  changeJob:(g,m,job)=>{m.job=job;m.equip.weapon={uid:3,id:'axe'};g.storage.gear=g.storage.gear.filter(x=>x.uid!==3);}
});
function cmd(g,type,fields={},requestId='req:'+String(readMagicStoneState(g).revision+1)) {
  return {type,...fields,requestId,expectedRevision:readMagicStoneState(g).revision};
}
const craft=(g,itemId,qty=1,ctx=context())=>planMagicStoneCommand(g,ctx,cmd(g,'craft',{itemId,recipeIndex:0,qty})).nextGame;
const equip=(g,uid,memberId='m1',slotIndex=0,ctx=context())=>planMagicStoneCommand(g,ctx,cmd(g,'equip',{uid,memberId,slotIndex})).nextGame;

test('status revision; 738 IDs, ranks, groups, immutable values',()=>{
  const live=magicStoneCatalog.listEffects();
  const revision=JSON.parse(readFileSync(new URL('../magic-stone-production-20261229/stone-revision.json',docs),'utf8'));
  const expected=structuredClone(master.effects.filter(e=>e.exclusive!=='proc'&&e.id!=='taunt'));
  for(const e of expected){
    if(revision.values[e.id])e.values=revision.values[e.id];
    if(e.exclusive==='element'){
      e.values=revision.weaponConversion;
      e.fixed_physical=revision.fixedPhysicalConversion;
      e.fixed_magic_bonus=revision.fixedMagicBonus;
    }
    if(e.id==='pursuit_lock')e.effect=revision.lockEffect;
  }
  assert.deepEqual(live.filter(e=>e.exclusive!=='proc'),[...expected,revision.aim]);
  assert.equal(magicStoneCatalog.effect('taunt'),null);
  assert.equal(live.filter(e=>e.exclusive==='proc').length,19);
  for(const e of live.filter(e=>e.exclusive==='proc')){
    assert.deepEqual(e.values,patch.rates[e.target]);
    assert.ok(patch.unlock[e.unlock_star].includes(e.target));
  }
  assert.equal(magicStoneCatalog.listEffects().length,66);
  const items=magicStoneCatalog.listItems();
  assert.equal(items.length,738);assert.equal(new Set(items.map(x=>x.itemId)).size,738);
  assert.equal(items.filter(x=>x.group==='all').length,63);
  assert.equal(items.filter(x=>x.group!=='all').length,675);
  for(const item of items) {
    const effect=live.find(e=>e.id===item.effectId),rank=master.ranks.find(r=>r.id===item.rank);
    assert.equal(item.value,effect.values[rank.cost-1]);
    assert.equal(item.unlockStar,Math.max(rank.min_star,effect.unlock_star));
    assert.equal(item.itemId,id(item.group,item.effectId,item.rank));
    assert.ok(Object.isFrozen(item));
  }
  for(const [g,spec] of Object.entries(master.group_map))for(const kind of spec.weapons)assert.equal(magicStoneCatalog.weaponGroup(kind),g);
  assert.equal(magicStoneCatalog.weaponGroup(null),null);
  const corrupted=structuredClone(magicStoneCatalog.master);corrupted.effects[0].id=corrupted.effects[1].id;
  assert.throws(()=>buildMagicStoneCatalog(corrupted),/不正/);
});
test('all 850x66 guards + NORMAL preserve B4 and new direct attack restrictions; unknown fails closed',async()=>{
  assert.equal((await loadMagicStoneSkillGuards()).magicStoneGuard,magicStoneGuard);
  const [header,...lines]=readFileSync(new URL('stone-integration-b4/skill-guard.tsv',docs),'utf8').trimEnd().split(/\r?\n/);
  const effects=header.split('\t')[1].split('|');
  assert.equal(lines.length,851);assert.equal(effects.length,63);
  let passives=0,normal=0,active=0,ultimate=0;
  for(const line of lines){
    const [skill,codes]=line.split('\t');assert.ok(isKnownMagicStoneSkill(skill));
    for(const added of Object.keys(patch.add)){
      const mode=magicStoneGuard(skill,'proc_'+added);
      const old=magicStoneGuard(skill,'proc_poison');
      assert.equal(mode,old==='T0'?'T':old,skill);
    }
    const aim=magicStoneGuard(skill,'atk_hit');
    const candidate=magicStoneGuard(skill,'race_beast')==='R'&&magicStoneGuard(skill,'atk_magic')!=='B';
    assert.equal(aim,candidate?'HIT':skill.includes('-P')?'P':'N',skill);
    const [isPassive,isUltimate,isActive]=['-P','-U','-A'].map(x=>skill.includes(x));
    passives+=Number(isPassive);ultimate+=Number(isUltimate);active+=Number(isActive);normal+=Number(skill==='NORMAL');
    for(const [column,effect] of effects.entries()){
      if(effect==='taunt'){assert.equal(magicStoneGuard(skill,effect),'N');continue;}
      const expected=design.modeDecode[codes[column]];
      const changed = skill==='V2-druid-A09' && effect==='proc_fear' ? 'T'
        : ['V2-pirate-A04','V2-druid-A09'].includes(skill) && effect==='status_rate' ? 'N' : expected;
      assert.equal(magicStoneGuard(skill,effect),changed,skill+':'+effect);
      if(isPassive)assert.equal(expected,'P');
    }
  }
  assert.deepEqual([passives,ultimate,active,normal],[339,50,461,1]);
  for(const correction of design.B2Corrections)if(correction.effect_id!=='taunt'){
    const {skill_id:id,effect_id:effect,after}=correction;
    const changed=id==='V2-druid-A09'&&effect==='proc_fear'?'T'
      : ['V2-pirate-A04','V2-druid-A09'].includes(id)&&effect==='status_rate'?'N':after;
    assert.equal(magicStoneGuard(id,effect),changed,id+':'+effect);
  }
  assert.equal(magicStoneGuard('__proto__','elem_fire'),'N');
  assert.equal(magicStoneGuard('NORMAL','unknown'),'N');
});
test('main progression: entries, seen main nodes, no hidden/sub/pending/locked region or equipment boost',()=>{
  const data={worldRoutes:{stones:[{id:'s1',region:1,entries:['a']},{id:'s2',region:2,entries:['d']}],
    nodes:[{key:'a',region:1,rank:1},{key:'b',region:1,rank:5},{key:'c',region:1,rank:12},
      {key:'d',region:2,rank:9},{key:'e',region:1,rank:11,pending:true},{key:'f',region:1,rank:8}]},
    worldDiscovery:{kindByKey:{a:'main',b:'main',c:'hidden',d:'main',e:'main',f:'sub'}}};
  const game={party:[{lv:120,equip:{weapon:{star:12,quality:3}}}],worldJourney:{stones:['s1'],seen:['c','d','e','f']},cleared:{c:20}};
  assert.equal(magicStoneProgressStar(data,game),1);
  game.worldJourney.seen.push('b');assert.equal(magicStoneProgressStar(data,game),5);
  game.worldJourney.stones.push('s2');assert.equal(magicStoneProgressStar(data,game),9);
  assert.equal(magicStoneCapacity(120),5);
});
test('all items x personal level boundary x weapon groups, irrespective of progression or race knowledge',()=>{
  const levels=[1,19,20,39,40,79,80,119,120];
  assert.deepEqual(levels.map(magicStoneCapacity),[1,1,2,2,3,3,4,4,5]);
  assert.deepEqual(levels.map(nextMagicStoneCapacityLevel),[20,20,40,40,80,80,120,120,null]);
  for(const item of magicStoneCatalog.listItems())for(const level of levels)for(const group of [...Object.keys(master.group_map),null]){
    const valid=item.cost<=magicStoneCapacity(level)&&(item.group==='all'||item.group===group);
    const loadout=[{uid:'ms:1',itemId:item.itemId,slotIndex:4}];
    if(valid)assert.equal(validateMagicStoneLoadout(loadout,{level,group}).used,item.cost);
    else assert.throws(()=>validateMagicStoneLoadout(loadout,{level,group}));
  }
});
test('craft quote, fixture recipes, alt option, currency, no mixed recipes, positive safe quantity, no auto-equip',()=>{
  const g=baseGame(),ctx=context();
  assert.throws(()=>quoteMagicStoneCraft(g,{...ctx,recipes:null},{itemId:fire,recipeIndex:0,qty:1}),/まだ解禁/);
  assert.throws(()=>createMagicStoneRecipeCatalog([{itemId:fire,gold:500,options:[[{id:material,qty:2}]]}]),/738/);
  const before=structuredClone(g);
  const quote=quoteMagicStoneCraft(g,ctx,{itemId:fire,recipeIndex:1,qty:2});
  assert.deepEqual([quote.gold,quote.materials[0].id,quote.materials[0].qty],[1000,alt,6]);
  const result=planMagicStoneCommand(g,ctx,cmd(g,'craft',{itemId:fire,recipeIndex:1,qty:2}));
  assert.deepEqual(g,before);assert.equal(result.nextGame.gold,9000);
  assert.equal(result.nextGame.storage.materials[alt],94);assert.equal(result.nextGame.storage.materials[material],100);
  assert.deepEqual(result.result.uids,['ms:1','ms:2']);assert.ok(result.nextGame.magicStoneV1.instances.every(s=>s.ownerMemberId===null));
  for(const qty of [0,-1,1.5,Number.MAX_SAFE_INTEGER])assert.throws(()=>quoteMagicStoneCraft(g,ctx,{itemId:fire,recipeIndex:0,qty}));
  assert.throws(()=>quoteMagicStoneCraft(g,ctx,{itemId:fire,recipeIndex:2,qty:1}));
  const poor={...g,gold:499},low=structuredClone(g);low.storage.materials[material]=1;low.storage.materials[alt]=100;
  for(const x of [poor,low])assert.throws(()=>planMagicStoneCommand(x,ctx,cmd(x,'craft',{itemId:fire,recipeIndex:0,qty:1})),/足りません/);
  assert.doesNotThrow(()=>craft(g,dragon,1,context(1,new Set())));
});
test('uid ownership, duplicate effect/rank/exclusivity, slot/cap, rank and group, free transfer',()=>{
  let g=craft(baseGame(),fire,2);g=craft(g,ice);g=craft(g,mp);g=craft(g,heal);
  g=equip(g,'ms:1');g=equip(g,'ms:4','m1',1);
  assert.throws(()=>equip(g,'ms:2','m1',2),/重複装着/);
  assert.throws(()=>equip(g,'ms:3','m1',2),/排他/);
  assert.throws(()=>equip(g,'ms:5','m1',1),/枠が重複/);
  assert.throws(()=>equip(g,'ms:5','m1',2,context(1)),/容量/);
  assert.throws(()=>equip(g,'ms:1','m2',0),/すでに/);
  const gold=g.gold;
  g=planMagicStoneCommand(g,context(),cmd(g,'transfer',{uid:'ms:1',from:'m1',to:'m2',slotIndex:0})).nextGame;
  assert.equal(g.gold,gold);assert.equal(g.magicStoneV1.instances[0].ownerMemberId,'m2');
  const view=magicStoneInventoryView(g).rows.find(r=>r.itemId===fire);
  assert.equal(view.loose,1);assert.equal(view.equipped.length,1);
  assert.throws(()=>planMagicStoneCommand(g,context(),cmd(g,'transfer',{uid:'ms:1',from:'m1',to:'m2',slotIndex:2})));
  g=planMagicStoneCommand(g,context(),cmd(g,'unequip',{uid:'ms:1'})).nextGame;
  assert.equal(g.magicStoneV1.instances[0].ownerMemberId,null);
  assert.equal(magicStoneInventoryView(g).rows.find(r=>r.itemId===fire).loose,2);
  const high=craft(baseGame(),id('blade','elem_fire','high'));
  assert.throws(()=>equip(high,'ms:1','m1',0,context(8)),/容量/);
  high.party[0].lv=40;
  assert.equal(equip(high,'ms:1','m1',4,context(1)).magicStoneV1.instances[0].slotIndex,4);
  const other=structuredClone(g);other.party[0].equip.weapon={uid:3,id:'axe'};
  assert.throws(()=>equip(other,'ms:1'),/グループ/);
});
test('swap preview is non-mutating, exact confirmation required, same-group/common retained, bare hand and job change',()=>{
  let g=craft(baseGame(),fire);g=craft(g,mp);g=equip(g,'ms:1');g=equip(g,'ms:2','m1',1);
  const before=structuredClone(g),ctx=context();
  const preview=previewMagicStoneChange(g,ctx,{type:'swapWeapon',memberId:'m1',weaponUid:3});
  assert.deepEqual(preview.returnUids,['ms:1']);assert.deepEqual(g,before);
  assert.throws(()=>planMagicStoneCommand(g,ctx,cmd(g,'swapWeapon',{memberId:'m1',weaponUid:3,confirmedReturnUids:[]})),/返却内容/);
  const switched=planMagicStoneCommand(g,ctx,cmd(g,'swapWeapon',{memberId:'m1',weaponUid:3,confirmedReturnUids:['ms:1']})).nextGame;
  assert.equal(switched.magicStoneV1.instances[0].ownerMemberId,null);
  assert.equal(switched.magicStoneV1.instances[1].ownerMemberId,'m1');
  assert.deepEqual(g,before);
  const same=planMagicStoneCommand(g,ctx,cmd(g,'swapWeapon',{memberId:'m1',weaponUid:4,confirmedReturnUids:[]})).nextGame;
  assert.equal(same.magicStoneV1.instances[0].ownerMemberId,'m1');
  const bare=planMagicStoneCommand(g,ctx,cmd(g,'swapWeapon',{memberId:'m1',weaponUid:null,confirmedReturnUids:['ms:1']})).nextGame;
  assert.equal(bare.party[0].equip.weapon,null);assert.equal(bare.magicStoneV1.instances[1].ownerMemberId,'m1');
  const job=planMagicStoneCommand(g,ctx,cmd(g,'changeJob',{memberId:'m1',jobId:'new',confirmedReturnUids:['ms:1']})).nextGame;
  assert.equal(job.party[0].job,'new');assert.equal(job.magicStoneV1.instances[0].ownerMemberId,null);
});
class MemoryStorage {
  m=new Map(); fail=false;
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){if(this.fail)throw Error('storage full');this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
const reopen=storage=>new GameSession({storage,now:()=>123});
function execute(session,command,ctx=context()) {
  return session.transactTown(g=>{
    const {nextGame,result}=planMagicStoneCommand(g,ctx,command);
    if(nextGame!==g)Object.assign(g,nextGame);
    return result;
  },MAGIC_STONE_TOWN_TX);
}
test('real GameSession: atomic save failure, retry and replay across reload, stale revision, no duplicate uid / payment',()=>{
  const storage=new MemoryStorage(),s=reopen(storage);assert.ok(s.startNew(baseGame()));
  const c=cmd(s.game,'craft',{itemId:fire,recipeIndex:0,qty:2},'craft:1');
  const raw=storage.getItem(SAVE_KEY);storage.fail=true;
  assert.throws(()=>execute(s,c),/保存/);assert.equal(storage.getItem(SAVE_KEY),raw);assert.equal(s.game.gold,10000);
  storage.fail=false;const result=execute(s,c);assert.deepEqual(result.uids,['ms:1','ms:2']);
  const again=reopen(storage);assert.deepEqual(execute(again,c),result);assert.equal(again.game.gold,9000);
  assert.equal(again.game.magicStoneV1.nextUid,3);assert.equal(again.game.magicStoneV1.instances.length,2);
  assert.throws(()=>execute(again,{...c,qty:1}),/取引ID/);
  assert.throws(()=>execute(again,{...c,requestId:'craft:2'}),/在庫が変わ/);
  execute(again,cmd(again.game,'equip',{memberId:'m1',uid:'ms:2',slotIndex:0}));
  assert.throws(()=>execute(s,cmd(s.game,'equip',{memberId:'m1',uid:'ms:1',slotIndex:0})),/別の画面/);
});
test('real GameSession: old town mutation blocked, expedition snapshot preserved on reload/wipe; no craft in run',()=>{
  const mem=new MemoryStorage(),s=reopen(mem);s.startNew(baseGame());
  execute(s,cmd(s.game,'craft',{itemId:fire,recipeIndex:0,qty:1}));
  execute(s,cmd(s.game,'equip',{memberId:'m1',uid:'ms:1',slotIndex:0}));
  const raw=mem.getItem(SAVE_KEY);
  assert.throws(()=>s.transactTown(g=>{g.party[0].equip.weapon={uid:3,id:'axe'};}),/返却内容/);
  assert.throws(()=>s.update(g=>{g.magicStoneV1.instances=[];}),/専用の町取引/);
  assert.equal(mem.getItem(SAVE_KEY),raw);
  s.enterDungeon({dungeonId:'site',worldVersion:2},()=>{});
  assert.equal(s.run.expeditionStoneSnapshot.members[0].stones[0].itemId,fire);
  const frozen=structuredClone(s.run.expeditionStoneSnapshot);
  assert.throws(()=>execute(s,cmd(s.game,'unequip',{uid:'ms:1'})),/遠征中/);
  assert.throws(()=>s.updateRun((r,g)=>{g.magicStoneV1.instances[0].ownerMemberId=null;}),/保存/);
  const again=reopen(mem);assert.equal(again.loadStatus,'ok');assert.deepEqual(again.run.expeditionStoneSnapshot,frozen);
  again.wipe();assert.equal(again.game.magicStoneV1.instances[0].ownerMemberId,'m1');
  assert.equal(again.run,null);assert.equal(reopen(mem).game.magicStoneV1.nextUid,2);
});
test('corruption, future schema, unknown item quarantine, old v5 omitted state untouched',()=>{
  const unknown=baseGame();unknown.magicStoneV1.instances.push({uid:'ms:1',itemId:'gem_future_foo_low',ownerMemberId:null,slotIndex:null});unknown.magicStoneV1.nextUid=2;
  assert.equal(magicStoneInventoryView(unknown).quarantined.length,1);
  assert.throws(()=>equip(unknown,'ms:1'),/未対応/);assert.equal(unknown.magicStoneV1.instances.length,1);
  const bad=structuredClone(unknown);bad.magicStoneV1.instances.push({...bad.magicStoneV1.instances[0]});
  assert.throws(()=>assertMagicStoneState(bad),/識別情報/);
  const storage=new MemoryStorage(),s=reopen(storage);s.startNew(unknown);
  const data=JSON.parse(storage.getItem(SAVE_KEY));data.game.magicStoneV1.schemaVersion=2;
  const raw=JSON.stringify(data);storage.setItem(SAVE_KEY,raw);
  const broken=reopen(storage);assert.equal(broken.loadStatus,'broken');assert.equal(storage.getItem(SAVE_KEY),raw);
  const legacy=baseGame();delete legacy.magicStoneV1;const fresh=new MemoryStorage(),old=reopen(fresh);
  old.startNew(legacy);assert.equal(Object.hasOwn(reopen(fresh).game,'magicStoneV1'),false);
});

test('retired lure keeps an old expedition readable and returns to town as an unequipped taunt stone once',()=>{
  const mem=new MemoryStorage(),s=reopen(mem);
  const game=baseGame();
  game.magicStoneV1.nextUid=3;
  game.magicStoneV1.instances=[
    {uid:'ms:1',itemId:'gem_all_taunt_mid',ownerMemberId:'m1',slotIndex:1},
    {uid:'ms:2',itemId:'gem_blade_proc_poison_low',ownerMemberId:'m1',slotIndex:0}
  ];
  s.startNew(game);
  s.enterDungeon({dungeonId:'site',worldVersion:2},()=>{});
  const resumed=reopen(mem);
  assert.equal(resumed.loadStatus,'ok');
  const snapshot=resumed.run.expeditionStoneSnapshot;
  assert.deepEqual(snapshot.members[0].stones[1],{uid:'ms:1',itemId:'gem_all_taunt_mid',effectId:'taunt',rank:'mid',group:'all',slotIndex:1});
  assert.equal(magicStoneBattleLoadouts(resumed.game,snapshot,{star:5,groupFor:()=>'blade'})?.length,1);
  resumed.wipe();
  returnRetiredLures(resumed.game,()=> 'sword');
  returnRetiredLures(resumed.game,()=> 'axe');
  assert.deepEqual(resumed.game.magicStoneV1.instances[0],{uid:'ms:1',itemId:'gem_blade_proc_taunt_mid',ownerMemberId:null,slotIndex:null});
  assert.equal(expeditionMagicStoneSnapshot(resumed.game).members[0].stones.length,1);
});

test('old fear timing no longer detaches or gates the same owned stone',()=>{
  let g=baseGame();
  g.magicStoneV1.nextUid=2;
  const itemId='gem_blade_proc_fear_low';
  g.magicStoneV1.instances=[{uid:'ms:1',itemId,ownerMemberId:'m1',slotIndex:0}];
  const snap=expeditionMagicStoneSnapshot(g);
  for(const star of [1,3,4,12]){
    assert.equal(magicStoneBattleLoadouts(g,snap,{star,groupFor:()=>'blade'})?.length,1);
  }
  g=planMagicStoneCommand(g,context(1),cmd(g,'unequip',{uid:'ms:1'})).nextGame;
  assert.equal(equip(g,'ms:1','m1',4,context(1)).magicStoneV1.instances[0].ownerMemberId,'m1');
});

test('personal capacity fifth slot, progression-independent rank/race, distinct member levels and transfer',()=>{
  let g=baseGame();g.party[0].lv=120;g.party[1].lv=19;
  const items=['gem_all_atk_normal_low','gem_all_atk_crit_low','gem_all_phys_slash_low','gem_all_support_mp_low','gem_all_support_heal_low'];
  g.magicStoneV1.nextUid=items.length+1;
  g.magicStoneV1.instances=items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:null,slotIndex:null}));
  assert.throws(()=>equip(g,'ms:1','m1',5,context(12)),/枠/);
  for(let i=0;i<5;i++)g=equip(g,'ms:'+(i+1),'m1',i,context(1,new Set()));
  assert.equal(g.magicStoneV1.instances.filter(s=>s.ownerMemberId==='m1').length,5);
  g=planMagicStoneCommand(g,context(1,new Set()),cmd(g,'transfer',{uid:'ms:1',from:'m1',to:'m2',slotIndex:4})).nextGame;
  assert.equal(g.magicStoneV1.instances[0].ownerMemberId,'m2');
  const before=structuredClone(g);
  assert.throws(()=>planMagicStoneCommand(g,context(1),cmd(g,'transfer',{uid:'ms:2',from:'m1',to:'m2',slotIndex:0})),/容量/);
  assert.deepEqual(g,before);
  g.party[1].lv=20;
  assert.equal(planMagicStoneCommand(g,context(1),cmd(g,'transfer',{uid:'ms:2',from:'m1',to:'m2',slotIndex:0})).nextGame.magicStoneV1.instances[1].ownerMemberId,'m2');

  const loadout=(items)=>items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,slotIndex:i}));
  const high='gem_blade_race_divine_beast_high',mid='gem_all_support_mp_mid',otherHigh='gem_all_support_heal_high';
  assert.throws(()=>validateMagicStoneLoadout(loadout([high]),{level:39,group:'blade'}),/容量/);
  assert.equal(validateMagicStoneLoadout(loadout([high]),{level:40,group:'blade'}).used,3);
  assert.equal(validateMagicStoneLoadout(loadout([mid,'gem_all_support_heal_mid']),{level:80,group:'blade'}).used,4);
  assert.equal(validateMagicStoneLoadout(loadout([high,mid]),{level:120,group:'blade'}).used,5);
  assert.throws(()=>validateMagicStoneLoadout(loadout([high,otherHigh]),{level:120,group:'blade'}),/容量/);
});

test('existing over-capacity town save is retained exactly; departure blocks until manually repaired',()=>{
  const g=baseGame();g.party[0].lv=19;
  g.magicStoneV1.nextUid=3;g.magicStoneV1.instances=[{uid:'ms:1',itemId:fire,ownerMemberId:'m1',slotIndex:0},{uid:'ms:2',itemId:mp,ownerMemberId:'m1',slotIndex:1}];
  const mem=new MemoryStorage(),session=reopen(mem);
  assert.ok(session.startNew(g));const before=structuredClone(session.game),raw=mem.getItem(SAVE_KEY);
  assert.throws(()=>session.enterDungeon({dungeonId:'site'},()=>{}),/m1.*魔石容量.*2\/1/);
  assert.equal(session.run,null);assert.deepEqual(session.game,before);assert.equal(mem.getItem(SAVE_KEY),raw);
  const re=reopen(mem);assert.deepEqual(re.game.magicStoneV1,before.magicStoneV1);
  // The command applies the repair explicitly; no UID or count is lost.
  re.transactTown(game=>Object.assign(game,planMagicStoneCommand(game,context(),cmd(game,'unequip',{uid:'ms:2'})).nextGame),MAGIC_STONE_TOWN_TX);
  assert.equal(re.game.magicStoneV1.instances[1].ownerMemberId,null);assert.equal(re.game.magicStoneV1.instances.length,2);
  re.enterDungeon({dungeonId:'site'},()=>{});assert.equal(re.run.expeditionStoneSnapshot.capacityRules,'personal-level-v1');
});

test('legacy already-departed over-capacity snapshot remains playable; later Lv changes do not change identity',()=>{
  const g=baseGame();g.magicStoneV1.nextUid=3;
  g.magicStoneV1.instances=[{uid:'ms:1',itemId:fire,ownerMemberId:'m1',slotIndex:0},{uid:'ms:2',itemId:mp,ownerMemberId:'m1',slotIndex:1}];
  const mem=new MemoryStorage(),session=reopen(mem);assert.ok(session.startNew(g));
  session.enterDungeon({dungeonId:'site'},()=>{});
  const old=JSON.parse(mem.getItem(SAVE_KEY));
  delete old.run.expeditionStoneSnapshot.capacityRules;old.run.snapshot.party[0].lv=19;old.game.party[0].lv=19;
  mem.setItem(SAVE_KEY,JSON.stringify(old));
  const resumed=reopen(mem);assert.equal(resumed.loadStatus,'ok');
  assert.equal(magicStoneBattleLoadouts(resumed.game,resumed.run.expeditionStoneSnapshot,{groupFor:()=>'blade'})?.length,1);
  resumed.game.party[0].lv=20;
  assert.equal(magicStoneBattleLoadouts(resumed.game,resumed.run.expeditionStoneSnapshot,{groupFor:()=>'blade'})?.length,1);
  resumed.wipe();
  assert.equal(resumed.game.magicStoneV1.instances.length,2);
  assert.equal(resumed.game.magicStoneV1.instances[1].ownerMemberId,'m1');
});
