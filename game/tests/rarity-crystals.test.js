import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { GameSession } from '../js/save.js';
import { startRun } from '../js/dungeon.js';
import { dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { rollBattleLoot } from '../js/loot.js';
import { gearDef, equipmentPerformance } from '../js/character.js';
import { affixDisplayRating } from '../js/affix-display-rating.js';
import { enchantCost } from '../js/enchantment-roll.js';
import { enchantPowderCost } from '../js/workshop-materials.js';
import { rarityFirstQuality, RARITY_FIRST_IDS } from '../js/rarity-first.js';
import { QUALITY_CRYSTALS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID, RARITY_CRYSTAL_IDS, crystalDropSnapshot, crystalQualityPosition, rollRarityCrystals } from '../js/rarity-items.js';
import { reroll, enchant, promoteGearRarity, promotionQuote, qualityCrystalBlockReason } from '../js/workshop.js';
import { stackSellStock, sellStack } from '../js/shop-selling.js';
import { workshopView } from '../js/ui/facility-view.js';

const data = await loadLiveData();
const gameForTest = () => { const g=createNewGame(data,defaultPartySpecs(data));g.gold=100000;return g; };
const enemy={monsterId:'slime'};
const draw=(...seq)=>()=>seq.shift()??.42;
function pickGear(game, position=.98) {
  const id='sword_t2';
  const leaf=dropRefreshPool(data,1).find(x=>x.defs.some(d=>d.id===id));
  const i=leaf.defs.findIndex(d=>d.id===id);
  const gear=rollDropRefreshGearSet(data,game,enemy,1,draw(0,0,(i+.5)/leaf.defs.length,position),row=>Number(row===leaf),true)[0];
  game.storage.gear.push(gear);
  return gear;
}
const fund = game => {
  game.storage.materials.enchant_powder=30;
  for(const id of RARITY_CRYSTAL_IDS)game.storage.materials[id]=10;
};

test('全指定品質の両端で既存の品質判定と一致し、上の等級に越境しない',()=>{
  for(const [id,quality] of Object.entries(QUALITY_CRYSTALS))
    for(const u of [0,.1,.5,1-Number.EPSILON])
      assert.equal(rarityFirstQuality(crystalQualityPosition(id,()=>u)),quality);
  assert.throws(()=>crystalQualityPosition(PROMOTION_CRYSTAL_ID,()=>0),/指定できない/);
});

test('魔晶石は選択した1枠だけを変え、粉とGと魔晶石1個を消費する',()=>{
  const g=gameForTest(), gear=pickGear(g), def=gearDef(data,gear);
  fund(g);
  const key=Object.keys(gear.affixes).find(k=>!qualityCrystalBlockReason(data,gear,k));
  assert.ok(key);
  const before=structuredClone(gear), gold=g.gold, powder=g.storage.materials.enchant_powder;
  for(const [id,quality] of Object.entries(QUALITY_CRYSTALS)){
    reroll(data,g,gear,key,()=>.5,id);
    assert.equal(affixDisplayRating(data,def,gear,key),quality);
    assert.equal(g.storage.materials[id],9);
  }
  assert.equal(g.gold,gold-4*enchantCost(data,def,'value'));
  assert.equal(g.storage.materials.enchant_powder,powder-4*enchantPowderCost(data,'value'));
  assert.equal(gear.rarity,before.rarity);
  assert.equal(gear.dropRarityFill,before.dropRarityFill);
  for (const k of Object.keys(before.affixes).filter(k=>k!==key)){
    assert.equal(gear.affixes[k],before.affixes[k]);
    assert.equal(gear.affixPositions[k],before.affixPositions[k]);
  }
  assert.deepEqual(gear.affixOrigins,before.affixOrigins);
  const old=structuredClone(g);
  assert.throws(()=>reroll(data,g,gear,key,()=>0,'bogus'),/指定できない/);
  assert.deepEqual(g,old);
  g.storage.materials.rarity_crystal_origin=0;
  const missing=structuredClone(g);
  assert.throws(()=>reroll(data,g,gear,key,()=>0,'rarity_crystal_origin'),/素材が足りません/);
  assert.deepEqual(g,missing);
});

test('全7等級の昇格、基礎性能、枠と強化値・UIDの保持、上限を実データで検証',()=>{
  const g=gameForTest();
  fund(g);
  const gear=pickGear(g,0);
  gear.enh=8;
  const original=structuredClone(gear);
  for (let i=0;i<6;i++){
    const before=structuredClone(gear);
    const power=equipmentPerformance(data,null,gear).base.weapon;
    const quote=promotionQuote(data,gear);
    assert.equal(quote.rarity,RARITY_FIRST_IDS[i+1]);
    promoteGearRarity(data,g,gear,seededRng(i+1));
    assert.equal(gear.uid,original.uid);
    assert.equal(gear.id,original.id);
    assert.equal(gear.enh,8);
    assert.equal(gear.rarity,RARITY_FIRST_IDS[i+1]);
    assert.equal(gear.dropRarityFill,data.balance.loot_refresh.rarityFirst.gapFill[i+1]);
    assert.ok(equipmentPerformance(data,null,gear).base.weapon>=power);
    assert.equal(Object.keys(gear.affixes).length,i+1);
    assert.equal(new Set(Object.keys(gear.affixes).map(k=>k.split(':')[0])).size,i+1);
    for (const [id,value] of Object.entries(before.affixes)){
      assert.equal(gear.affixes[id],value);
      assert.equal(gear.affixOrigins[id],before.affixOrigins[id]);
      assert.equal(gear.affixPositions[id],before.affixPositions[id]);
    }
    assert.deepEqual(gear.affixContext,original.affixContext);
    assert.deepEqual(gear.craftFixedEffects,original.craftFixedEffects);
    assert.equal(g.storage.materials[PROMOTION_CRYSTAL_ID],9-i);
    assert.equal(g.gold,100000);
  }
  const before=structuredClone(g);
  assert.throws(()=>promoteGearRarity(data,g,gear,()=>0),/これ以上/);
  assert.deepEqual(g,before);
  const fresh=pickGear(g,0);g.storage.materials[PROMOTION_CRYSTAL_ID]=0;
  const unpaid=structuredClone(g);
  assert.throws(()=>promoteGearRarity(data,g,fresh,()=>0),/足りません/);
  assert.deepEqual(g,unpaid);
  assert.ok(promotionQuote(data,g.party[0].equip.weapon).reason);
});

test('装備中の昇格と品質指定を町の取引で保存し、全再付与は昇格した枠数を保持する',()=>{
  const g=gameForTest(), gear=pickGear(g,.98), uid=gear.uid;fund(g);
  g.storage.gear.pop();g.party[0].equip.weapon=gear;gear.enh=5;
  const storage=new MemoryStorage(), sess=new GameSession({storage});sess.startNew(g);
  sess.transactTown(game=>{
    const equipped=game.party[0].equip.weapon;
    promoteGearRarity(data,game,equipped,seededRng(55));
    const key=Object.keys(equipped.affixes).find(k=>!qualityCrystalBlockReason(data,equipped,k));
    reroll(data,game,equipped,key,()=>.5,'rarity_crystal_origin');
  });
  const reloaded=new GameSession({storage});reloaded.load(data);
  const restored=reloaded.game.party[0].equip.weapon;
  assert.equal(restored.uid,uid);assert.equal(restored.enh,5);
  assert.equal(restored.rarity,'origin');assert.equal(Object.keys(restored.affixes).length,6);
  assert.equal(reloaded.game.storage.materials[PROMOTION_CRYSTAL_ID],9);
  assert.equal(reloaded.game.storage.materials.rarity_crystal_origin,9);
  assert.ok(Object.keys(restored.affixPositions).some(key=>rarityFirstQuality(restored.affixPositions[key])==='origin'));
  enchant(data,reloaded.game,restored,null,seededRng(8));
  assert.equal(restored.rarity,'origin');assert.equal(Object.keys(restored.affixes).length,6);
});

test('新規遠征だけに戦闘単位で希少素材を抽選、各確率境界と旧遠征を確認',()=>{
  const g=gameForTest(), rates=crystalDropSnapshot(data);
  assert.deepEqual(Object.values(rates),[[.02,.1,.15],[.005,.05,.08],[.001,.01,.02],[.0005,.005,.01],[.0003,.003,.006],[.005,.05,.08]]);
  for(const role of ['normal','strong','midboss','boss','bounty']){
    const column=role==='bounty'?2:['midboss','boss'].includes(role)?1:0;
    for(const id of RARITY_CRYSTAL_IDS){
      const rate=rates[id][column];
      const get=roll=>rollRarityCrystals({rarityCrystalDrops:rates},[role,role],draw(...RARITY_CRYSTAL_IDS.map(x=>x===id?roll:.999)));
      assert.deepEqual(get(rate*.999),[id]);
      assert.deepEqual(get(rate),[]);
    }
  }
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:rates},[],()=>0),[]);
  assert.deepEqual(rollRarityCrystals({},['boss'],()=>0),[]);
  const oldRates=Object.fromEntries(Object.entries(rates).map(([id,pair])=>[id,pair.slice(0,2)]));
  const mixed=['normal','bounty','boss','bounty'];
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:oldRates},mixed,()=>.12),[]);
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:rates},mixed,()=>.12),['rarity_crystal_epic']);
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:rates},mixed,()=>0),RARITY_CRYSTAL_IDS);
  const originalRates={...oldRates}; delete originalRates[TRANSFER_CRYSTAL_ID];
  let draws=0;
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:originalRates},['boss'],()=>{draws++;return 0;}),
    RARITY_CRYSTAL_IDS.filter(id=>id!==TRANSFER_CRYSTAL_ID));
  assert.equal(draws,5);
  const bad={...rates,[TRANSFER_CRYSTAL_ID]:[.005,.05,2]};
  assert.deepEqual(rollRarityCrystals({rarityCrystalDrops:bad},['boss'],()=>0),[]);
  const storage=new MemoryStorage(),sess=new GameSession({storage});sess.startNew(g);
  startRun(data,sess,{dungeonId:'map1_grassland',stoneId:'00',seed:41});
  assert.deepEqual(sess.run.rarityCrystalDrops,rates);
  const restored=new GameSession({storage});restored.load(data);
  assert.deepEqual(restored.run.rarityCrystalDrops,rates);
  const award=ruleSnapshot=>rollBattleLoot(data,gameForTest(),'map1_grassland',1,Array.from({length:8},()=>enemy),()=>0,{ruleSnapshot});
  const rare=out=>out.materials.filter(x=>RARITY_CRYSTAL_IDS.includes(x.id));
  assert.deepEqual(rare(award(restored.run)),RARITY_CRYSTAL_IDS.map(id=>({id,count:1})));
  const old={...restored.run};delete old.rarityCrystalDrops;
  assert.deepEqual(rare(award(old)),[]);
});

test('希少素材は売却リストに出ず、直接売ろうとしても消費しない',()=>{
  const g=gameForTest();fund(g);
  assert.ok(stackSellStock(data,g).every(x=>!RARITY_CRYSTAL_IDS.includes(x.id)));
  const before=structuredClone(g);
  assert.throws(()=>sellStack(data,g,'material',PROMOTION_CRYSTAL_ID),/売却できません/);
  assert.deepEqual(g,before);
});

test('工房UIで昇格・品質指定・降格警告とキャンセル・個別再付与・対象指定を確認',()=>{
  class Element {
    constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
    setAttribute(k,v){this.attrs[k]=String(v);}
    set className(v){this.attrs.class=v;}
    append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
    replaceChildren(...nodes){this.children=[];this.append(...nodes);}
    addEventListener(k,v){this.events[k]=v;}
    get dataset(){return {item:this.attrs['data-item']};}
    get value(){return this.attrs.value??(this.children.find(n=>n.tag==='option'&&'selected' in n.attrs)??this.children.find(n=>n.tag==='option'))?.value??'';}
    get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
    querySelector(){return null;}
    click(){if(!this.disabled&&!('disabled' in this.attrs))this.events.click?.();}
  }
  const saved={document:globalThis.document,Node:globalThis.Node,confirm:globalThis.confirm};
  Object.assign(globalThis,{Node:Element,document:{createElement:t=>new Element(t),createTextNode:t=>new Element('',String(t))},confirm:()=>true});
  try {
    const g=gameForTest(),gear=pickGear(g,.98);fund(g);
    const nodes=n=>[n,...n.children.flatMap(nodes)];
    const render=()=>workshopView(data,g,fn=>fn(g),()=>()=>.5,{tab:'enchant',gear:gear.uid});
    const button=(root,text)=>nodes(root).find(n=>n.tag==='button'&&n.textContent===text);
    const root=render();
    assert.match(root.textContent,/③ エンチャント品質指定/);
    assert.match(root.textContent,/④ 装備レアリティ昇格/);
    button(root,'指定品質で再抽選する').click();
    assert.equal(g.storage.materials.rarity_crystal_epic,9);
    button(root,'レアリティを1段階上げる').click();
    assert.equal(gear.rarity,'origin');
    assert.equal(g.storage.materials[PROMOTION_CRYSTAL_ID],9);
    assert.ok('disabled' in button(render(),'レアリティを1段階上げる').attrs);
    const original=structuredClone(g);
    let message;
    globalThis.confirm=text=>{message=text;return false;};
    button(render(),'再鍛造する').click();
    assert.match(message,/降格 99.7%/);
    assert.match(message,/失う効果/);
    assert.deepEqual(g,original);
    globalThis.confirm=()=>true;
    button(render(),'この枠を再付与する').click();
    assert.ok(gear.rerollAffixKey);
    assert.match(render().textContent,/固定中の枠/);
    const id='essence_v2_beast_dragon_1';
    g.storage.materials[id]=2;
    const full=render();
    const material=nodes(full).find(n=>n.tag==='select'&&!n.attrs['aria-label']&&n.children.some(x=>x.value===id));
    material.setAttribute('value',id);
    material.events.change();
    const target=nodes(full).find(n=>n.attrs['aria-label']==='全再付与の指定対象');
    assert.ok(target.children.some(x=>x.value==='TYPE_BONUS:dragon'));
    target.setAttribute('value','TYPE_BONUS:dragon');
    target.events.change();
    assert.match(full.textContent,/10%で先行抽選/);
    button(full,'すべて再抽選する').click();
    assert.equal(g.storage.materials[id],undefined);
    assert.equal(gear.rerollAffixKey,undefined);
    button(render(),'再鍛造する').click();
    assert.equal(gear.rarity,'uncommon');
    assert.equal(Object.keys(gear.affixes).length,1);
  }finally{Object.assign(globalThis,saved);}
});
