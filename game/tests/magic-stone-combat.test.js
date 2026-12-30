import test from 'node:test';
import assert from 'node:assert/strict';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { emptyMagicStoneState, expeditionMagicStoneSnapshot } from '../js/magic-stone-state.js';
import { magicStoneBattleLoadouts, startMagicStoneRoot, magicStoneDirectRoot, convertMagicStoneParts,
  stoneAccuracy, recordStoneLock, stoneComponentBonus, stonePenetration, stoneCritical, stoneLimitedDamage } from '../js/magic-stone-combat.js';

const stone=id=>{const item=magicStoneCatalog.item(id);assert.ok(item,id);return item;};
const fire=stone('gem_blade_elem_fire_high');
const root=(id,...stones)=>({originSkillId:id,stones});
const approx=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`);
const total=plan=>[...plan.shares.values()].reduce((a,b)=>a+b,0);
const convert=(r,fields={})=>convertMagicStoneParts(r,{elements:['slash'],base:'weapon',kind:'phys',...fields});

test('C12, C8 and C50 conserve shares, including overlapping authored and weapon attributes',()=>{
  // C12 and C8 are stable guard identifiers. The catalog supplies the rates.
  const rates={low:[.20,.13,.05],mid:[.40,.27,.11],high:[.60,.40,.17]};
  const items=magicStoneCatalog.listItems().filter(x=>x.exclusive==='element');
  assert.equal(items.length,8*5*3);
  for(const item of items){
    const [weapon,physical,magic]=rates[item.rank], el=item.target;
    for(const [id,rate] of [['NORMAL',weapon],['V2-berserker-A04',weapon],['V2-warrior-A01',physical]]){
      const plan=convert(root(id,item));
      approx(plan.shares.get('slash'),1-rate);
      approx(plan.shares.get(el),rate);
      approx(total(plan),1);
    }
    const mixed=convert(root('V2-dragoon-U01',item),{fixedElements:['slash'],
      elementShares:new Map([['slash',.75],['pierce',.25]]),elements:['slash','pierce']});
    approx(mixed.shares.get(el),weapon/2);
    approx(mixed.shares.get('slash'),.5+.25*(1-weapon));
    approx(mixed.shares.get('pierce'),.25*(1-weapon));
    approx(total(mixed),1);
    approx(item.fixedMagicBonus/100,magic);
  }
  for(const rank of ['low','mid','high']){
    const item=stone('gem_blade_elem_fire_'+rank);
    const untyped=convert(root('NORMAL',item),{elements:['none']});
    approx(untyped.shares.get('fire'),item.value/100);approx(total(untyped),1);
  }
});
test('temporary enchant, fixed magic, MX, passive/unknown and other-hand conversion exclusions',()=>{
  for(const flags of [{temporary:true},{legacyElement:true},{offhand:true}])
    assert.equal(convert(root('NORMAL',fire),flags).converted,false);
  for(const id of ['V2-warrior-P01','unknown','V2-astrologer-A01'])
    assert.equal(convert(root(id,fire)).converted,false);
  const matching=convert(root('V2-black_mage-A01',fire),{base:'mag',kind:'mag',elements:['fire']});
  assert.equal(matching.converted,false);approx(matching.matching.rate,.17);
  assert.equal(convert(root('V2-black_mage-A01',fire),{base:'mag',kind:'mag',elements:['ice']}).matching,null);
  const mx=root('V2-alchemist-A02',stone('gem_blade_elem_wind_high'));
  assert.equal(convert(mx,{base:'mag',kind:'mag',elements:['wind']}).matching,null);
  approx(convert(mx,{base:'mag',kind:'mag',elements:['wind'],actualMixed:true}).matching.rate,.17);
});
test('physical/race/type/weak bonuses select real component and raw weakness; three caps and zero',()=>{
  const r=root('NORMAL',stone('gem_all_phys_slash_high'),stone('gem_blade_race_dragon_high'),
    stone('gem_all_atk_normal_high'),stone('gem_all_atk_weak_high'));
  const component={el:'slash',enemyTypes:['dragon','beast'],weak:true,base:'weapon',kind:'phys',selectedNormal:true};
  // Deliberately illegal over-cap configuration to prove the defensive limit.
  approx(stoneComponentBonus(r,{},component),.35);
  approx(stoneComponentBonus(r,{}, {...component,el:'fire',enemyTypes:[],weak:false}),.18);
  approx(stoneComponentBonus(r,{}, {...component,el:'fire',enemyTypes:[],weak:false,selectedNormal:false}),0);
  const p=root('NORMAL',stone('gem_all_atk_def_pierce_high'),stone('gem_all_atk_res_pierce_high'),stone('gem_all_atk_crit_high'));
  approx(stonePenetration(p,true,.6),.7);approx(stonePenetration(p,false,.85),.9);
  approx(stonePenetration(p,true,.8),.8);approx(stoneCritical(p,true,2.9),3);approx(stoneCritical(p,false,1),1);
  approx(stoneLimitedDamage(200,1000),300);approx(stoneLimitedDamage(200,250),250);approx(stoneLimitedDamage(0,1000),0);
});
test('departure ledger equality, personal level, group, ownership, immutable root and explicit direct packet',()=>{
  const game={party:[{id:'m1',lv:1,equip:{weapon:{id:'sword',uid:1}}}],magicStoneV1:emptyMagicStoneState()};
  game.magicStoneV1={...game.magicStoneV1,nextUid:2,instances:[{uid:'ms:1',itemId:'gem_blade_elem_fire_low',ownerMemberId:'m1',slotIndex:0}]};
  const snapshot=expeditionMagicStoneSnapshot(game);
  const context={star:1,groupFor:()=> 'blade',knownRaces:new Set()};
  const rows=magicStoneBattleLoadouts(game,snapshot,context);assert.ok(rows);
  assert.equal(magicStoneBattleLoadouts(game,null,context),null);
  assert.equal(magicStoneBattleLoadouts(game,snapshot,{...context,groupFor:()=> 'reach'}),null);
  const tampered=structuredClone(snapshot);tampered.members[0].stones[0].itemId='gem_blade_elem_fire_high';
  assert.equal(magicStoneBattleLoadouts(game,tampered,context),null);
  const b={actionClock:31,magicStoneLoadouts:rows,enemies:[{magicStoneTargetId:'enemy:1',statuses:{burn:{turns:2}}}],voluntaryActor:0};
  const m=game.party[0];b.magicStoneRoot=startMagicStoneRoot(b,m,0,null,1,0,{normal:true});
  assert.equal(b.magicStoneRoot.primaryTargetId,'enemy:1');
  assert.deepEqual(b.magicStoneRoot.startStatusesByTarget,{'enemy:1':['burn']});
  const opts={primary:true,selectedNormal:true};
  assert.ok(magicStoneDirectRoot(b,m,0,null,opts));
  assert.equal(magicStoneDirectRoot(b,m,0,null,{selectedNormal:true}),null);
  assert.equal(magicStoneDirectRoot(b,m,0,null,{...opts,reaction:true}),null);
  assert.equal(magicStoneDirectRoot(b,m,1,null,opts),null);
  assert.equal(magicStoneDirectRoot(b,m,0,null,{primary:true}),null);
  snapshot.members[0].stones.length=0;assert.equal(b.magicStoneRoot.stonesSnapshot.length,1);
  const jump={id:'V2-dragoon-A02',level:3,elements:['pierce']};
  const first=startMagicStoneRoot(b,m,0,jump,.6,0);
  b.actionClock++;b.enemies[0].statuses={freeze:{turns:1}};
  const landed=startMagicStoneRoot(b,m,0,jump,.6,0,{landing:JSON.parse(JSON.stringify(first))});
  assert.equal(landed.rootId,first.rootId);assert.equal(landed.skillLv,3);assert.equal(landed.cm,.6);
  assert.deepEqual(landed.startStatusesByTarget,{'enemy:1':['freeze']});
});

test('照準 adds percentage points to eligible direct attacks only',()=>{
  for (const [grade,bonus] of [['low',.05],['mid',.11],['high',.18]]) {
    const item=stone('gem_all_atk_hit_'+grade);
    for(const [id,base,kind] of [['NORMAL','weapon','mag'],['V2-warrior-A01','weapon','phys'],
      ['V2-knight-A03','def','phys'],['V2-ninja-A06','dex','phys']])
      approx(stoneAccuracy(root(id,item),base,kind),bonus);
    for(const id of ['V2-black_mage-A01','V2-warrior-P01','unknown'])
      assert.equal(stoneAccuracy(root(id,item),'weapon','phys'),0);
    assert.equal(stoneAccuracy(root('V2-warrior-A01',item),'mag','mag'),0);
    assert.equal(stoneAccuracy(null,'weapon','phys'),0);
  }
});

test('封動 snapshots the individual target once, retains a successful break through next round only',()=>{
  const item=stone('gem_all_pursuit_lock_high'),m={id:'m'};
  const enemy={magicStoneTargetId:'A',hp:5,statuses:{}};
  const b={enemies:[enemy,{...enemy,magicStoneTargetId:'B',statuses:{}}],round:2,
    magicStoneLoadouts:[{memberId:m.id,stones:[{itemId:item.itemId}]}]};
  const snapshot=()=>({...startMagicStoneRoot(b,m,0,null,1,0,{normal:true}),stones:[item]});
  const bonus=(r,id='A')=>stoneComponentBonus(r,{}, {el:'slash',targetStableId:id,enemyTypes:[]});
  for(const id of ['sleep','freeze','paralysis','stun']){
    b.round=2;enemy.statuses={};delete enemy.stoneLockUntil;
    const before=snapshot();
    recordStoneLock(enemy,id,2);
    assert.equal(bonus(before),0);
    const follow=snapshot();
    assert.equal(bonus(follow),.27);
    assert.equal(bonus(follow,'B'),0);
    assert.deepEqual(follow.startStatusesByTarget.A,[]);
    b.round=3;
    assert.equal(bonus(snapshot()),.27);
    recordStoneLock(enemy,'charm',3);
    b.round=4;
    assert.equal(bonus(snapshot()),0);
    enemy.statuses={[id]:{turns:1}};
    assert.equal(bonus(snapshot()),.27);
    recordStoneLock(enemy,id,4);
    assert.equal(bonus(snapshot()),.27);
    enemy.statuses={};
    assert.equal(bonus(snapshot()),.27);
  }
});

test('一致強化は固有成分だけに上限を適用し、変換分と武器由来分を除く',()=>{
  const fields={elements:['slash','fire'],fixedElements:['fire']};
  const component={el:'fire',enemyTypes:['beast'],base:'weapon',kind:'phys'};
  const extra=(r,plan)=>plan.shares.get('fire')*stoneComponentBonus(r,plan,component);
  for(const [rank,bonus] of [['low',.05],['mid',.11],['high',.17]]){
    const item=stone('gem_blade_elem_fire_'+rank),r=root('V2-berserker-A06',item);
    const plan=convert(r,fields);
    approx(extra(r,plan),.5*bonus);
    approx(plan.shares.get('fire'),.5+.5*item.value/100);
    const other=convert(r,{elements:['slash','ice'],fixedElements:['ice']});
    approx(extra(r,other),0);
    for(const flag of ['temporary','legacyElement','offhand'])
      assert.equal(convert(r,{...fields,[flag]:true}).matching,null);
    const overlap=convert(r,{elements:['fire'],fixedElements:['fire'],elementShares:new Map([['fire',1]])});
    assert.equal(overlap.converted,false);
    approx(stoneComponentBonus(r,overlap,component),.5*bonus);
  }
  const three=root('V2-spellblade-A09',fire);
  approx(extra(three,convert(three,{elements:['slash','fire','ice','thunder'],
    fixedElements:['fire','ice','thunder'],basicShares:new Map([['slash',.5],['fire',1/6],['ice',1/6],['thunder',1/6]])})),.17/6);
  // Deliberate over-budget pair to exercise the component cap independently.
  const capped=root('V2-berserker-A06',fire,stone('gem_blade_race_beast_high'));
  approx(extra(capped,convert(capped,fields)),.5*.35+.3*.27);
  const magic=root('V2-black_mage-A01',fire);
  approx(stoneComponentBonus(magic,convert(magic,{base:'mag',kind:'mag',elements:['fire']}),component),.17);
});
