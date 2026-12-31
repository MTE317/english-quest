import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { magicStoneContext } from '../js/magic-stone-town.js';
import { readTownStoneView } from '../js/ui/magic-stone-bridge.js';
import { inventoryRows, recipeRows, stoneEffectText, stoneEquipment, stoneWorkshop } from '../js/ui/stone-view.js';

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
    assert.doesNotMatch(text+(extra??''),/undefined|NaN|実HP|正答時|補正前|失敗率|1行動|攻撃開始時|上限/);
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

test('同じ魔石を全所有分で集約し、各UID・装着先・未装着数を保持する',()=>{
  const game=fixture(),before=structuredClone(game);
  const stock=readTownStoneView({game},data);
  const rows=inventoryRows(stock,game.party,stock.members[0],0);
  assert.equal(rows.length,1);
  assert.equal(rows[0].key,slash);
  assert.equal(rows[0].count,4);
  assert.equal(rows[0].loose.length,2);
  assert.deepEqual(rows[0].choices.map(s=>s.uid),['ms:1','ms:3','ms:4']);
  assert.equal(rows[0].ok,true);
  const other=inventoryRows(stock,game.party,stock.members[1],1);
  assert.equal(other.length,1);
  assert.equal(other[0].self[0].uid,'ms:3');
  assert.equal(other[0].count,4);
  assert.equal(other[0].ok,false);
  assert.deepEqual(game,before);
});

function mockDocument(t){
  class Mock {
    constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.events={};}
    append(...xs){this.children.push(...xs);}
    replaceChildren(...xs){this.children=xs;}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    querySelector(){return null;}
    all(){return [this,...this.children.flatMap(x=>x instanceof Mock?x.all():[])];}
  }
  const {document,Node}=globalThis;
  globalThis.document={createElement:tag=>new Mock(tag),createTextNode:text=>Object.assign(new Mock('text'),{textContent:text})};
  globalThis.Node=Mock;
  t.after(()=>Object.assign(globalThis,{document,Node}));
}

test('魔石制作は全武器系統を初期表示し、手動の絞り込みを再描画後も維持する',t=>{
  mockDocument(t);
  const game=start(),state={};
  game.magicStoneRecipeProgress={star:12,pendingFrom:null};
  const before=structuredClone(game);
  const context=magicStoneContext(data,game);
  const draw=()=>stoneWorkshop(data,{game},state,()=>{});
  const selector=(view,label)=>view.all().find(n=>n.tag==='select'&&n.attrs['aria-label']===label);
  const selected=(view,label)=>selector(view,label).children.find(n=>'selected' in n.attrs).attrs.value;
  const count=(view,group)=>{
    const expected=recipeRows(game,context,{group,rank:'low'}).length;
    assert.ok(view.all().some(n=>n.textContent===expected+'件'));
  };
  let view=draw();
  assert.equal(state.group,'');
  assert.equal(selected(view,'武器系統'),'');
  assert.equal(selected(view,'魔石の等級'),'low');
  count(view,'');
  selector(view,'武器系統').events.change({target:{value:'blade'}});
  assert.equal(selected(view,'武器系統'),'blade');
  count(view,'blade');
  view=draw();
  assert.equal(selected(view,'武器系統'),'blade');
  count(view,'blade');
  selector(view,'武器系統').events.change({target:{value:''}});
  view=draw();
  assert.equal(selected(view,'武器系統'),'');
  count(view,'');
  assert.deepEqual(game,before);
});

test('遠征中・読み取り専用は所持品と装備中の閲覧だけを許可',t=>{
  mockDocument(t);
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

test('魔石は効果と設定値だけを表示し、複数効果の数値は省かない',()=>{
  const detail=id=>stoneEffectText(magicStoneCatalog.item(id));
  const bind=magicStoneCatalog.item('gem_blade_proc_bind_low');
  assert.deepEqual(detail(bind.itemId),['束縛の追加付与率 '+bind.value+'%']);
  for(const item of magicStoneCatalog.listItems().filter(x=>x.exclusive==='proc')){
    assert.deepEqual(stoneEffectText(item),[magicStoneCatalog.effect(item.effectId).name+'の追加付与率 '+item.value+'%']);
  }
  const fire=magicStoneCatalog.item('gem_blade_elem_fire_high');
  assert.deepEqual(detail(fire.itemId),[
    '武器属性の'+fire.value+'%を炎に変換',
    '固定物理の'+fire.fixedPhysical+'%を炎に変換／武器技・固定魔法の元の炎属性ダメージ +'+fire.fixedMagicBonus+'%'
  ]);
  const crit=magicStoneCatalog.item('gem_all_atk_crit_high');
  assert.deepEqual(detail(crit.itemId),['会心ダメージ倍率 +'+crit.value+'倍']);
  const pierce=magicStoneCatalog.item('gem_all_atk_def_pierce_high');
  assert.deepEqual(detail(pierce.itemId),['物理防御無視率 +'+pierce.value+'pt']);
  const lock=magicStoneCatalog.item('gem_all_pursuit_lock_high');
  assert.deepEqual(detail(lock.itemId),['拘束中・直近に拘束した敵への直接ダメージ +'+lock.value+'%', '対象：睡眠・麻痺・凍結・スタン']);
});
