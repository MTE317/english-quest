import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData, loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { catalogSites, catalogEnemyProfiles, catalogAction, catalogAffinityGroups } from '../js/monster-catalog-details.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, battleRewards } from '../js/battle.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { learnMonsterAction } from '../js/monster-knowledge.js';
import { makeRare, rareSpecies } from '../js/rare-species.js';
import { monsterCatalogDetail } from '../js/ui/monster-catalog-view.js';

function installCatalogDom() {
  // Minimal DOM for rendering the actual catalog, without a browser.
  class FakeNode {
    constructor(value=''){this.value=value;this.children=[];}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(){}
    addEventListener(){}
    get textContent(){return this.value+this.children.map(c=>c.textContent).join(' ');}
    set textContent(v){this.value=v;this.children=[];}
  }
  const previous={Node:globalThis.Node,document:globalThis.document};
  globalThis.Node=FakeNode;
  globalThis.document={createElement:()=>new FakeNode(),createTextNode:v=>new FakeNode(String(v))};
  return previous;
}

test('図鑑の行動・能力は公開遠征の現行値と一致し、未遭遇地点を追加しない',async()=>{
  const data=await loadLiveData(), monster=data.monsters.get('pollen_bug');
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  assert.ok(monster&&node);
  const game={catalog:{monsters:[monster.id],encounterSites:{[monster.id]:{[node.id]:[1]}}},
    worldJourney:{seen:data.worldRoutes.nodes.map(n=>n.key)}};
  const sites=catalogSites(data,game,monster);
  assert.deepEqual(sites.map(s=>s.id),[node.id]);
  assert.equal(sites[0].observed,true);
  const p=catalogEnemyProfiles(data,monster,sites[0])[0];
  const pin={};pinEnemyStatPreview(data,pin);
  const live=encounterStatsForRun(data,pin);
  const actual=makeEnemy(live,monster.id,{dungeonId:node.id});
  assert.equal(p.enemy.maxHp,actual.maxHp);
  assert.equal(p.enemy.lv,actual.lv);
  const basic=catalogAction(data,p.skills.find(s=>s.basic));
  assert.equal(basic.name,'花羽の風');
  assert.equal(basic.type,'魔法');
  assert.equal(basic.element,'風');
  assert.ok(p.skills.some(s=>catalogAction(data,s).statuses.includes('麻痺')));
  const old={catalog:{monsters:[monster.id]},worldJourney:{seen:[node.key]}};
  assert.equal(catalogSites(data,old,monster)[0].observed,false);
  assert.deepEqual(monsterCatalogDetail(data,{catalog:{monsters:[]}},monster),[]);
  const previous = installCatalogDom();
  try {
    const view=count=>{
      game.catalog.defeats={[monster.id]:count};
      return monsterCatalogDetail(data,game,monster).filter(Boolean).map(n=>n.textContent).join(' ');
    };
    assert.doesNotMatch(view(0),/花羽の風|しびれ花粉|魔素/);
    assert.doesNotMatch(view(5),/花羽の風|しびれ花粉/);
    learnMonsterAction(game,p.enemy,p.skills.find(s=>s.basic));
    assert.match(view(0),/花羽の風/);
    assert.doesNotMatch(view(2),/しびれ花粉|魔素/);
    learnMonsterAction(game,p.enemy,p.skills.find(s=>s.name==='しびれ花粉'));
    assert.match(view(0),/しびれ花粉/);
    assert.doesNotMatch(view(3),/戦闘AP|基礎AP/);
    assert.doesNotMatch(view(4),/魔素/);
    assert.doesNotMatch(view(5),/魔素/);
    assert.match(view(5),/ダンジョンごとの勝利時抽選/);
    assert.doesNotMatch(view(5),/盗品候補/);
    assert.match(view(5),/共通装備2〜4点/);
    assert.doesNotMatch(view(5),/エンチャント粉/);
  } finally {
    globalThis.Node=previous.Node;
    globalThis.document=previous.document;
  }
});

test('全解放後だけ通常を集約し、部分判明時は確認した属性名を残す',()=>{
  const groups={strongWeak:[],weak:[],resist:[],immune:[],normal:['風','水']};
  assert.deepEqual(catalogAffinityGroups(groups,false)[0].names,['風','水']);
  assert.deepEqual(catalogAffinityGroups(groups,true)[0].names,['すべて']);
  groups.weak=['炎'];
  groups.resist=['氷'];
  assert.deepEqual(catalogAffinityGroups(groups,true).map(r=>[r.symbol,r.label,r.names]),
    [['◎','弱点',['炎']],['△','耐性',['氷']],['〇','通常',['その他']]]);
});

test('全公開地点の図鑑APは敵1体の戦闘APと一致し、闘技場には表示しない', async () => {
  const data = await loadLiveData(), game = createNewGame(data, defaultPartySpecs(data));
  const previous = installCatalogDom();
  const view = (monster, dungeonId) => {
    game.catalog = {monsters:[monster.id], defeats:{[monster.id]:4}};
    return monsterCatalogDetail(data,game,monster,{dungeonId}).filter(Boolean).map(n=>n.textContent).join(' ');
  };
  try {
    const ids = new Set();
    for (const site of data.worldRoutes.nodes.filter(n => !n.pending && n.rank)) {
      for (const {id} of site.habitat) {
        const monster = data.monsters.get(id);
        const [profile] = catalogEnemyProfiles(data,monster,{...site,star:site.rank,floors:[]});
        const b = createBattle(data,game,{enemies:[profile.enemy],seed:9});
        const ap = battleRewards(data,game,b,{dungeonId:site.id}).ap[0];
        const text = view(monster,site.id);
        assert.equal(Number(text.match(/戦闘AP\s*(\d+)/)?.[1]), ap, site.id + ' ' + id);
        assert.match(text,/1戦につき1回/);
        assert.doesNotMatch(text,/基礎AP/);
        ids.add(id);
      }
    }
    assert.ok(ids.size >= 240);
    game.worldJourney = {};
    game.cleared = {};
    assert.match(view(data.monsters.get('slime')), /戦闘AP\s*12/);
    assert.doesNotMatch(view([...data.monsters.values()].find(m=>m.arenaOnly)),/戦闘AP|基礎AP/);
  } finally {
    globalThis.Node = previous.Node;
    globalThis.document = previous.document;
  }
});

test('回避率は討伐4回で解放し、選択地点の戦闘値を%で表示する',async()=>{
  const data=await loadPublicGameData();
  const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
  const candidates=new Map();
  for(const site of nodes) {
    for(const {id} of site.habitat??[]) {
      const monster=data.monsters.get(id);
      if(!monster||monster.arenaOnly)continue;
      const [p]=catalogEnemyProfiles(data,monster,{...site,star:site.rank,floors:[]});
      if(!p)continue;
      const rows=candidates.get(id)??[];
      rows.push({site,monster,evasion:p.enemy.evasion});
      candidates.set(id,rows);
    }
  }
  const all=[...candidates.values()].flat();
  const zero=all.find(x=>x.evasion===0);
  const nonzero=all.find(x=>x.evasion>0);
  const multi=[...candidates.values()].find(rows=>new Set(rows.map(r=>r.evasion)).size>1);
  assert.ok(zero&&nonzero&&multi,'0%、正の回避率、地点差のある敵が存在する');
  const previous=installCatalogDom();
  try {
    const view=(row,count)=>{
      const {monster,site}=row;
      const game={catalog:{monsters:[monster.id],defeats:{[monster.id]:count},encounterSites:{[monster.id]:{[site.id]:[1]}}}};
      return monsterCatalogDetail(data,game,monster,{dungeonId:site.id}).filter(Boolean).map(n=>n.textContent).join(' ');
    };
    const format=value=>Math.round(value*1000)/10+'%';
    for(const row of [zero,nonzero,...multi]){
      for(const count of [0,1,3])assert.match(view(row,count),new RegExp('回避率\\s*未解放（討伐 '+count+'/4）'));
      assert.match(view(row,4),new RegExp('回避率\\s*'+format(row.evasion).replace('.','\\.')+'(?:\\s|$)'));
    }
    const arena=[...data.monsters.values()].find(m=>m.arenaOnly);
    const arenaGame={catalog:{monsters:[arena.id],defeats:{[arena.id]:4}}};
    const arenaView=monsterCatalogDetail(data,arenaGame,arena).filter(Boolean).map(n=>n.textContent).join(' ');
    assert.match(arenaView,/回避率\s*0%/);
    const noSiteGame={catalog:{monsters:[nonzero.monster.id],defeats:{[nonzero.monster.id]:4}}};
    const noSiteView=monsterCatalogDetail(data,noSiteGame,nonzero.monster).filter(Boolean).map(n=>n.textContent).join(' ');
    assert.match(noSiteView,/回避率\s*—/);
  } finally {
    globalThis.Node=previous.Node;
    globalThis.document=previous.document;
  }
});

test('希少種の回避率も討伐4回で解放され、地点の能力値と一致する',async()=>{
  const data=await loadPublicGameData();
  const site=data.worldRoutes.nodes.find(n=>!n.pending&&makeRare(n.id)?.evasion>0);
  assert.ok(site);
  const enemy=makeRare(site.id),monster=rareSpecies.find(m=>m.id===enemy.monsterId);
  assert.ok(monster);
  const game={catalog:{monsters:[monster.id],defeats:{[monster.id]:3},encounterSites:{[monster.id]:{[site.id]:[1]}}}};
  const previous=installCatalogDom();
  try{
    const view=()=>monsterCatalogDetail(data,game,monster,{dungeonId:site.id}).filter(Boolean).map(n=>n.textContent).join(' ');
    assert.doesNotMatch(view(),/回避率/);
    game.catalog.defeats[monster.id]=4;
    assert.match(view(),new RegExp('回避率\\s*'+(Math.round(enemy.evasion*1000)/10)+'%'));
  }finally{
    globalThis.Node=previous.Node;
    globalThis.document=previous.document;
  }
});
