import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { habitatRewardState, claimHabitatReward } from '../js/guild-habitat-rewards.js';
import { currentMonsterRole } from '../js/enemy-placement-role.js';
import { catalogMonsters } from '../js/monster-catalog.js';
import { rareSpecies, makeRare } from '../js/rare-species.js';
import { guildHabitatInfo, habitatPrice, buyGuildHabitat, habitatPaidPrice } from '../js/guild-habitat.js';
import { guildHabitatView } from '../js/ui/guild-habitat-view.js';

const data = await loadLiveData({adventureV4:false});
const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
const epic = 'rarity_crystal_epic', gold = 'rarity_crystal_legendary';
const makeGame = () => createNewGame(data, defaultPartySpecs(data));
const fullGame = () => {
  const g = makeGame();
  g.worldJourney.seen = nodes.map(n => n.key);
  g.habitatPurchases = nodes.map(n => n.id);
  const monsters = catalogMonsters(data).map(m=>m.id);
  g.catalog = { monsters, defeats: Object.fromEntries(monsters.map(id => [id, 5])) };
  g.cleared = Object.fromEntries(nodes.map(n => [n.id, 1]));
  return g;
};
const rowsFor = (g, id) => habitatRewardState(data, g).sites.get(id);
const find = (rows, kind) => rows.find(r => r.key.endsWith(':' + kind));
const bossNode = nodes.find(n => currentMonsterRole(data,n.fixedBattles?.[n.battles]?.boss)==='boss');
const noBoss = nodes.find(n => !n.fixedBattles?.[n.battles]?.boss);

test('購入済みの現行出現候補だけを観測・5体討伐の対象にし、未購入の報酬は請求できない', () => {
  const g = fullGame();
  const id = noBoss.id;
  const node = nodes.find(n => n.id === id);
  const monster = node.habitat[0].id;
  g.habitatPurchases = [id];
  g.catalog.defeats[monster] = 4;
  let rows = rowsFor(g, id);
  assert.equal(find(rows, 'observe').complete, true);
  assert.equal(find(rows, 'complete').complete, false);
  assert.equal(find(rows, 'complete').current, find(rows, 'complete').total - 1);
  assert.equal(find(rows, 'boss'), undefined);
  assert.throws(() => claimHabitatReward(data, g, find(rows, 'complete').key), /達成/);
  assert.throws(() => claimHabitatReward(data, g, 'site:' + bossNode.id + ':observe'), /受け取れる/);
  g.catalog.monsters = g.catalog.monsters.filter(key => key !== monster);
  rows = rowsFor(g, id);
  assert.equal(find(rows, 'observe').complete, false);
  assert.equal(find(rows, 'observe').current, find(rows, 'observe').total - 1);
  assert.equal(habitatRewardState(data, g).world.current, 0);
  assert.equal(g.habitatRewardClaims, undefined);
});

test('ボス報酬は現地点の最終戦勝利が必要で、別地点の図鑑討伐数では代用されない', () => {
  const g = fullGame();
  delete g.cleared[bossNode.id];
  assert.equal(find(rowsFor(g, bossNode.id), 'boss').complete, false);
  g.cleared[bossNode.id] = 1;
  assert.equal(find(rowsFor(g, bossNode.id), 'boss').complete, true);
  assert.equal(find(rowsFor(g, noBoss.id), 'boss'), undefined);
});

test('全123地点・20地域の完成分の素材・還元・総合報酬と重複請求禁止を検証', () => {
  const g = fullGame();
  const state = habitatRewardState(data, g);
  assert.equal(state.sites.size, 123);
  assert.equal(state.regions.size, 20);
  assert.equal(state.world.complete, true);
  assert.equal(state.rows.length, 370);
  assert.equal(state.worldAll.complete, true);
  assert.equal(state.worldAll.total, 20);
  const initialGold = g.gold;
  const initial = { ...g.storage.materials };
  const expected = { rarity_crystal_epic: 206, rarity_crystal_legendary: 296,
    rarity_crystal_artifact: 292, rarity_crystal_origin: 171,
    rarity_transfer_crystal: 258, rarity_promotion_crystal: 4 };
  for (const r of state.rows) {
    assert.equal(r.complete, true, r.key);
    claimHabitatReward(data, g, r.key);
    assert.throws(() => claimHabitatReward(data, g, r.key), /受取済/);
  }
  for (const [id, n] of Object.entries(expected))
    assert.equal(g.storage.materials[id], (initial[id] ?? 0) + n, id);
  assert.equal(g.gold, initialGold + 12805300);
  assert.deepEqual(Object.keys(g.storage.materials).filter(id => !Object.hasOwn(initial, id)).sort(), Object.keys(expected).sort());
  assert.equal(g.habitatRewardClaims.length, state.rows.length + 246);
  assert.equal(new Set(g.habitatRewardClaims).size, g.habitatRewardClaims.length);
  assert.ok(habitatRewardState(data, g).rows.every(r => r.claimed));
});

test('未購入の地点を残したMAPや全MAPの完成報酬は獲得できない', () => {
  const g = fullGame();
  const node = nodes[0];
  const region = Number(node.region ?? 1);
  g.habitatPurchases = g.habitatPurchases.filter(id => id !== node.id);
  const s = habitatRewardState(data, g);
  const book = find(s.regions.get(region), 'complete');
  assert.equal(book.current, book.total - 1);
  assert.equal(s.world.complete, false);
  assert.throws(() => claimHabitatReward(data, g, book.key), /達成/);
  assert.throws(() => claimHabitatReward(data, g, s.world.key), /達成/);
});

class Storage {
  constructor() { this.map = new Map(); this.fail = false; }
  getItem(k) { return this.map.get(k) ?? null; }
  setItem(k, v) { if (this.fail) throw new Error('容量不足'); this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
test('町の取引・セーブ再読込・保存失敗時の取り消しを検証', () => {
  const storage = new Storage();
  const s = new GameSession({ storage });
  assert.equal(s.startNew(fullGame()), true);
  const key = 'site:' + noBoss.id + ':observe';
  const before = s.game.storage.materials[epic] ?? 0;
  storage.fail = true;
  assert.throws(() => s.transactTown(g => claimHabitatReward(data, g, key)), /保存/);
  assert.equal(s.game.storage.materials[epic] ?? 0, before);
  assert.equal(s.game.habitatRewardClaims, undefined);
  storage.fail = false;
  s.transactTown(g => claimHabitatReward(data, g, key));
  const restored = new GameSession({ storage });
  restored.load();
  assert.equal(restored.game.storage.materials[epic], before + 2);
  assert.ok(restored.game.habitatRewardClaims.includes(key));
  assert.throws(() => restored.transactTown(g => claimHabitatReward(data, g, key)), /受取済/);
});

test('情報・報酬タブを分離し、地域・ダンジョン選択と報酬の受取を維持する', t => {
  class TestNode {
    constructor(tag, text = '') { this.tag = tag; this.textContent = text; this.children = []; this.attrs = {}; this.events = {}; }
    focus() {}
    append(...children) { this.children.push(...children); }
    setAttribute(key, value) { this.attrs[key] = value; }
    addEventListener(name, fn) { this.events[name] = fn; }
    replaceChildren(...children) { this.children = children; }
    get text() { return this.textContent + this.children.map(c => c.text).join(''); }
    all() { return [this, ...this.children.flatMap(c => c.all())]; }
  }
  const oldDoc = globalThis.document, oldNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = { createElement: tag => new TestNode(tag),
    createElementNS: (_ns, tag) => new TestNode(tag), createTextNode: text => new TestNode('', String(text)) };
  t.after(() => { globalThis.document = oldDoc; globalThis.Node = oldNode; });
  const g = fullGame();
  g.catalog.defeats[noBoss.habitat[0].id] = 4;
  const selection = { dungeon: noBoss.id, region: String(noBoss.region ?? 1) };
  let called = null;
  const render = () => guildHabitatView(data, g, undefined, selection, () => {}, key => {
    called = key; claimHabitatReward(data, g, key);
  });
  const rendered = render();
  const tab=(root,id)=>root.all().find(n=>n.attrs.id==='habitat-tab-'+id);
  const picker=rendered.all().find(n=>n.attrs['aria-label']==='ダンジョン情報のダンジョン');
  assert.ok(picker);
  assert.equal(picker.children.find(n=>n.attrs['data-dungeon-id']===noBoss.id).attrs['aria-pressed'],'true');
  assert.ok(!rendered.all().some(n=>n.attrs['aria-label']==='ダンジョン情報の購入状態'));
  assert.equal(tab(rendered,'info').attrs['aria-selected'],'true');
  assert.match(rendered.text, /図鑑 4\/5/);
  assert.doesNotMatch(rendered.text, /全モンスター観測の報酬を受け取る|未達成|ダンジョン別報酬/);
  assert.equal(rendered.all().filter(n=>String(n.className??'').includes('habitat-claim')).length,0);
  const ready=habitatRewardState(data,g).rows.filter(r=>r.complete&&!r.claimed).length;
  assert.equal(tab(rendered,'rewards').text,'報酬受取（'+ready+'）');
  tab(rendered,'rewards').events.click();
  assert.equal(tab(rendered,'rewards').attrs['aria-selected'],'true');
  assert.doesNotMatch(rendered.text,/図鑑 4\/5|出やすい装備/);
  assert.ok(!rendered.all().some(n=>n.attrs['aria-label']==='生息モンスター一覧'));
  assert.match(rendered.text,/ダンジョン別報酬/);
  assert.match(rendered.text,/リュミナ平原の調査報酬/);
  assert.match(rendered.text,/最初の5地域の図鑑完成/);
  assert.match(rendered.text,/全20地域の図鑑完成/);
  assert.doesNotMatch(rendered.text,/調査費還元|調査還元/);
  assert.doesNotMatch(rendered.text,/MAP|ワールドストーン/);
  const site = rendered.all().find(n=>n.attrs['data-dungeon-id']===noBoss.id);
  assert.ok(site);
  assert.ok(site.all().some(n=>n.text===habitatPrice(data,noBoss.id).toLocaleString('ja-JP')+' G'));
  assert.match(site.text,/未達成/);
  const regionalSites=nodes.filter(n=>String(n.region??1)===selection.region);
  assert.deepEqual(new Set(rendered.all().filter(n=>n.attrs['data-dungeon-id']).map(n=>n.attrs['data-dungeon-id'])),new Set(regionalSites.map(n=>n.id)));
  const button = site.all().find(n => n.tag === 'button' && n.attrs['aria-label'] === '全モンスター観測の報酬を受け取る');
  assert.ok(button);
  button.events.click();
  assert.equal(called,'site:'+noBoss.id+':observe');
  const after=render();
  assert.match(after.all().find(n=>n.attrs['data-dungeon-id']===noBoss.id).text,/受取済/);
  assert.equal(tab(after,'rewards').text,'報酬受取（'+(ready-1)+'）');
  assert.equal(tab(after,'rewards').attrs['aria-selected'],'true');
  const other=String(nodes.find(n=>String(n.region??1)!==selection.region).region);
  after.all().find(n=>n.attrs['aria-label']==='報酬の地域').events.change({target:{value:other}});
  assert.equal(selection.rewardRegion,other);
  assert.equal(selection.dungeon,noBoss.id);
  assert.notEqual(selection.region,other);
  assert.ok(!after.all().some(n=>n.attrs['data-dungeon-id']===noBoss.id));
  tab(after,'info').events.click();
  assert.match(after.text,/図鑑 4\/5/);
  assert.equal(selection.dungeon,noBoss.id);
  assert.ok(!after.all().some(n=>n.attrs['aria-label']==='報酬の地域'));
  tab(after,'rewards').events.click();
  assert.equal(selection.rewardRegion,other);
  g.habitatPurchases=[noBoss.id];
  const limited=render();
  limited.all().find(n=>n.attrs['aria-label']==='報酬の地域').events.change({target:{value:selection.region}});
  assert.deepEqual(limited.all().filter(n=>n.attrs['data-dungeon-id']).map(n=>n.attrs['data-dungeon-id']),[noBoss.id]);
  g.habitatPurchases=[];
  const empty=render();
  assert.match(empty.text,/購入済みのダンジョン情報がありません/);
  assert.equal(empty.all().filter(n=>String(n.className??'').includes('habitat-claim')).length,0);
  g.habitatPurchases=nodes.map(n=>n.id);

  const rare = rareSpecies.find(m=>m.dungeons.length>1);
  const [first,second] = rare.dungeons;
  const node = nodes.find(n=>n.id===second);
  const habitat = () => guildHabitatView(data,g,undefined,{dungeon:second,region:String(node.region??1)},()=>{});
  g.catalog.monsters=g.catalog.monsters.filter(id=>id!==rare.id);
  const unknown=habitat();
  assert.match(unknown.text,/？？？/);
  assert.ok(!unknown.text.includes(rare.name) && !unknown.text.includes('希少種'));
  assert.ok(!unknown.all().some(el=>el.attrs.src?.includes(rare.id)));
  g.catalog.monsters.push(rare.id);
  g.catalog.encounterSites={[rare.id]:{[first]:[1]}};
  const known=habitat();
  const entry=known.all().find(el=>el.tag==='button' && el.text.includes(rare.name));
  assert.match(entry.text,/図鑑完成/);
  assert.ok(entry.all().some(el=>el.attrs.src?.includes(rare.id)));
  entry.events.click();
  assert.ok(known.text.includes('★'+node.rank+' '+node.name));
  assert.ok(!known.text.includes('★'+makeRare(first).star+' '+data.dungeons.get(first).name));
});

test('不正な所持数や受取記録では素材も記録も変更しない', () => {
  const g = fullGame();
  const key = 'site:' + noBoss.id + ':observe';
  g.storage.materials[epic] = Number.MAX_SAFE_INTEGER;
  const before = JSON.stringify(g.storage.materials);
  assert.throws(() => claimHabitatReward(data, g, key), /不正/);
  assert.equal(JSON.stringify(g.storage.materials), before);
  assert.equal(g.habitatRewardClaims, undefined);
  g.habitatRewardClaims = {};
  assert.throws(() => claimHabitatReward(data, g, key), /受取記録/);
});

test('氷原・樹海・塩原の完成報酬は独立し、最初の5地域の達成条件と受取記録を変えない',()=>{
  const game=fullGame();
  const firstFive=nodes.filter(n=>(n.region??1)<=5).map(n=>n.id);
  game.habitatPurchases=[...firstFive];
  const before=habitatRewardState(data,game);
  assert.equal(before.world.total,5);
  assert.equal(before.world.complete,true);
  assert.equal(before.worldAll.complete,false);
  assert.throws(()=>claimHabitatReward(data,game,before.worldAll.key),/達成/);
  assert.equal(find(before.regions.get(6),'complete').complete,false);
  assert.equal(find(before.regions.get(7),'complete').complete,false);
  claimHabitatReward(data,game,before.world.key);
  game.habitatPurchases=nodes.map(n=>n.id);
  const after=habitatRewardState(data,game);
  assert.equal(after.world.claimed,true);
  assert.equal(find(after.regions.get(6),'complete').total,6);
  assert.equal(find(after.regions.get(6),'boss').total,3);
  assert.equal(find(after.regions.get(6),'complete').complete,true);
  assert.equal(find(after.regions.get(7),'boss').total,4);
  assert.equal(find(after.regions.get(7),'complete').complete,true);
  assert.equal(find(after.regions.get(8),'boss').total,2);
  assert.equal(find(after.regions.get(8),'complete').total,4);
  assert.equal(find(after.regions.get(8),'complete').complete,true);
  assert.equal(find(after.regions.get(9),'boss').total,3);
  assert.equal(find(after.regions.get(9),'complete').total,6);
  assert.equal(find(after.regions.get(9),'complete').complete,true);
  assert.equal(find(after.regions.get(18),'boss').total,2);
  assert.equal(find(after.regions.get(18),'complete').total,5);
  assert.equal(find(after.regions.get(18),'complete').complete,true);
  assert.equal(find(after.regions.get(19),'boss').total,2);
  assert.equal(find(after.regions.get(19),'complete').total,4);
  assert.equal(find(after.regions.get(19),'complete').complete,true);
  assert.equal(find(after.regions.get(20),'boss').total,2);
  assert.equal(find(after.regions.get(20),'complete').total,4);
  assert.equal(find(after.regions.get(20),'complete').complete,true);
  assert.throws(()=>claimHabitatReward(data,game,before.world.key),/受取済/);
});

test('全123地点の生息枠で希少種を1枠ずつ加え、未観測なら他の敵と同じ匿名枠にする', () => {
  const g = fullGame();
  const observed = new Set();
  let added = 0;
  for (const node of nodes) {
    const rare = makeRare(node.id);
    const ordinary = new Set(node.habitat.map(m=>m.id));
    const {slots} = guildHabitatInfo(data,g,node.id);
    assert.equal(slots.length, ordinary.size + Number(!!rare), node.id);
    if (!rare) continue;
    const id = rare.monsterId;
    added++;
    observed.add(id);
    assert.ok(!ordinary.has(id));
    const index = slots.findIndex(s=>s.encounteredId===id);
    assert.ok(index>=0);
    const unseen = {...g,catalog:{monsters:g.catalog.monsters.filter(m=>m!==id)}};
    const hidden = guildHabitatInfo(data,unseen,node.id).slots;
    assert.deepEqual(hidden, slots.map((s,i)=>i===index ? {...s,encounteredId:null} : s));
    assert.deepEqual(hidden[index], {seasonNames:'通年',inSeason:true,encounteredId:null,hasLockedRecipe:false});
  }
  assert.equal(added,56);
  assert.equal(observed.size,12);
});

test('同種の観測と5体討伐を全配置先・地域・総合報酬へ反映し、旧受取記録は保持する', () => {
  const g = fullGame();
  const {id,dungeons} = rareSpecies.find(m=>m.dungeons.length>1);
  const site = dungeons[0], region = nodes.find(n=>n.id===site).region ?? 1;
  const completed = habitatRewardState(data,g);
  const oldKey = find(completed.sites.get(site),'complete').key;
  g.habitatRewardClaims = [oldKey];
  g.catalog.monsters = g.catalog.monsters.filter(m=>m!==id);
  delete g.catalog.defeats[id];
  const unseen = habitatRewardState(data,g);
  for (const node of nodes) {
    const affected = dungeons.includes(node.id);
    for (const kind of ['observe','complete']) {
      const r = find(unseen.sites.get(node.id),kind);
      assert.equal(r.total-r.current,Number(affected),node.id);
    }
    assert.deepEqual(find(unseen.sites.get(node.id),'boss'),find(completed.sites.get(node.id),'boss'));
  }
  assert.equal(find(unseen.regions.get(region),'observe').complete,false);
  assert.equal(find(unseen.sites.get(site),'complete').claimed,true);
  assert.throws(()=>claimHabitatReward(data,g,oldKey),/受取済/);
  g.catalog.monsters.push(id);
  g.catalog.defeats[id]=4;
  const partial = habitatRewardState(data,g);
  assert.equal(find(partial.regions.get(region),'observe').complete,true);
  assert.equal(find(partial.regions.get(region),'complete').complete,false);
  assert.equal(partial.world.complete,false);
  assert.throws(()=>claimHabitatReward(data,g,partial.world.key),/達成/);
  g.catalog.defeats[id]=5;
  const done = habitatRewardState(data,g);
  assert.ok(done.rows.every(r=>r.complete));
  assert.throws(()=>claimHabitatReward(data,g,oldKey),/受取済/);
  claimHabitatReward(data,g,done.world.key);
  assert.deepEqual(g.habitatRewardClaims,[oldKey,done.world.key]);
});

test('購入額を保存し、価格が変わっても実支払額の全額観測報酬と3倍完成報酬を獲得する', () => {
  const g = fullGame(), id = noBoss.id;
  g.habitatPurchases = [];
  const fees = data.balance.guild_habitat.fees;
  const old = fees[id];
  const start = g.gold;
  try {
    fees[id] = 401;
    assert.equal(buyGuildHabitat(data,g,id),true);
    assert.equal(g.gold,start-401);
    assert.equal(g.habitatPurchasePrices[id],401);
    fees[id] = 1000;
    assert.equal(habitatPaidPrice(data,g,id),401);
    const storage = new Storage(), session = new GameSession({ storage });
    assert.equal(session.startNew(g),true);
    const reward = find(rowsFor(session.game,id),'complete');
    const before = structuredClone(session.game);
    storage.fail = true;
    assert.throws(()=>session.transactTown(g=>claimHabitatReward(data,g,reward.key)),/保存/);
    assert.deepEqual(session.game,before);
    storage.fail = false;
    session.transactTown(g=>claimHabitatReward(data,g,reward.key));
    const loaded = new GameSession({storage}); loaded.load();
    assert.equal(loaded.game.gold,start-401+1203);
    assert.equal(loaded.game.habitatPurchasePrices[id],401);
    assert.ok(loaded.game.habitatRewardClaims.includes('site:'+id+':complete-gold'));
    assert.throws(()=>loaded.transactTown(g=>claimHabitatReward(data,g,reward.key)),/受取済/);
    assert.throws(()=>loaded.transactTown(g=>claimHabitatReward(data,g,'site:'+id+':refund')),/受け取れる|受取済/);
    const observe = find(rowsFor(loaded.game,id),'observe');
    loaded.transactTown(g=>claimHabitatReward(data,g,observe.key));
    assert.equal(loaded.game.gold,start+1203);
    assert.ok(loaded.game.habitatRewardClaims.includes('site:'+id+':observe-gold'));
    assert.throws(()=>loaded.transactTown(g=>claimHabitatReward(data,g,observe.key)),/受取済/);
  } finally { fees[id] = old; }
});

test('以前の受取記録に応じてGだけ追加し、半額受取済みなら観測分から差し引く', () => {
  const id = noBoss.id, prefix = 'site:'+id+':';
  for (const formerRefund of [false,true]) {
    const g = fullGame();
    // Even without a record of the actual price, current v5 saves retain purchase rights.
    if (formerRefund) g.habitatPurchasePrices = {[id]:401};
    const price = formerRefund ? 401 : habitatPrice(data,id);
    g.habitatRewardClaims = [prefix+'observe',prefix+'complete','world:map1-5:complete',
      ...(formerRefund ? [prefix+'refund'] : [])];
    const before = structuredClone(g);
    // Respect previous achievement even if the current monster list changes.
    const monster=noBoss.habitat[0].id;
    g.catalog.monsters=g.catalog.monsters.filter(m=>m!==monster);
    delete g.catalog.defeats[monster];
    const observe= find(rowsFor(g,id),'observe-gold');
    const book= find(rowsFor(g,id),'complete-gold');
    assert.equal(observe.complete,true);
    assert.equal(observe.gold,price-(formerRefund?Math.floor(price/2):0));
    assert.equal(book.complete,true);
    assert.equal(book.gold,price*3);
    for(const reward of [observe,book]){
      assert.deepEqual(claimHabitatReward(data,g,reward.key),[{id:'gold',name:'ゴールド',count:reward.gold}]);
      assert.throws(()=>claimHabitatReward(data,g,reward.key),/受取済/);
    }
    assert.deepEqual(g.storage.materials,before.storage.materials);
    assert.deepEqual(g.habitatPurchases,before.habitatPurchases);
    assert.equal(g.gold,before.gold+observe.gold+book.gold);
    assert.deepEqual(g.habitatRewardClaims,[...before.habitatRewardClaims,observe.key,book.key]);
    for(const kind of ['observe','complete']){
      assert.equal(find(rowsFor(g,id),kind).claimed,true);
      assert.equal(find(rowsFor(g,id),kind+'-gold'),undefined);
      assert.throws(()=>claimHabitatReward(data,g,prefix+kind),/受取済/);
    }
  }
});

test('以前に完成だけ先に受取済みの場合でも観測の素材と差額、完成追加Gを一度ずつ獲得する',()=>{
  const g=fullGame(), id=noBoss.id, prefix='site:'+id+':';
  g.habitatRewardClaims=[prefix+'complete',prefix+'refund'];
  const price=habitatPrice(data,id), initial=g.gold, materials={...g.storage.materials};
  const rows=rowsFor(g,id);
  const observe=find(rows,'observe'), book=find(rows,'complete-gold');
  assert.equal(observe.gold,price-Math.floor(price/2));
  assert.equal(book.gold,price*3);
  claimHabitatReward(data,g,book.key);
  claimHabitatReward(data,g,observe.key);
  assert.equal(g.gold,initial+observe.gold+book.gold);
  assert.equal(g.storage.materials[epic],(materials[epic]??0)+2);
  assert.deepEqual(g.habitatRewardClaims,[prefix+'complete',prefix+'refund',book.key,observe.key,prefix+'observe-gold']);
});

test('全地点の観測は購入額、完成は難易度に応じた3・4・5倍、ボス・地域・世界はGなし',()=>{
  const g=fullGame(), state=habitatRewardState(data,g);
  let observation=0, completion=0;
  for(const n of nodes){
    const rows=state.sites.get(n.id), price=habitatPrice(data,n.id);
    const observe=find(rows,'observe'), book=find(rows,'complete');
    assert.equal(observe.gold,price,n.id);
    assert.equal(book.gold,price*(n.rank<=4?3:n.rank<=8?4:5),n.id);
    assert.equal(find(rows,'boss')?.gold,undefined,n.id);
    observation+=observe.gold;completion+=book.gold;
  }
  assert.equal(observation,2219700);assert.equal(completion,10585600);
  assert.ok(state.rows.filter(r=>!r.key.startsWith('site:')).every(r=>!r.gold));
});

test('未完成・未購入・所持金上限超過の還元を拒否し、素材も記録も変更しない',()=>{
  const g=fullGame(), id=noBoss.id, key='site:'+id+':complete';
  g.catalog.defeats[noBoss.habitat[0].id]=4;
  const before=structuredClone(g);
  assert.throws(()=>claimHabitatReward(data,g,key),/達成/);
  assert.deepEqual(g,before);
  g.catalog.defeats[noBoss.habitat[0].id]=5;
  g.gold=Number.MAX_SAFE_INTEGER;
  const large=structuredClone(g);
  assert.throws(()=>claimHabitatReward(data,g,key),/所持金/);
  assert.deepEqual(g,large);
  g.habitatPurchases=g.habitatPurchases.filter(x=>x!==id);
  assert.throws(()=>claimHabitatReward(data,g,key),/受け取れる/);
  assert.throws(()=>claimHabitatReward(data,g,'site:'+id+':refund'),/受け取れる/);
});

test('★7〜12の観測・ボス・全図鑑報酬は承認済みの段階別素材になっている',()=>{
  const g=fullGame(), state=habitatRewardState(data,g);
  const red='rarity_crystal_artifact', rainbow='rarity_crystal_origin', transfer='rarity_transfer_crystal';
  for(const n of nodes.filter(n=>n.rank>=7)){
    const rows=state.sites.get(n.id), boss=find(rows,'boss');
    assert.deepEqual(find(rows,'observe').materials,{[gold]:1});
    if(boss) assert.deepEqual(boss.materials,{[red]:n.rank<=9?1:2});
    assert.deepEqual(find(rows,'complete').materials,{[red]:3,[rainbow]:n.rank<=8?1:n.rank<=10?2:3,[transfer]:2});
  }
});
