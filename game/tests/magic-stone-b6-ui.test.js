import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {magicSiteImprints,magicCoreId} from '../js/magic-stone-economy.js';
import {fixedSiteLootView} from '../js/ui/fixed-loot-view.js';
import {materialCatalogRows} from '../js/ui/material-catalog-view.js';
import {departureAdventureV4} from '../js/ui/adventure-effects-view.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const game=()=>createNewGame(data,defaultPartySpecs(data));
class MockNode{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(){}
  replaceChildren(...nodes){this.children=nodes;}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
}
function dom(t){
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=MockNode;
  globalThis.document={createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
  t.after(()=>{globalThis.document=oldDoc;globalThis.Node=oldNode;});
}

test('all 123 purchased site panels list exact current imprint candidates and cores without missing icons',t=>{
  dom(t);
  const sites=data.worldRoutes.nodes.filter(n=>!n.pending);assert.equal(sites.length,123);
  const imprints=[...data.materials.keys()].filter(id=>id.startsWith('ms_imprint_'));
  let total=0;
  for(const site of sites){
    const panel=fixedSiteLootView(data,site.id),ids=magicSiteImprints(site.id);
    if (site.id==='map1_grassland') assert.match(panel.text,/装備優遇なし同★装備の種類別割合武器32%防具30%装具38%/);
    if (site.id==='map1_well') assert.match(panel.text,/装備優遇強襲系・防具同★装備の種類別割合武器35.6%防具34%装具30.4%/);
    assert.ok(ids.length>=5&&ids.length<=6,site.id);total+=ids.length;
    // Count names only from the dedicated material rows so that substring
    // collisions in Japanese names cannot create false matches.
    const materialRows=panel.all().filter(n=>n.attrs['data-material-id']!==undefined);
    const names=materialRows.map(n=>n.text);
    assert.deepEqual(imprints.filter(id=>names.includes(data.materials.get(id).name)).sort(),[...ids].sort(),site.id);
    assert.ok(names.includes(data.materials.get(magicCoreId(site.rank)).name),site.id);
    assert.ok(materialRows.every(n=>n.all().some(x=>x.attrs['data-item-icon'])),site.id);
  }
  assert.equal(total,660);
});

test('first clear UI no longer requires a stone choice; effect quote and three slots unchanged',t=>{
  dom(t);
  const g=game(),node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const state={adventureSelection:[]};
  const first=departureAdventureV4(data,{game:g},node,state,()=>{});
  assert.match(first.panel.text,/刻印石2個確定、原石は抽選/);
  assert.ok(!first.panel.all().some(n=>n.attrs['aria-label']==='刻印素材'||n.attrs['aria-label']==='刻印石'));
  assert.equal(first.quote?.firstStoneChoice,undefined);
  assert.ok(!state.firstStoneChoice);
  assert.match(first.panel.text,/0 \/ 3/);
  g.cleared[node.id]=1;
  const repeat=departureAdventureV4(data,{game:g},node,state,()=>{});
  assert.match(repeat.panel.text,/刻印石1個確定、原石は抽選/);
  assert.equal(repeat.quote?.firstStoneChoice,undefined);
});

test('new site-material sources are disclosed only after the actual site information is purchased',()=>{
  const g=game(),node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const ids=[magicCoreId(node.rank),...magicSiteImprints(node.id)];
  const rows=()=>materialCatalogRows(data,g);
  assert.ok(ids.every(id=>!rows().find(row=>row.id===id)?.sources?.length));
  g.habitatPurchases=[node.id];
  for(const id of ids){
    const row=rows().find(row=>row.id===id);
    assert.deepEqual(row.sources.map(s=>s.siteId),[node.id],id);
  }
});
