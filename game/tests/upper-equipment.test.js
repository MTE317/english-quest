import { selectAlchemyExpedition,applyAlchemyExpedition,alchemyApplies } from '../js/alchemy-v2.js';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../js/csv.js';
import { equipmentWeight } from '../js/equipment-weight.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { rushFixture } from '../verification/upper-equipment/fixture.mjs';
import { createNewGame,defaultPartySpecs,normalizeGame } from '../js/game-state.js';
import { equipmentPerformance,gearDef,canEquip } from '../js/character.js';
import { weaponHands } from '../js/dual-wield.js';
import { dropRefreshPool,dropRefreshBrandWeight,dropRefreshPreview,rollOrdinaryBattleGear } from '../js/drop-refresh.js';
import { brew,dismantle,enhance,enhanceQuote,enchant } from '../verification/legacy-adventure-v3/workshop.js';
import { stackSellPrice } from '../js/shop-selling.js';
import { manaPlan } from '../js/mana.js';
import { dropRefreshSiteInfo,equipmentCatalogRows } from '../js/ui/drop-refresh-catalog.js';
import { catalogEquipmentDetails } from '../js/ui/equipment-catalog-view.js';
import { seededRng } from './helpers.js';

const data=await loadLiveData({adventureV4:false});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const profile={introEquipmentTrial:true,cloakAccessoryTrial:true};
const preview=id=>dropRefreshPreview(data,data.equipment.get(id),profile);

test('★8〜12全420銘柄を実際に抽選し、固定効果・6枠・重量・持ち方・必要Lvと成長を照合',()=>{
  const game=fresh(), member=game.party[1];
  for(let star=8;star<=12;star++){
    const pool=dropRefreshPool(data,star);
    const ids=new Set();
    assert.equal(pool.length,16+9+3+1+4);
    for(const leaf of pool){
      const weights=leaf.defs.map(d=>dropRefreshBrandWeight(data,d,data.dropRefreshRoleIdentityVersion));
      const total=weights.reduce((a,b)=>a+b);
      let from=0;
      for(const [i,def] of leaf.defs.entries()){
        const rolls=[0,(from+weights[i]/2)/total,.999];
        from+=weights[i];
        const [gear]=rollOrdinaryBattleGear(data,game,star,()=>rolls.shift()??.54,
          row=>Number(row===leaf),profile,1);
        assert.equal(gear.id,def.id);
        ids.add(gear.id);
        const actual=gearDef(data,gear);
        const row=data.introEquipmentTrial.rows.get(gear.id);
        assert.equal(gear.introEquipmentTrial,1);
        assert.equal(Object.keys(gear.affixes).length,6,gear.id);
        assert.deepEqual(actual.intrinsicEffects,row.fixed);
        for(const key of Object.keys(gear.affixes))assert.ok(!actual.excludedCommonIds.includes(key),gear.id);
        if(def.slot==='weapon')assert.equal(weaponHands(data,actual),row.hands);
        const lv=(star-1)*10;
        const slot=({shield:'offhand',accessory:'accessory1'})[def.slot]??def.slot;
        const equip=def.slot==='shield'?{weapon:member.equip.weapon}:{};
        assert.equal(canEquip(data,{...member,lv:lv-1,equip},slot,gear).ok,false);
        const equipped=canEquip(data,{...member,lv,equip},slot,gear);
        assert.equal(equipped.ok,true,gear.id);
        if(def.slot!=='shield')assert.equal(equipped.total,row.weight);
        const base=equipmentPerformance(data,member,preview(gear.id)).base;
        const max=equipmentPerformance(data,member,{...gear,enh:10}).base;
        assert.deepEqual(base,row.base,gear.id);
        assert.ok(Object.keys(base).every(k=>Number.isFinite(max[k])&&max[k]>=base[k]),gear.id);
        assert.ok(Object.keys(base).some(k=>max[k]>base[k]),gear.id);
      }
    }
    assert.equal(ids.size,84);
  }
});

test('町の公開上限は★12、★7防具は★8の現行定義との差と最低上昇保証、★12は最終差分を使う',()=>{
  const game=fresh();
  game.introEquipmentTrialMaxStar=7;
  normalizeGame(data,game);
  assert.equal(game.introEquipmentTrialMaxStar,12);
  const max=id=>equipmentPerformance(data,game.party[0],{...preview(id),dropRarityFill:1.2,enh:10}).base;
  assert.deepEqual(max('heavy_body_t14'),{def:88,res:44,hp:79,mp:0});
  assert.equal(max('sword_t24').weapon,1480);
  assert.equal(max('ring_t24').str,145);
  assert.deepEqual(dropRefreshPool(data,13),[]);
});

test('★8〜12の調合・再付与・強化・分解・売却、下級魔素の換算と図鑑',()=>{
  const game=fresh();
  game.gold=1e9;
  const staged={...data,worldRoutes:{...data.worldRoutes,nodes:[...data.worldRoutes.nodes]}};
  for(let star=8;star<=12;star++){
    const stock=game.storage.materials;
    const mana='mana_star_'+star, stone='enhancement_stone_star_'+star;
    assert.equal(stackSellPrice(data,'material',stone),3);
    const recipes=data.alchemyRecipes.filter(r=>alchemyApplies(data.items.get(r.result).alchemyV2,star));
    assert.equal(recipes.length,10);
    for(const recipe of recipes){
      const item=data.items.get(recipe.result);
      assert.ok(Number.isFinite(recipe.gold));
      stock[mana]=5;
      stock['essence_v2_fire_'+Math.min(5,Math.ceil(star/2))]=5;
      stock.enchant_powder=5;
      const before=game.items[item.id]??0;
      brew(data,game,recipe);
      assert.equal(game.items[item.id],before+Number(recipe.qty));
    }
    const rng=seededRng(star);
    const [gear]=rollOrdinaryBattleGear(data,game,star,rng,r=>Number(r.kind==='sword'),profile);
    // 直前の★で分解した石を別に保管し、この★だけで10段分の必要数を検証する。
    delete stock['enhancement_stone_star_'+(star-1)];
    stock[mana]=12;stock['mana_star_'+(star-1)]=5;stock[stone]=50;stock.enchant_powder=10;
    game.storage.gear.push(gear);
    for(let n=0;n<10;n++){
      assert.equal(enhanceQuote(data,game,gear).stone.id,stone);
      enhance(data,game,gear,rng);
    }
    assert.equal(gear.enh,10);
    assert.equal(stock[mana]??0,0);
    assert.equal(stock[stone]??0,0);
    if(gear.rarity!=='common')enchant(data,game,gear,null,rng);
    dismantle(data,game,gear);
    assert.ok(game.storage.materials[stone]>0);
    const id='site'+star;
    staged.worldRoutes.nodes.push({id,key:id,name:id,rank:star});
    assert.equal(game.storage.materials['mana_star_'+(star-1)],undefined);
    game.catalog={gear:[gear.id]};
    const row=equipmentCatalogRows(staged,game).find(r=>r.star===star);
    assert.equal(row.entries.length,84+({8:27,9:24,10:25,11:16,12:25}[star]??0));
    const details=catalogEquipmentDetails(staged,game,row.entries.find(e=>e.collected));
    assert.equal(details.variants[0].level,(star-1)*10);
  }
  assert.throws(()=>manaPlan(game.storage.materials,13,1),/等級/);
});

test('吹雪の双関で中ボス・ボスの既存報酬の後に追加抽選し、固有品と素材を保つ',()=>{
  const game=fresh();
  const {data:d,node,fight}=rushFixture(data);
  const rule=d.balance.loot_refresh.bossRushCommon[node.key];
  assert.deepEqual(dropRefreshSiteInfo(d,node.id).rush,rule);
  assert.equal(dropRefreshSiteInfo(d,node.id).ordinaryRange,undefined);
  for(const index of [0,1]){
    const bonus=index?5:3;
    for(let seed=1;seed<=12;seed++){
      node.key='other';
      const baseline=fight(game,seededRng(seed),index);
      node.key='50';
      const actual=fight(game,seededRng(seed),index);
      assert.equal(actual.gear.length,baseline.gear.length+bonus);
      assert.deepEqual(actual.materials,baseline.materials);
      assert.equal(actual.gold,baseline.gold);
      assert.deepEqual(actual.gear.slice(0,-bonus).map(g=>g.id),baseline.gear.map(g=>g.id));
      for(const gear of actual.gear.slice(-bonus)){
        const def=gearDef(d,gear);
        assert.equal(def.unique,false);
        assert.equal(def.star,9);
        assert.equal(gear.introEquipmentTrial,1);
      }
    }
  }
});

test('50職×5段階の装備例が現行の重量上限・必要Lv・片手盾の条件を満たす',()=>{
  const plan=new URL('../../docs/design/equipment-star12-20261219/job-weight-check.csv',import.meta.url);
  const {rows}=parseCsv(readFileSync(plan,'utf8'));
  assert.equal(new Set(rows.map(row=>row.job+':'+row.star)).size,250);
  const base=fresh().party[0];
  for(const {job,star,weapon,armor,slots,total} of rows){
    const member={...base,job,lv:(star-1)*10,equip:{}};
    const t=2*star;
    const gear={
      weapon:weapon+'_t'+t,head:armor+'_head_t'+t,body:armor+'_body_t'+t,arm:armor+'_arm_t'+t,
      cloak:'cloak_t'+t,accessory1:'ring_t'+t,accessory2:'necklace_t'+t,
    };
    if(+slots===8)gear.offhand='small_shield_t'+star;
    for(const [slot,id] of Object.entries(gear)){
      const item=preview(id);
      assert.ok(canEquip(data,member,slot,item).ok,job+' '+id);
      member.equip[slot]=item;
    }
    assert.equal(equipmentWeight(data,member).total,+total,job+' ★'+star);
  }
});

test('特級の精密探索香が★9連戦の追加枠にも効き、上級は効かない',()=>{
  const game=fresh();
  const {data:d,fight}=rushFixture(data);
  function swords(star){
    game.dropIncense=null;
    game.alchemyReward=null;
    const rewardId='search_precise_g'+(star>=9?4:3);
    game.items[rewardId]=1;
    const selection=selectAlchemyExpedition(d,game,{rewardId,searchTarget:{category:'weapon',kind:'sword'}},star);
    applyAlchemyExpedition(game,game,selection);
    const rng=seededRng(729);
    let total=0;
    for(let n=0;n<100;n++){
      const extra=fight(game,rng,1).gear.slice(-5);
      total+=extra.filter(g=>d.equipment.get(g.id).kind==='sword').length;
    }
    return total;
  }
  assert.ok(swords(9)>swords(8)*3);
  assert.equal(swords(9),swords(10));
});
