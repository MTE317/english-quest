import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle} from '../js/dungeon.js';
import {monsterSpriteUrl,enemySpriteUrl} from '../js/ui/enemy-sprite.js';
import {habitatRewardState} from '../js/guild-habitat-rewards.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {monsterCatalogView,monsterCatalogDetail} from '../js/ui/monster-catalog-view.js';
import {makeRare,rareSpecies,rareTurn,rareHit,addRareEncounter,rareDefeat,delayOpeningEscape} from '../js/rare-species.js';
import {rareRewards,addRareCrystals,crystalRows} from '../js/rare-rewards.js';
import {battleRewards,nextTurn} from '../js/battle.js';
import {gearDef} from '../js/character.js';
import {rollBattleLoot} from '../js/loot.js';

const data=await loadLiveData();
const newGame=()=>createNewGame(data,defaultPartySpecs(data));
const sites=data.worldRoutes.nodes.filter(n=>makeRare(n.id));
const siteFor=kind=>sites.find(n=>makeRare(n.id).rare.reward===kind).id;

function sessionFor(site, game=newGame(), storage=new MemoryStorage()) {
  const session=new GameSession({storage});
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:41});
  assert.equal(session.run.rareVersion,1);
  session.updateRun(run=>{
    run.dungeonId=site;
    run.route=data.dungeonFloors.filter(f=>f.dungeonId===site);
    delete run.bounty;
    run.rareRng=1972;
  });
  const battle=startNextBattle(data,session);
  assert.ok(battle.enemies.at(-1).rare);
  const loaded=new GameSession({storage});
  loaded.load(data);
  assert.equal(loaded.run.battle.enemies.at(-1).monsterId,battle.enemies.at(-1).monsterId);
  return loaded;
}

test('配置、出現率境界、8体上限、戦闘番号単位の再抽選防止',()=>{
  assert.equal(sites.length,56);
  assert.equal(rareSpecies.length,12);
  const ids=new Set();
  for (const node of data.worldRoutes.nodes) {
    const e=makeRare(node.id);
    if(e){
      assert.equal(e.star,node.rank);
      ids.add(e.monsterId);
      assert.equal(enemySpriteUrl(node.id,e.monsterId),monsterSpriteUrl(e.monsterId));
      assert.equal(catalogMonsters(data).filter(m=>m.id===e.monsterId).length,1);
    }
    for (const rate of [0,.079999,.08,.99]) {
      const run={rareVersion:1,dungeonId:node.id,worldVisit:1,floor:1,battleIndex:0};
      const enemies=Array.from({length:8},()=>({}));
      addRareEncounter(run,enemies,()=> 'normal',()=>rate);
      assert.equal(enemies.length,8);
      assert.equal(enemies.filter(x=>x.rare).length,Number(!!e && rate<.08));
      const again=[{}];
      addRareEncounter(run,again,()=> 'normal',()=>0);
      assert.equal(again.length,1);
    }
  }
  assert.equal(ids.size,12);
  for (const role of ['strong','midboss','boss','bounty']) {
    addRareEncounter({rareVersion:1,dungeonId:sites[0].id},[{}],()=>role,()=>assert.fail());
  }
  for (const extra of [{},{rareVersion:1,training:true}]) {
    addRareEncounter({...extra,dungeonId:sites[0].id},[{}],()=> 'normal',()=>assert.fail());
  }
});

test('希少種12種の画像は基準Dの48px透過PNGで、図鑑と戦闘の画像を共用する',()=>{
  const images=new Set();
  for (const {id} of rareSpecies) {
    const url=new URL(monsterSpriteUrl(id));
    assert.ok(url.pathname.endsWith('/'+id+'.png'),id);
    const png=readFileSync(url);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25]],[48,48,8,6],id);
    images.add(png.toString('base64'));
  }
  assert.equal(images.size,12);
});

test('全★の報酬表、素材の重複と数量、等級下限、追加AP',()=>{
  for(let star=1;star<=12;star++){
    const {crystal,weights,ap}=rareRewards(star);
    for(const a of [crystal,weights])assert.ok(Math.abs(a.reduce((x,y)=>x+y)-100)<1e-8);
    assert.deepEqual(weights.slice(0,3),[0,0,0]);
    assert.equal(ap,[50,75,100,125,150,175,200,220,240,260,280,300][star-1]);
    const publicRows=crystalRows(data,star);
    assert.equal(publicRows.length,3);
    assert.ok(Math.abs(publicRows.reduce((n,r)=>n+r.chance,0)-1)<1e-9);
    for (const row of publicRows){assert.equal(row.detail,'2回抽選');assert.match(row.name,/星運の魔晶石/);}
    assert.deepEqual(publicRows.map(r=>r.name),['下級','中級','上級'].map(g=>'星運の魔晶石（'+g+'）'));
    const mats={};
    addRareCrystals(star,mats,()=>0);
    addRareCrystals(star,mats,()=>.99999);
    assert.deepEqual(mats,{rarity_crystal_epic:6,rarity_promotion_crystal:2});
  }
});

test('通常報酬の維持、逃走と撃破の区別、同★の装備3点・素材2枠',()=>{
  for (const n of sites) {
    const rare=makeRare(n.id),g=newGame();
    const normal={monsterId:n.habitat.find(m=>data.monsters.get(m.id)?.role==='normal')?.id??n.pool[0],hp:0};
    const loot=extra=>rollBattleLoot(data,structuredClone(g),n.id,1,[normal,...extra],()=>.51);
    const base=loot([]);
    assert.deepEqual(loot([{...rare,hp:0,fled:true}]),base);
    const prize=loot([{...rare,hp:0}]);
    assert.equal(prize.gold,base.gold);
    assert.equal(prize.gear.length,base.gear.length+(rare.rare.reward==='equipment'?3:0));
    for(const item of prize.gear.slice(base.gear.length)){
      assert.equal(gearDef(data,item).star,n.rank);
      assert.ok(!gearDef(data,item).unique);
      assert.ok(['epic','legendary','artifact','origin'].includes(item.rarity));
    }
    if(rare.rare.reward==='crystal')assert.notDeepEqual(prize.materials,base.materials);
  }
});

test('再開した混成戦で逃走を処理し、討伐数・AP・EXPに混入しない',()=>{
  const s=sessionFor(siteFor('ap')), b=s.run.battle, e=b.enemies.at(-1);
  assert.equal(s.game.catalog.rareEncounters[e.monsterId],1);
  b.round=1;b.queue=[{side:'enemy',i:b.enemies.length-1},{side:'ally',i:0}];b.rng=0;
  nextTurn(data,s.game,b);
  assert.ok(e.fled);
  assert.ok(!b.result);
  assert.equal(rareDefeat(b.enemies),undefined);
  const calc=enemies=>battleRewards(data,s.game,{...b,enemies},{dungeonId:s.run.dungeonId});
  assert.deepEqual(calc(b.enemies),calc(b.enemies.slice(0,-1)));
  for(const foe of b.enemies)foe.hp=0;
  b.result='win';
  afterBattle(data,s);
  assert.equal(s.game.catalog.rareEscapes[e.monsterId],1);
  assert.equal(s.game.catalog.defeats[e.monsterId]??0,0);
});

test('APの加算は対象者に1回だけ。討伐と勝利精算',()=>{
  const s=sessionFor(siteFor('ap')), b=s.run.battle,e=b.enemies.at(-1);
  for(const x of b.enemies)x.hp=0;
  b.result='win';
  s.game.party[1].hp=0;
  const base=battleRewards(data,s.game,{...b,enemies:b.enemies.slice(0,-1)},{dungeonId:s.run.dungeonId});
  const {growth}=afterBattle(data,s);
  assert.equal(growth[1].ap,0);
  assert.equal(growth[0].ap,base.ap[0]+rareRewards(e.star).ap);
  assert.equal(s.game.catalog.defeats[e.monsterId],1);
  assert.equal(s.game.catalog.rareEscapes?.[e.monsterId],undefined);
  assert.throws(()=>afterBattle(data,s));
});

test('初巡の順番、束縛と固有行動、戦闘状態の保存',()=>{
  for(const n of sites){
    const e=makeRare(n.id);
    const b={enemies:[e],queue:[{side:'enemy',i:0},{side:'ally',i:2},{side:'ally',i:4},{side:'ally',i:1}]};
    delayOpeningEscape(b);
    assert.equal(b.queue[2].side,'enemy');
    e.statuses.bind={turns:2};
    rareTurn(e,()=>assert.fail());
    assert.equal(e.stayed,1);
    delete e.statuses.bind;
    e.statuses.silence={turns:2};e.statuses.sleep={turns:2};e.statuses.blind={turns:2};
    e.debuffs.spd=[.1,2];
    rareHit(e,1,['light','thunder','blunt','ice']);
    rareTurn(e,()=>false);
    assert.equal(e.breach,true);
    const copy=JSON.parse(JSON.stringify(e));
    rareTurn(copy,()=>true);
    assert.equal(copy.fled,true);
    assert.equal(rareDefeat([copy]),undefined);
  }
});

test('希少種は共通図鑑に表示し、名前・地点は遭遇分だけ開示する', t=>{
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

  const s=sessionFor(siteFor('crystal')), e=s.run.battle.enemies.at(-1);
  const other=rareSpecies.find(m=>m.id!==e.monsterId);
  const catalog=monsterCatalogView(data,s.game,{selected:e.monsterId});
  assert.equal(catalogMonsters(data).length,795);
  assert.ok(catalog.textContent.includes(' / 795種'));
  assert.ok(catalog.textContent.includes(s.run.battle.enemies[0].name));
  assert.ok(catalog.textContent.includes(e.name));
  assert.ok(!catalog.textContent.includes(other.name));
  assert.ok(!catalog.textContent.includes('独立に2回'));
  assert.ok(monsterCatalogView(data,s.game,{}).textContent.includes(e.name));
  for (const m of rareSpecies) {
    const site=sites.find(n=>makeRare(n.id).monsterId===m.id);
    const game={catalog:{monsters:[m.id],defeats:{[m.id]:5},encounterSites:{[m.id]:{[site.id]:[1]}}}};
    const info=monsterCatalogDetail(data,game,m).map(x=>x.textContent).join('');
    assert.ok(info.includes(site.name));
    assert.ok(info.includes({ap:'AP',equipment:'エピック以上',crystal:'独立に2回'}[m.reward]));
    for (const n of sites.filter(n=>n.id!==site.id)) assert.ok(!info.includes(n.name));
  }
});

test('混成戦から再開した希少種が逃げても観測は成立し、討伐時だけ5体目が保存される',()=>{
  const site=siteFor('crystal'), id=makeRare(site).monsterId;
  const node=sites.find(n=>n.id===site);
  for (const fled of [true,false]) {
    const game=newGame(), storage=new MemoryStorage();
    game.worldJourney.seen.push(node.key);
    game.habitatPurchases=[site];
    const ids=node.habitat.map(m=>m.id);
    game.catalog={monsters:ids,defeats:Object.fromEntries(ids.map(k=>[k,5]))};
    if (!fled) {
      game.catalog.monsters.push(id);
      game.catalog.defeats[id]=4;
    }
    const session=sessionFor(site,game,storage), b=session.run.battle;
    b.enemies.at(-1).fled=fled;
    for (const e of b.enemies) e.hp=0;
    b.result='win';
    afterBattle(data,session);
    const restored=new GameSession({storage});
    restored.load(data);
    const rows=habitatRewardState(data,restored.game).sites.get(site);
    assert.equal(rows.find(r=>r.key.endsWith(':observe')).complete,true);
    assert.equal(rows.find(r=>r.key.endsWith(':complete')).complete,!fled);
    assert.equal(restored.game.catalog.defeats[id]??0,fled?0:5);
    assert.equal(restored.game.catalog.rareEncounters[id],1);
  }
});

test('現行通常戦の逃走精算後は希少種も次の遭遇で再抽選する',()=>{
  const s=sessionFor(siteFor('ap'));
  const formation=s.run.route.find(r=>r.floor===s.run.floor).worldEncounter.formation;
  const first=formation.patterns.find(p=>p.id===s.run.battle.enemies[0].formationId);
  assert.ok(first);
  s.run.battle.result='fled';
  afterBattle(data,s);
  assert.equal(s.run.rareSlot,undefined);
  // Single normal composition fixture: ensure the rarity draw, rather than a strong
  // enemy formation's exclusion rule, determines whether the rare appears again.
  s.updateRun(run=>{
    const f=run.route.find(r=>r.floor===run.floor).worldEncounter.formation;
    f.patterns=[first];
    f.counts={[first.count]:1};
    run.rareRng=1972;
  });
  const before=s.run.rareRng;
  startNextBattle(data,s);
  assert.notEqual(s.run.rareRng,before);
  assert.ok(s.run.battle.enemies.at(-1).rare);
});
