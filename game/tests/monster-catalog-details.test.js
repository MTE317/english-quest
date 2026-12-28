import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { catalogSites, catalogEnemyProfiles, catalogAction, catalogAffinityGroups } from '../js/monster-catalog-details.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, battleRewards } from '../js/battle.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { learnMonsterAction } from '../js/monster-knowledge.js';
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
