import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {departureAdventureV4} from '../js/ui/adventure-effects-view.js';
import {JEWEL_MATERIALS} from '../js/material-economy-a.js';

const data=await loadPublicGameData();
const node=data.worldRoutes.nodes.find(n=>n.id==='map1_woods');
const loot={key:'loot_search'},discovery={key:'discovery'},bounty={key:'bounty'};

function mockDom(t){
  class MockNode{
    constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
    append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    replaceChildren(...nodes){this.children=[];this.append(...nodes);}
    showModal(){}
    close(){this.events.close?.();}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
    get text(){return this.textContent+this.children.map(n=>n.text).join('');}
    all(){return [this,...this.children.flatMap(n=>n.all())];}
  }
  const doc=globalThis.document,Node=globalThis.Node,body=new MockNode('body');
  globalThis.Node=MockNode;globalThis.document={body,createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
  t.after(()=>{globalThis.document=doc;globalThis.Node=Node;});
  return body;
}
const find=(root,label)=>root.all().find(n=>n.attrs['aria-label']===label);
const button=(root,label)=>root.all().find(n=>n.tag==='button'&&n.text===label);
const payment=root=>find(root,'消費内容');
const materialRows=root=>root.all().filter(n=>n.className?.split(' ').includes('adventure-v4-material'));
const goldText=root=>root.all().find(n=>n.className==='adventure-v4-total')?.text;
const formatGold=n=>n.toLocaleString()+' G';
function setup(t,entries,stock={}){
  const body=mockDom(t),game=createNewGame(data,defaultPartySpecs(data));
  game.gold=100000;
  game.storage.materials={...Object.fromEntries(JEWEL_MATERIALS.map(m=>[m.id,10])),ms_catalyst_blade:16,ms_catalyst_focus:14,ms_core_low:100,...stock};
  const state={adventureSelection:structuredClone(entries)},session={game,readOnly:false};
  let ui;
  const render=()=>{ui=departureAdventureV4(data,session,node,state,render);};
  render();
  const dialog=()=>find(body,'追加効果の選択');
  return {game,state,ui:()=>ui,dialog,render,
    open:label=>find(ui.panel,label).events.click(),
    choose:key=>find(dialog(),'追加効果の種類').events.change({target:{value:key}})};
}

test('編集中の探索・戦闘効果は別枠の戦利品探索の素材を表示しない',t=>{
  const s=setup(t,[loot]),before=structuredClone(s.game);
  s.open('追加効果 枠2 空き枠に追加');
  const ctx=adventureContextV4(data,s.game,node.id);
  for(const entry of [discovery,{key:'monster'},bounty,{key:'offense',target:'physical'}]){
    s.choose(entry.key);
    const individual=quoteAdventureEffectsV4(s.game,ctx,[entry]);
    const preview=payment(s.dialog());
    assert.ok(preview,entry.key);
    assert.equal(goldText(preview),'追加効果費用'+formatGold(individual.gold));
    assert.doesNotMatch(preview.text,/戦利品探索|遠征費|出発時の合計|触媒/);
    assert.deepEqual(materialRows(preview).map(row=>row.text),Object.entries(individual.materials).map(([id,n])=>data.materials.get(id).name+'必要 '+n+' ／ 所持 '+s.game.storage.materials[id]));
  }
  // Both remaining battle categories have specific jewel fees, not loot materials.
  for(const key of ['element_guard','status_guard']){
    s.choose(key);
    const preview=payment(s.dialog());
    assert.equal(goldText(preview),'追加効果費用1,000 G');
    assert.equal(materialRows(preview).length,1);
    assert.doesNotMatch(preview.text,/戦利品探索|遠征費|触媒/);
  }
  s.choose('discovery');
  button(s.dialog(),'設定する').events.click();
  assert.deepEqual(s.state.adventureSelection,[loot,discovery]);
  const combined=quoteAdventureEffectsV4(s.game,ctx,[loot,discovery]);
  assert.deepEqual(s.ui().quote,combined);
  const total=payment(s.ui().panel);
  assert.equal(goldText(total),'出発時の合計'+formatGold(combined.gold+data.worldRoutes.expeditionFee));
  assert.match(total.text,/戦利品探索：必要 20個/);
  assert.equal(materialRows(total).length,2);
  assert.deepEqual(s.game,before);
});

test('戦利品探索の選択画面には自動消費だけを表示し、出発時は3枠の費用を合算する',t=>{
  const s=setup(t,[discovery,bounty]),before=structuredClone(s.game);
  s.open('追加効果 枠3 空き枠に追加');
  s.choose('loot_search');
  const preview=payment(s.dialog());
  assert.equal(goldText(preview),'追加効果費用0 G');
  assert.match(preview.text,/戦利品探索：必要 20個 ／ 使用可能 22個/);
  assert.doesNotMatch(preview.text,/賞金首の宝珠|遠征費|出発時の合計/);
  assert.equal(materialRows(preview).length,2);
  button(s.dialog(),'設定する').events.click();
  const expected=quoteAdventureEffectsV4(s.game,adventureContextV4(data,s.game,node.id),[discovery,bounty,loot]);
  assert.deepEqual(s.ui().quote,expected);
  assert.equal(goldText(payment(s.ui().panel)),'出発時の合計'+formatGold(expected.gold+data.worldRoutes.expeditionFee));
  assert.equal(materialRows(payment(s.ui().panel)).length,3);
  assert.deepEqual(s.game,before);
});

test('別枠が素材不足でも個別の費用と不足表示を混同せず、全体の出発見積もりは拒否する',t=>{
  const s=setup(t,[loot],{ms_catalyst_blade:4,ms_catalyst_focus:4});
  assert.equal(s.ui().quote,null);
  assert.match(payment(s.ui().panel).text,/戦利品探索の素材が不足/);
  s.open('追加効果 枠2 空き枠に追加');
  s.choose('discovery');
  const preview=payment(s.dialog());
  assert.equal(goldText(preview),'追加効果費用6,000 G');
  assert.doesNotMatch(preview.text,/不足|戦利品探索/);
  s.choose('loot_search'); // duplicate is unavailable, no unrelated payment shown
  assert.equal(payment(s.dialog()),undefined);
  assert.equal(button(s.dialog(),'設定する').attrs.disabled,'');
  s.choose('discovery');
  button(s.dialog(),'設定する').events.click();
  assert.equal(s.ui().quote,null);
  assert.match(payment(s.ui().panel).text,/戦利品探索の素材が不足/);
});

test('初踏破も原石は抽選、刻印石だけは2個確定と表示する',t=>{
  const s=setup(t,[]);
  assert.match(s.ui().panel.text,/初踏破報酬：刻印石2個確定、原石は抽選。/);
  s.game.cleared[node.id]=1;
  s.render();
  assert.match(s.ui().panel.text,/踏破報酬：刻印石1個確定、原石は抽選。/);
  assert.doesNotMatch(s.ui().panel.text,/初踏破報酬/);
});
