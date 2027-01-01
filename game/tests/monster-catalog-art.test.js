import { monsterNameParts, monsterCategory } from '../js/ui/monster-type-icons.js';
import { battleEnemyDetail } from '../js/ui/battle-enemy-detail.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { currentMonsterRole } from '../js/enemy-placement-role.js';
import { makeRare } from '../js/rare-species.js';
import { catalogMonsters } from '../js/monster-catalog.js';
import { enemySpriteUrl, monsterSpriteUrl, battleEnemyArt } from '../js/ui/enemy-sprite.js';
import { monsterCatalogDetail, monsterCatalogView } from '../js/ui/monster-catalog-view.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();

test('公開図鑑の全敵には戦闘と共通の専用画像がある', () => {
  const monsters = catalogMonsters(data);
  assert.ok(monsters.length > 0);
  for (const monster of monsters) {
    const src = monsterSpriteUrl(monster.id);
    assert.ok(src, monster.id);
    assert.ok(existsSync(new URL(src)), monster.id);
    for (const site of data.worldRoutes.nodes.filter(n => n.habitat?.some(entry => entry.id === monster.id))) {
      assert.equal(src, enemySpriteUrl(site.id, monster.id), site.id + '/' + monster.id);
    }
  }
  assert.notEqual(monsterSpriteUrl('map1_old_road_knight'), monsterSpriteUrl('map1_castle_knight'));
});

test('発見済みの画像を一覧と詳細に表示し、未発見の画像は読み込まない', t => {
  class FakeNode {
    constructor(tag, text = '') {
      Object.assign(this, { tag, text, attrs: {}, listeners: {}, children: [] });
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    setAttribute(name, value) { this.attrs[name] = value; }
    get textContent() { return this.text + this.children.map(node => node.textContent).join(''); }
    set textContent(text) { this.text = text; this.children = []; }
  }
  const { document, Node } = globalThis;
  globalThis.document = {
    createElement: tag => new FakeNode(tag),
    createTextNode: text => new FakeNode('#text', text),
  };
  globalThis.Node = FakeNode;
  t.after(() => {
    if (document === undefined) delete globalThis.document;
    else globalThis.document = document;
    if (Node === undefined) delete globalThis.Node;
    else globalThis.Node = Node;
  });

  const game = { catalog: { monsters: ['slime'], defeats: {} } };
  const descendants = node => [node, ...node.children.flatMap(descendants)];
  const nodes = descendants(monsterCatalogView(data, game, {}));
  const images = nodes.filter(node => node.tag === 'img');
  assert.deepEqual(images.map(img => img.attrs.src), [monsterSpriteUrl('slime'), monsterSpriteUrl('slime')]);
  assert.deepEqual(images.map(img => [img.attrs.width, img.attrs.height, img.attrs.alt]),
    [[48, 48, ''], [64, 64, '']]);
  const hidden = nodes.find(node => node.attrs['aria-label'] === '未発見のモンスター');
  assert.equal(hidden.attrs.disabled, '');
  assert.equal(hidden.children[0].textContent, '？');
  assert.deepEqual(monsterCatalogDetail(data, game, data.monsters.get('cave_bat')), []);
  const portrait = nodes.find(node => node.children.includes(images[0]));
  images[0].listeners.error();
  assert.equal(portrait.textContent, '？');
  assert.equal(portrait.children.length, 0);

  // Newly added strong enemies use their own sprite in both views.
  const strong = catalogMonsters(data).find(m=>m.skillProfile?.strongExpansion);
  assert.ok(strong);
  const strongSrc = monsterSpriteUrl(strong.id);
  assert.ok(strongSrc);
  const strongNodes = descendants(monsterCatalogView(data, {catalog:{monsters:[strong.id],defeats:{[strong.id]:1}}}, {selected:strong.id}));
  const strongPortraits=strongNodes.filter(n=>n.className?.includes('monster-catalog-icon'));
  assert.ok(strongPortraits.some(n=>n.textContent==='？'));
  assert.deepEqual(strongNodes.filter(n=>n.tag==='img'&&!n.attrs['data-monster-role']).map(n=>n.attrs.src),[strongSrc,strongSrc]);
  const roleSrc=new URL('../art/items/enemy-roles/strong.png',import.meta.url).href;
  assert.deepEqual(strongNodes.filter(n=>n.tag==='img'&&n.attrs['data-monster-role']==='strong').map(n=>n.attrs.src),[roleSrc,roleSrc]);
  const strongArt=battleEnemyArt(strong.dungeons[0],{monsterId:strong.id,icon:strong.icon});
  assert.deepEqual(strongArt.children.map(n=>[n.attrs.src,n.attrs.width,n.attrs.height]),[[strongSrc,64,64]]);
  assert.equal(battleEnemyArt(strong.dungeons[0],{monsterId:strong.id,icon:strong.icon},{fallbackOnly:true}).textContent,strong.icon);

  const types = list => list.map(n=>n.attrs['data-monster-type']).filter(Boolean);
  const roles = list => list.map(n=>n.attrs['data-monster-role']).filter(Boolean);
  assert.deepEqual(types(nodes), []); // Seen, not yet defeated.
  assert.deepEqual(roles(nodes), []);
  const enemy = {...data.monsters.get('slime'), monsterId:'slime', types:['amorphous','beast']};
  for (const count of [0,1]) {
    const detail = battleEnemyDetail(data, {catalog:{defeats:{slime:count}}}, enemy);
    const parts = monsterNameParts(data, enemy, detail).filter(Boolean);
    assert.equal(parts[count ? 1 : 0].textContent, enemy.name);
    assert.deepEqual(roles(parts.flatMap(descendants)), count ? ['normal'] : []);
    assert.deepEqual(types(parts.flatMap(descendants)), count ? enemy.types : []);
  }
  const atlas = readFileSync(new URL('../art/items/monster-types.png', import.meta.url));
  assert.deepEqual([atlas.readUInt32BE(16),atlas.readUInt32BE(20)], [192,96]);
  const monsters = catalogMonsters(data);
  const sample = new Set([...data.monsterTypes.keys()].map(id=>monsters.find(m=>m.types.includes(id))));
  sample.add(monsters.find(m=>m.types.length===2));
  sample.add(monsters.find(m=>m.isRare));
  const positions = new Set();
  for (const m of sample) {
    const book = {monsters:[m.id], defeats:{[m.id]:1}};
    const all = descendants(monsterCatalogView(data, {catalog:book}, {}));
    assert.deepEqual(types(all), m.types, m.name);
    const title = all.find(n=>n.className==='catalog-monster-title');
    assert.equal(title.children[0].attrs['data-monster-role'], monsterCategory(data,m));
    assert.equal(title.children[1].textContent, m.name);
    assert.deepEqual(types(descendants(title.children[2])), m.types);
    const site = data.worldRoutes.nodes.find(n=>n.habitat?.some(entry=>entry.id===m.id));
    if (site) {
      const [header] = monsterCatalogDetail(data, {catalog:book}, m, {showKind:false, dungeonId:site.id});
      const heading = descendants(header).find(n=>n.tag==='h2');
      assert.deepEqual(types(descendants(heading)), m.types);
      assert.deepEqual(roles(descendants(heading)), [monsterCategory(data,m)]);
    }
    const button = all.find(n=>n.attrs['aria-pressed']==='true' && n.tag==='button');
    assert.deepEqual(types(descendants(button)), []);
    assert.deepEqual(roles(descendants(button)), [monsterCategory(data,m)]);
    assert.ok(button.attrs['aria-label'].includes(title.children[0].attrs.alt));
    for (const n of all.filter(n=>n.attrs['data-monster-type'])) {
      assert.ok(button.attrs['aria-label'].includes(n.attrs.title));
      positions.add(n.attrs.style);
      if (n.attrs['data-monster-type']==='giant') assert.equal(n.attrs.style,'background-position:80% 50%');
    }
  }
  assert.equal(positions.size,18);

  // Current placement classifications, including rare catalog and encounter objects,
  // midbosses, bounty monsters, arena bosses and previously defeated save records.
  const expectedRoles = ['normal','strong','midboss','boss','rare','bounty'];
  const roleSamples = new Map();
  for (const m of monsters) {
    const expected = m.isRare ? 'rare' : currentMonsterRole(data,m.id);
    assert.equal(monsterCategory(data,m),expected,m.id);
    if(!roleSamples.has(expected)) roleSamples.set(expected,m);
  }
  for (const role of expectedRoles) {
    const m=roleSamples.get(role);
    assert.ok(m,role);
    const asset=readFileSync(new URL('../art/items/enemy-roles/'+role+'.png',import.meta.url));
    assert.deepEqual([asset.readUInt32BE(16),asset.readUInt32BE(20),asset[25]], [64,64,6]);
    const actualEnemy=m.isRare?makeRare(m.dungeons[0]):{...m,monsterId:m.id,boss:m.isBoss,bounty:role==='bounty'};
    for (const count of [0,1,5]) {
      const game={catalog:{monsters:[m.id],defeats:{[m.id]:count}}};
      const view=descendants(monsterCatalogView(data,game,{}));
      assert.deepEqual(roles(view),count?[role,role]:[],m.id);
      const parts=monsterNameParts(data,actualEnemy,battleEnemyDetail(data,game,actualEnemy)).filter(Boolean);
      assert.deepEqual(roles(parts.flatMap(descendants)),count?[role]:[],m.id);
      if(count) {
        assert.equal(parts[0].attrs.src.endsWith('/'+role+'.png'),true);
        assert.equal(parts[1].textContent,actualEnemy.name);
      }
    }
  }
  const derived={...enemy,redesignDerived:true};
  assert.deepEqual(roles(monsterNameParts(data,derived,battleEnemyDetail(data,{catalog:{defeats:{slime:5}}},derived)).filter(Boolean).flatMap(descendants)),[]);
});
