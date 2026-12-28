import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { dropRefreshPool } from '../js/drop-refresh.js';
import { ADVENTURE_DESIGN_V4 as design } from '../js/adventure-design-v4-data.js';
import { affixV4Candidates, rollCommonAffixesV4, affixSlotCountV4, affixV4Range, affixFocusChanceV4,
  dungeonProfileV4, dungeonGearWeightV4, sampleAffixV4, skillProcRatesV4, rollSkillProcV4, groupAffixForStatusV4 } from '../js/affix-design-v4.js';
import { adventureBand, adventureContextV4, quoteAdventureEffectsV4, payAdventureEffectsV4,
  adventureSearchWeight, adventureRarityWeights, adventureEssenceChance, starLuckCrystalId, convertStarLuckDrops,
  STAR_LUCK_WEIGHTS } from '../js/adventure-effects-v4.js';
import { RARITY_FIRST_IDS } from '../js/rarity-first.js?v=ultimate-rarity-2';
import { essenceGrade, essenceGradeId } from '../js/essence-grades.js?v=essence-refresh-1';

const data=await loadLiveData({adventureStonesV3:false});
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const gear=(id,v)=>({affixes:{['STATUS_ON_HIT:'+id]:v}});
const game=(materials={},gold=100000,cleared={})=>({gold,storage:{materials},cleared});
const rng=(seed=10)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const context=(g,id='map1_old_road')=>adventureContextV4(data,g,id);
const fullStock=(star)=>Object.fromEntries(Object.keys(design.essenceNames).map(f=>[essenceGradeId(f,essenceGrade(star)),20]));
const mana=id=>'mana_star_'+id;

test('43系統144対象・15素材・全123地点が公開データと一致し、各★に6系統と5カテゴリを持つ',()=>{
  assert.equal(Object.keys(design.families).length,43);
  assert.equal(Object.keys(design.targets).length,144);
  assert.equal(Object.keys(design.essenceNames).length,15);
  assert.equal(Object.keys(design.sites).length,nodes.length);assert.equal(nodes.length,123);
  assert.deepEqual(Object.keys(design.sites).sort(),nodes.map(n=>n.id).sort());
  const counts={};for(const t of Object.values(design.targets)){
    assert.ok(design.families[t.family]);assert.equal(new Set(t.essences).size,t.essences.length);
    assert.ok(t.essences.every(f=>Object.hasOwn(design.essenceNames,f)));counts[t.essences.length]=(counts[t.essences.length]??0)+1;
  }
  assert.deepEqual(counts,{1:35,2:98,3:11});
  for(const node of nodes)assert.equal(dungeonProfileV4(node.id).star,node.rank);
  for(let star=1;star<=12;star++){
    const ps=nodes.filter(n=>n.rank===star).map(n=>dungeonProfileV4(n.id));
    assert.equal(new Set(ps.map(p=>p.theme)).size,6);
    assert.equal(new Set(ps.map(p=>p.category).filter(Boolean)).size,5);
    for(const slot of ['weapon','accessory'])assert.ok(ps.some(p=>p.theme==='T'&&p.category===slot));
  }
  for(const id of ['petrify','doom'])for(const f of ['STATUS_ON_HIT','STATUS_RATE'])assert.ok(!Object.hasOwn(design.targets,f+':'+id));
});

test('各★の実共通装備全定義は全レアリティで重複なしの1/1/2/3/4/5/6枠を生成できる',()=>{
  assert.deepEqual(RARITY_FIRST_IDS.map(affixSlotCountV4),[1,1,2,3,4,5,6]);
  let n=0;const rand=rng();
  for(let star=1;star<=12;star++){
    const profile=dungeonProfileV4(nodes.find(n=>n.rank===star).id);
    const defs=dropRefreshPool(data,star).flatMap(r=>r.defs);
    const all=new Set(defs.flatMap(d=>affixV4Candidates(d).map(a=>a.id)));
    assert.equal(all.size,144,'★'+star);
    for(const def of defs)for(const rarity of RARITY_FIRST_IDS){
      const roll=rollCommonAffixesV4(def,rarity,rand,{profile}),ids=Object.keys(roll.affixes);
      assert.equal(ids.length,affixSlotCountV4(rarity));
      assert.equal(new Set(ids.map(id=>id.split(':')[0])).size,ids.length);
      for(const id of ids)assert.ok(affixV4Candidates(def).some(row=>row.id===id));
      n++;
    }
  }
  assert.ok(n>1000);
});

test('指定率・範囲・属性付与はレアリティに応じる。固定属性と固有専用枠には適用しない',()=>{
  const profile=dungeonProfileV4('map1_old_road');
  assert.equal(profile.theme,'T');assert.equal(profile.multiplier,2);
  assert.deepEqual(['common','legendary'].map(r=>affixFocusChanceV4(profile,'STATUS_ON_HIT:poison',r)),[.65,.8]);
  assert.deepEqual(['common','legendary'].map(r=>affixFocusChanceV4(profile,'STR',r)),[.5,.65]);
  const def={star:1,kind:'sword',slot:'weapon'};
  for(const rarity of RARITY_FIRST_IDS){
    const roll=rollCommonAffixesV4(def,rarity,()=>0,{profile,focusId:'STATUS_ON_HIT:poison'});
    assert.equal(Object.keys(roll.affixes)[0],'STATUS_ON_HIT:poison');
    assert.equal(sampleAffixV4(def,'ELEMENT:fire',rarity,()=>.9),8);
  }
  assert.deepEqual(affixV4Range(def,'STR','common').range,[2,4]);
  assert.equal(sampleAffixV4({...def,star:12},'STR','common',()=>0)>sampleAffixV4(def,'STR','common',()=>0),true);
  assert.equal(affixV4Candidates({...def,addedElement:'fire'}).some(t=>t.family==='ELEMENT'),false);
  assert.throws(()=>rollCommonAffixesV4(def,'common',rng(),{isCommon:false}),/固有/);
});

test('指定対象と探索種を同時に検証し、無い武器や不適合な部位で料金を消費しない',()=>{
  const g=game({[mana(1)]:20,...fullStock(1)}),ctx=context(g);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'precise',target:{category:'weapon',kind:'gun'}}]),/共通装備/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'search',target:{category:'shield'}},{key:'enchant',target:'STR'}]),/付与できる/);
  assert.equal(g.storage.materials[mana(1)],20);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'rarity'}]),/踏破済み/);
});

test('3枠合算の支払：魔素・対応同級素材・魔晶石・Gと入場前プレビューの一致',()=>{
  const id='map1_old_road',ess=essenceGradeId('life',1);
  const g=game({[mana(1)]:1,[mana(2)]:2,[ess]:1,[starLuckCrystalId(1)]:2},1000,{[id]:1});
  const ctx=context(g,id),selection=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'enchant',target:'STATUS_ON_HIT:poison',essence:'life'},{key:'rarity'}];
  const quote=quoteAdventureEffectsV4(g,ctx,selection,{reserve:{[ess]:1}});
  assert.equal(quote.gold,600);
  assert.deepEqual(quote.materials,{[mana(1)]:1,[mana(2)]:1,[starLuckCrystalId(1)]:2,[ess]:1});
  assert.deepEqual(quote.warnings,[ess]);assert.equal(g.gold,1000);
  const next=payAdventureEffectsV4(g,ctx,selection,quote);
  assert.equal(next.game.gold,400);assert.deepEqual(next.game.storage.materials,{[mana(2)]:1});assert.equal(g.storage.materials[ess],1);
  assert.throws(()=>payAdventureEffectsV4(next.game,ctx,selection,quote),/不足/);
});

test('素材候補の割り当ては3枠全体で最適化し、同級以外を消費しない',()=>{
  const life=essenceGradeId('life',1),dark=essenceGradeId('dark',1),soul=essenceGradeId('soul',1);
  const g=game({[life]:1,[dark]:3,[soul]:1,[mana(1)]:5}),ctx=context(g);
  const quote=quoteAdventureEffectsV4(g,ctx,[{key:'enchant',target:'STATUS_ON_HIT:poison'},
    {key:'status_guard',target:'dot',essence:'life'}],{reserve:{[dark]:3}});
  assert.deepEqual(quote.materials,{[mana(1)]:2,[dark]:1,[life]:1});assert.deepEqual(quote.warnings,[dark]);
  const other=game({[mana(1)]:5,[essenceGradeId('life',2)]:50});
  assert.throws(()=>quoteAdventureEffectsV4(other,context(other),[{key:'enchant',target:'HP'}]),/同等級/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'enchant',target:'HP',essence:'dark'}]),/指定素材/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'monster'},{key:'monster'}]),/重複/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'gold'}]),/不正/);
});

test('古い見積りと不足を拒否し、4枠や同系統探索を許容しない',()=>{
  const g=game({[mana(1)]:8,...fullStock(1)}),ctx=context(g),s=[{key:'enchant',target:'MP'}];
  const old=quoteAdventureEffectsV4(g,ctx,s);
  assert.throws(()=>payAdventureEffectsV4(g,ctx,[{key:'enchant',target:'HP'}],old),/変わりました/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,Array(4).fill({key:'monster'})),/3枠/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'search',target:{category:'weapon'}},{key:'precise',target:{category:'weapon',kind:'sword'}}]),/重複/);
});

test('全★の等級と魔晶石／装備重み・エッセンス増加の規則',()=>{
  assert.deepEqual(Array.from({length:12},(_,k)=>adventureBand(k+1)),[0,0,1,1,2,2,2,2,3,3,3,3]);
  for(const w of STAR_LUCK_WEIGHTS)assert.equal(w.reduce((s,n)=>s+n,0),100);
  assert.deepEqual(convertStarLuckDrops(8,['rarity_crystal_epic','rarity_crystal_artifact','rarity_transfer_crystal']),{star_luck_crystal_3:7});
  assert.equal(adventureRarityWeights(12,true,[100],false)[0],100);
  assert.equal(adventureRarityWeights(12,true,[100],true).slice(4).reduce((s,n)=>s+n,0),25);
  assert.equal(adventureEssenceChance(.8,true),.9);
  const p=dungeonProfileV4('map1_old_road');
  assert.equal(dungeonGearWeightV4(p,'weapon')*adventureSearchWeight({category:'weapon',kind:'sword'},{key:'precise',target:{category:'weapon',kind:'sword'}}),30);
});

test('スキル付与は強い片手のみ＋装飾、毒80%・挑発90%・行動封じ合計40%・1抽選',()=>{
  const nearlyEqual=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,[a,b].join(' != '));
  nearlyEqual(skillProcRatesV4([gear('poison',36),gear('poison',36)],[gear('poison',23.4),gear('poison',23.4)])[0][1],.8);
  nearlyEqual(skillProcRatesV4([gear('taunt',40)],[gear('taunt',26),gear('taunt',26)])[0][1],.9);
  const control=skillProcRatesV4([gear('sleep',35),gear('freeze',35)],[]);
  nearlyEqual(control.reduce((s,[,v])=>s+v,0),.4);
  assert.equal(skillProcRatesV4([gear('petrify',100),gear('doom',100)],[]).length,0);
  assert.equal(rollSkillProcV4([gear('poison',80)],[],(_,p)=>p/2,()=>.39),'poison');
  assert.equal(rollSkillProcV4([gear('poison',80)],[],(_,p)=>p/2,()=>.41),null);
  assert.equal(groupAffixForStatusV4({'STATUS_RES:lock':15},'STATUS_RES','petrify'),15);
});
