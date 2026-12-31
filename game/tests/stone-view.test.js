import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { magicStoneContext } from '../js/magic-stone-town.js';
import { readTownStoneView } from '../js/ui/magic-stone-bridge.js';
import { inventoryRows, recipeRows, stoneEffectText, stoneEquipment } from '../js/ui/stone-view.js';

const data=await loadPublicGameData();
const start=()=>createNewGame(data,defaultPartySpecs(data));
const slash='gem_all_phys_slash_high';

test('工房は全738品・各1経路を対象にし、装着容量や主武器で制作を制限しない',()=>{
  const game=start();
  game.magicStoneRecipeProgress={star:12,pendingFrom:null};
  const context=magicStoneContext(data,game);
  const before=structuredClone(game);
  const all=recipeRows(game,context,{});
  assert.equal(all.length,738);
  assert.ok(all.every(({x})=>context.recipes.get(x.itemId).options.length===1));
  for(const {x} of all){
    const [text,extra]=stoneEffectText(x);
    assert.ok(text.includes(String(x.value)));
    assert.doesNotMatch(text+(extra??''),/undefined|NaN/);
  }
  assert.deepEqual(game,before);
  const rows=recipeRows(game,context,{group:'blade',rank:'low'});
  assert.equal(rows.length,66);
  assert.ok(rows.every(({x})=>x.rank==='low'&&['blade','all'].includes(x.group)));
  const recipe=context.recipes.get(slash);
  game.gold=recipe.gold*2;
  for(const m of recipe.options[0])game.storage.materials[m.id]=2*m.qty;
  const state={group:'all',rank:'high',category:'物理属性強化',only:true};
  assert.deepEqual(recipeRows(game,context,state).map(r=>[r.key,r.maxCraftable]),[[slash,2]]);
  game.gold=recipe.gold-1;
  assert.equal(recipeRows(game,context,state).length,0);
});

function fixture(){
  const game=start();
  game.party[0].lv=40;
  const owners=[null,null,1,2];
  game.magicStoneV1.instances=owners.map((i,n)=>({itemId:slash,uid:'ms:'+(n+1),
    ownerMemberId:i===null?null:game.party[i].id,slotIndex:i===null?null:0}));
  game.magicStoneV1.nextUid=owners.length+1;
  return game;
}

test('同じ魔石は未装着分のみまとめ、装備中の各UIDと移動元を保持する',()=>{
  const game=fixture(),before=structuredClone(game);
  const stock=readTownStoneView({game},data);
  const rows=inventoryRows(stock,game.party,stock.members[0],0);
  assert.deepEqual(rows.map(r=>[r.key,r.count,r.owner?.id,r.ok]),[
    ['ms:1',2,undefined,true],['ms:3',1,game.party[1].id,true],['ms:4',1,game.party[2].id,true]]);
  const other=inventoryRows(stock,game.party,stock.members[1],1);
  assert.equal(other.length,2);
  assert.ok(other.every(r=>r.key!=='ms:3'&&!r.ok));
  assert.deepEqual(game,before);
});

test('遠征中・読み取り専用は所持品と装備中の閲覧だけを許可',t=>{
  class Mock {
    constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.events={};}
    append(...xs){this.children.push(...xs);}
    replaceChildren(...xs){this.children=xs;}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    all(){return [this,...this.children.flatMap(x=>x instanceof Mock?x.all():[])];}
  }
  const {document,Node}=globalThis;
  globalThis.document={createElement:tag=>new Mock(tag),createTextNode:()=>new Mock('text')};
  globalThis.Node=Mock;
  t.after(()=>Object.assign(globalThis,{document,Node}));
  const game=fixture();
  for(const flags of [{inDungeon:true},{readOnly:true},{}]){
    for(const [i,state] of [[0,{}],[1,{slot:0}]]){
      const view=stoneEquipment(data,{game,...flags},game.party[i],state,()=>{});
      const icons=view.all().filter(n=>n.className==='stone-crystal');
      assert.ok(icons.length>=2);
      assert.ok(icons.every(n=>n.attrs['data-stone-effect']==='phys_slash'));
      const action=view.all().find(n=>n.className==='stone-action');
      assert.ok(action);
      assert.equal('disabled' in action.attrs,!!(flags.inDungeon||flags.readOnly));
    }
  }
});

test('魔石の説明は元の属性の強化と対象技の一致判定を区別する',()=>{
  const game=start();
  game.magicStoneRecipeProgress={star:12,pendingFrom:null};
  const rows=recipeRows(game,magicStoneContext(data,game),{});
  const detail=id=>stoneEffectText(rows.find(({x})=>x.itemId===id).x)[1];
  assert.match(detail('gem_blade_elem_fire_high'),/元から持つ同属性.*17%.*変換分は強化対象外/);
  assert.match(detail('gem_focus_proc_burn_high'),/主対象.*失敗率の80%/);
  assert.doesNotMatch(detail('gem_blade_proc_doom_high'),/失敗率/);
});
