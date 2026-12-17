import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { GameSession } from '../js/save.js';
import { dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { gearDef, maxHp, maxMp } from '../js/character.js';
import { commonAffixV2Candidates, affixV2CommonBasis, affixV2Sample, effectFamily, ON_HIT_AFFIX_GENERATION } from '../js/affix-rulebook-v2.js';
import { rarityFirstQuality } from '../js/rarity-first.js';
import { affixDisplayRating } from '../js/affix-display-rating.js';
import { TRANSFER_CRYSTAL_ID, AFFIX_TRANSFER_GOLD } from '../js/rarity-items.js';
import { affixTransferOptions, affixTransferQuote, transferAffix, transferableAffixKeys, enchant, reroll, promoteGearRarity } from '../js/workshop.js';
import { stackSellStock, sellStack } from '../js/shop-selling.js';
import { workshopView } from '../js/ui/facility-view.js';
import { materialIconKey } from '../js/ui/item-icons.js';

const data = await loadLiveData();
const gameForTest = () => {
  const g=createNewGame(data,defaultPartySpecs(data));
  g.gold=100000;g.storage.gear=[];g.storage.materials[TRANSFER_CRYSTAL_ID]=10;
  return g;
};
function pickGear(game, star, category='weapon', kind, rarity=.98) {
  const leaf=dropRefreshPool(data,star,0).find(x=>x.category===category && (!kind || x.kind===kind));
  assert.ok(leaf, `missing ${category}/${kind} ★${star}`);
  const seq=[0,0,0,rarity];
  const random=seededRng(star*17+game.nextUid);
  const gear=rollDropRefreshGearSet(data,game,{monsterId:'slime'},star,()=>seq.shift()??random(),row=>Number(row===leaf),true,true,{onHitGeneration:ON_HIT_AFFIX_GENERATION})[0];
  game.storage.gear.push(gear);
  return gear;
}
function setAffixes(gear, pairs) {
  const def=gearDef(data,gear);
  const pool=commonAffixV2Candidates(data,def);
  gear.affixes={};gear.affixOrigins={};gear.affixPositions={};delete gear.affixValueContext;
  for (const [key,position] of pairs) {
    const row=pool.find(x=>x.id===key);
    assert.ok(row, key);
    const basis=row.numeric ? affixV2CommonBasis(data,def,row,'common') : null;
    gear.affixes[key]=basis ? affixV2Sample(basis,()=>position??0,1) : row.min;
    gear.affixOrigins[key]='common';
    if (basis && basis.max>basis.min) gear.affixPositions[key]=position;
  }
}
function setup(g=gameForTest()) {
  const source=pickGear(g,1,'weapon','sword',.5);
  const target=pickGear(g,5,'weapon','sword',.85);
  const pool=commonAffixV2Candidates(data,gearDef(data,target));
  const sourcePool=commonAffixV2Candidates(data,gearDef(data,source));
  const key=sourcePool.find(a=>a.starScale && a.numeric && a.max>a.min && pool.some(b=>a.id===b.id)).id;
  const rows=pool.filter(row=>row.family!==effectFamily(key));
  const others=[...new Map(rows.map(row=>[row.family,row])).values()].slice(0,3);
  setAffixes(source,[[key,.997]]);
  setAffixes(target,others.map(row=>[row.id,.51]));
  return {g,source,target,key,replaced:others[0].id};
}

test('★をまたぐ移植：元装備消滅、値を再計算、抽選位置と品質・他枠・固定効果・装備等級等を維持',()=>{
  const {g,source,target,key,replaced}=setup();
  target.enh=6;
  const before=structuredClone(target);
  const quote=affixTransferQuote(data,g,source.uid,key,target.uid,replaced);
  assert.ok(!quote.reason,quote.reason);
  assert.notEqual(quote.value,source.affixes[key]);
  const row=commonAffixV2Candidates(data,gearDef(data,target)).find(row=>row.id===key);
  assert.equal(quote.value,affixV2Sample(affixV2CommonBasis(data,gearDef(data,target),row,'common'),()=>.997,1));
  const raw=source.affixes[key];
  transferAffix(data,g,source.uid,key,target.uid,replaced,quote);
  assert.ok(!g.storage.gear.includes(source));
  assert.ok(g.storage.gear.includes(target));
  assert.equal(g.gold,100000-AFFIX_TRANSFER_GOLD);
  assert.equal(g.storage.materials[TRANSFER_CRYSTAL_ID],9);
  assert.equal(target.affixes[key],quote.value);
  assert.equal(target.affixPositions[key],.997);
  assert.equal(affixDisplayRating(data,gearDef(data,target),target,key),'origin');
  assert.ok(!Object.hasOwn(target.affixes,replaced));
  assert.ok(!Object.hasOwn(target.affixOrigins,replaced));
  assert.ok(!Object.hasOwn(target.affixPositions,replaced));
  assert.equal(Object.keys(target.affixes).length,Object.keys(before.affixes).length);
  for (const id of Object.keys(before.affixes).filter(id=>id!==replaced)) {
    assert.equal(target.affixes[id],before.affixes[id]);assert.equal(target.affixPositions[id],before.affixPositions[id]);
  }
  for (const prop of ['id','uid','rarity','enh','dropRarityFill','craftFixedEffects','affixContext'])
    assert.deepEqual(target[prop],before[prop]);
  // Lower tier receives its own basis too; repeated transfers are permitted.
  const next=pickGear(g,1,'weapon','sword',.5);
  setAffixes(next,[[key,.3]]);
  const down=affixTransferQuote(data,g,target.uid,key,next.uid,key);
  assert.equal(down.value,raw);
  transferAffix(data,g,target.uid,key,next.uid,key,down);
  assert.equal(next.affixPositions[key],.997);
  assert.equal(g.gold,80000);
});

test('同一系統の重複禁止。同系統そのものを上書きすることは可能',()=>{
  const {g,source,target,key,replaced}=setup();
  const other=Object.keys(target.affixes).filter(id=>id!==replaced);
  setAffixes(target,[[key,.1],...other.map(id=>[id,.2])]);
  assert.deepEqual(affixTransferOptions(data,g,source,key,target).map(x=>x.replaced),[key]);
  const before=structuredClone(g);
  assert.throws(()=>transferAffix(data,g,source.uid,key,target.uid,other[0]),/付与できません/);
  assert.deepEqual(g,before);
  transferAffix(data,g,source.uid,key,target.uid,key);
  assert.equal(target.affixPositions[key],.997);
});

test('武器からアクセサリーへの通常攻撃時付与は部位別範囲で換算し、同じ移植先へ繰り返し付け替え可能',()=>{
  const g=gameForTest();
  const source=pickGear(g,1,'weapon','sword',.5);
  const target=pickGear(g,5,'accessory',undefined,.5);
  const key='STATUS_ON_HIT:poison';
  const sourceDef=gearDef(data,source), targetDef=gearDef(data,target);
  const row=commonAffixV2Candidates(data,targetDef).find(row=>row.id===key);
  assert.ok(row);
  const targetKey=commonAffixV2Candidates(data,targetDef).find(row=>row.family!==effectFamily(key)).id;
  setAffixes(source,[[key,.96]]);
  setAffixes(target,[[targetKey,.25]]);
  const original=source.affixes[key];
  const quote=affixTransferQuote(data,g,source.uid,key,target.uid,targetKey);
  assert.equal(quote.value,affixV2Sample(affixV2CommonBasis(data,targetDef,row,'common'),()=>.96,1));
  assert.notEqual(quote.value,original);
  transferAffix(data,g,source.uid,key,target.uid,targetKey);
  assert.equal(target.affixPositions[key],.96);
  const second=pickGear(g,2,'weapon','sword',.5);
  setAffixes(second,[[key,.997]]);
  transferAffix(data,g,second.uid,key,target.uid,key);
  assert.equal(target.affixPositions[key],.997);
  assert.equal(g.gold,80000);
  assert.deepEqual(g.storage.gear,[target]);
  assert.equal(sourceDef.slot,'weapon');
});

test('保護、装備中の元、同一個体、他人のUID、素材/G不足、古い確認は支払い前に拒否',()=>{
  const {g,source,target,key,replaced}=setup();
  const check=(callback,pattern)=>{
    const before=structuredClone(g);
    assert.throws(callback,pattern);
    assert.deepEqual(g,before);
  };
  const use=(s=source.uid,t=target.uid,r=replaced)=>transferAffix(data,g,s,key,t,r);
  source.locked=true;check(()=>use(),/保護中/);delete source.locked;
  g.storage.gear.shift();g.party[0].equip.weapon=source;
  check(()=>use(),/装備を外し/);delete g.party[0].equip.weapon;g.storage.gear.unshift(source);
  check(()=>use(source.uid,source.uid,key),/付与できません/);
  check(()=>use(-1),/装備を外し/);check(()=>use(source.uid,-1),/付与できません/);
  g.storage.materials[TRANSFER_CRYSTAL_ID]=0;check(()=>use(),/継承の結晶/);g.storage.materials[TRANSFER_CRYSTAL_ID]=1;
  g.gold=9999;check(()=>use(),/お金が足りません/);g.gold=10000;
  const quote=affixTransferQuote(data,g,source.uid,key,target.uid,replaced);
  target.enh++;
  check(()=>transferAffix(data,g,source.uid,key,target.uid,replaced,quote),/変わりました/);
  use();assert.equal(g.gold,0);assert.equal(g.storage.materials[TRANSFER_CRYSTAL_ID],undefined);
});

test('装備中の移植先、保存と再読込、移植後再抽選・昇格の互換性',()=>{
  const {g,source,target,key,replaced}=setup();
  g.storage.gear.splice(g.storage.gear.indexOf(target),1);g.party[0].equip.weapon=target;
  g.party[0].hp=maxHp(data,g.party[0]);g.party[0].mp=maxMp(data,g.party[0]);
  const storage=new MemoryStorage(),sess=new GameSession({storage});
  sess.startNew(g);
  sess.transactTown(game=>transferAffix(data,game,source.uid,key,target.uid,replaced,
    affixTransferQuote(data,g,source.uid,key,target.uid,replaced)));
  const restored=new GameSession({storage});restored.load(data);
  const member=restored.game.party[0],gear=member.equip.weapon;
  assert.equal(gear.uid,target.uid);assert.equal(gear.affixPositions[key],.997);
  assert.ok(!restored.game.storage.gear.some(x=>x.uid===source.uid));
  assert.ok(member.hp<=maxHp(data,member));assert.ok(member.mp<=maxMp(data,member));
  assert.equal(restored.game.gold,90000);
  restored.game.storage.materials.enchant_powder=30;
  restored.game.storage.materials.rarity_promotion_crystal=1;
  reroll(data,restored.game,gear,key,()=>.5);
  assert.equal(rarityFirstQuality(gear.affixPositions[key]),'uncommon');
  promoteGearRarity(data,restored.game,gear,seededRng(42));
  enchant(data,restored.game,gear,null,seededRng(44));
  assert.equal(Object.keys(gear.affixes).length,4);
});

test('コモン・旧方式・固定効果・対象外部位は移植不可。継承の結晶は売却不可',()=>{
  const {g,source,target,key,replaced}=setup();
  const common=pickGear(g,1,'weapon','sword',0);
  assert.equal(affixTransferOptions(data,g,source,key,common).length,0);
  const old=structuredClone(target);delete old.dropRarityGeneration;
  assert.equal(affixTransferOptions(data,g,source,key,old).length,0);
  assert.ok(!transferableAffixKeys(data,source).includes('bogus'));
  const before=structuredClone(g);
  assert.throws(()=>transferAffix(data,g,source.uid,'bogus',target.uid,replaced),/付与できません/);
  assert.deepEqual(g,before);
  const shield=pickGear(g,1,'shield',undefined,.5);
  const excluded=commonAffixV2Candidates(data,gearDef(data,source)).find(row=>!commonAffixV2Candidates(data,gearDef(data,shield)).some(x=>x.id===row.id));
  assert.ok(excluded);
  setAffixes(source,[[excluded.id,.9]]);
  assert.deepEqual(affixTransferOptions(data,g,source,excluded.id,shield),[]);
  assert.ok(stackSellStock(data,g).every(x=>x.id!==TRANSFER_CRYSTAL_ID));
  assert.throws(()=>sellStack(data,g,'material',TRANSFER_CRYSTAL_ID),/売却できません/);
  assert.equal(materialIconKey(data.materials.get(TRANSFER_CRYSTAL_ID)),'stone');
});

test('工房の選択UIから確認付きで移植する（キャンセルも検証）',()=>{
  class Element {
    constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
    setAttribute(k,v){this.attrs[k]=String(v);}
    set className(v){this.attrs.class=v;}
    append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
    replaceChildren(...nodes){this.children=[];delete this.selectedValue;this.append(...nodes);}
    addEventListener(k,v){this.events[k]=v;}
    get dataset(){return {item:this.attrs['data-item']};}
    get value(){return this.selectedValue??this.attrs.value??this.children.find(n=>n.tag==='option')?.value??'';}
    set value(v){this.selectedValue=String(v);}
    get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
    querySelector(){return null;}
    click(){if(!this.disabled&&!('disabled' in this.attrs))this.events.click?.();}
    choose(value){this.value=value;this.events.change?.({target:this});}
  }
  const saved={document:globalThis.document,Node:globalThis.Node,confirm:globalThis.confirm};
  let accepted=false,confirmation='';
  Object.assign(globalThis,{Node:Element,document:{createElement:t=>new Element(t),createTextNode:t=>new Element('',String(t))},
    confirm:message=>{confirmation=message;return accepted;}});
  try {
    const {g,source,target,key,replaced}=setup();
    const root=workshopView(data,g,fn=>fn(g),()=>()=>.5,{tab:'enchant',gear:source.uid});
    const nodes=n=>[n,...n.children.flatMap(nodes)];
    const select=name=>nodes(root).find(n=>n.attrs['aria-label']===name);
    const button=nodes(root).find(n=>n.tag==='button'&&n.textContent==='移植する');
    assert.ok(button.disabled);
    select('移植するエンチャント').choose(key);
    assert.ok(select('移植先の装備').children.some(n=>n.value===String(target.uid)));
    select('移植先の装備').choose(target.uid);
    select('上書きするエンチャント').choose(replaced);
    assert.equal(button.disabled,false);
    assert.match(root.textContent,/品質維持/);
    assert.match(root.textContent,/10,000 G/);
    const before=structuredClone(g);
    button.click();assert.deepEqual(g,before);assert.match(confirmation,/消滅/);
    accepted=true;button.click();assert.equal(g.gold,90000);assert.equal(target.affixPositions[key],.997);
  }finally{Object.assign(globalThis,saved);}
});
