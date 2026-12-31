import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown} from '../js/dungeon.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {magicStoneContext} from '../js/magic-stone-town.js';
import {quoteMagicStoneCraft} from '../js/magic-stone-transactions.js';
import {magicStoneRecipeUnlockStar,magicStoneReturnedStar,pendingMagicStoneRecipeNotice,
  recordMagicStoneRecipeReturn,assertMagicStoneRecipeProgress} from '../js/magic-stone-unlocks.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {magicMaterialPresentation,revealedUniqueMaterialSites} from '../js/ui/magic-material-disclosure.js';
import {recipeRows} from '../js/ui/stone-view.js';
import {magicStoneCatalogView} from '../js/ui/new-equipment-view.js';
import {showReturnNotices} from '../js/ui/return-notices.js';

const data=await loadPublicGameData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const nodes=data.worldRoutes.nodes;
const main=star=>nodes.find(n=>n.rank===star&&data.worldDiscovery.kindByKey[n.key]==='main');
const recipe=id=>data.magicStoneRecipesV1.get(id);
const open=(g,node)=>{
  const stone=data.worldRoutes.stones.find(x=>x.region===(node.region??1));
  g.worldJourney.stones=[...new Set([...g.worldJourney.stones,stone.id])];
  g.worldJourney.seen=[...new Set([...g.worldJourney.seen,node.key])];
  return stone;
};
class QuotaStorage extends MemoryStorage {
  fail=false;
  setItem(key,value){if(this.fail&&key===SAVE_KEY)throw Error('QuotaExceededError');super.setItem(key,value);}
}
function fixture(node,{old=false}={}){
  const game=fresh();game.gold=1000000;game.items.return_feather=3;
  if(old)delete game.magicStoneRecipeProgress;
  const stone=open(game,node),storage=new QuotaStorage(),session=new GameSession({storage});
  assert.ok(session.startNew(game));
  normalizeSessionGame(data,session);
  startRun(data,session,{worldStoneId:stone.id,dungeonId:node.id,stoneId:'00',seed:12345});
  if(old)session.updateRun((run,g)=>{delete g.magicStoneRecipeProgress;delete run.snapshot.magicStoneRecipeProgress;});
  return {session,storage,stone};
}
function clear(session){
  for(let n=0;session.run.state!=='cleared';n++){
    assert.ok(n<30);
    startNextBattle(data,session);
    if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
    session.run.battle.result='win';
    for(const enemy of session.run.battle.enemies)enemy.hp=0;
    afterBattle(data,session);
    flushPendingLoot(data,session);
  }
}
function rollback(storage,session,action){
  const before=structuredClone(session.state),raw=storage.getItem(SAVE_KEY);
  storage.fail=true;try{
    assert.throws(action,/保存できなかった/);
    assert.deepEqual(session.state,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }finally{storage.fail=false;}
}

test('現行738品の素材基準★と工房の累計を照合。未解放なら素材・Gを持っていても制作できない',()=>{
  const game=fresh(),counts=Array(12).fill(0);
  for(const item of magicStoneCatalog.listItems())counts[magicStoneRecipeUnlockStar(recipe(item.itemId))-1]++;
  assert.deepEqual(counts,[42,100,46,38,106,65,51,44,91,72,36,47]);
  assert.equal(recipeRows(game,magicStoneContext(data,game),{}).length,42);
  const locked='gem_blade_elem_fire_low',r=recipe(locked);
  game.gold=r.gold;
  for(const m of r.options[0])game.storage.materials[m.id]=m.qty;
  open(game,main(12));game.party[0].lv=120;
  const fields={itemId:locked,recipeIndex:0,qty:1};
  assert.throws(()=>quoteMagicStoneCraft(game,magicStoneContext(data,game),fields),/まだ解放/);
  for(let star=1,total=0;star<=12;star++){
    game.magicStoneRecipeProgress={star,pendingFrom:null};total+=counts[star-1];
    assert.equal(recipeRows(game,magicStoneContext(data,game),{}).length,total);
  }
  assert.ok(quoteMagicStoneCraft(game,magicStoneContext(data,game),fields).affordable);
});

test('対象★の途中帰還は精算成功時に一度だけ解放し、保存失敗・再開・再帰還を安全に扱う',()=>{
  const node=main(2),{session,storage,stone}=fixture(node);
  assert.equal(magicStoneReturnedStar(data,session.game),1);
  assert.equal(pendingMagicStoneRecipeNotice(data,session.game),null);
  rollback(storage,session,()=>returnToTown(data,session,'return_feather'));
  returnToTown(data,session,'return_feather');
  assert.equal(session.game.cleared?.[node.id]??0,0);
  assert.equal(session.game.items.return_feather,2);
  assert.deepEqual(session.game.magicStoneRecipeProgress,{star:2,pendingFrom:1});
  assert.deepEqual(pendingMagicStoneRecipeNotice(data,session.game),{fromStar:2,toStar:2,count:100});
  const resumed=new GameSession({storage});normalizeSessionGame(data,resumed);
  assert.deepEqual(pendingMagicStoneRecipeNotice(data,resumed.game),{fromStar:2,toStar:2,count:100});
  resumed.transactTown(g=>{g.magicStoneRecipeProgress.pendingFrom=null;});
  startRun(data,resumed,{worldStoneId:stone.id,dungeonId:node.id,stoneId:'00',seed:12345});
  returnToTown(data,resumed,'return_feather');
  assert.deepEqual(resumed.game.magicStoneRecipeProgress,{star:2,pendingFrom:null});
  assert.equal(pendingMagicStoneRecipeNotice(data,resumed.game),null);
});

test('踏破しても帰還前は未解放。旧v5の遠征スナップショットで新規解放を取りこぼさない',()=>{
  const node=main(3),{session,storage}=fixture(node,{old:true});
  clear(session);
  assert.equal(session.game.cleared[node.id],1);
  assert.equal(session.game.magicStoneRecipeProgress,undefined);
  assert.equal(pendingMagicStoneRecipeNotice(data,session.game),null);
  normalizeSessionGame(data,session);
  assert.equal(magicStoneReturnedStar(data,session.game),1);
  assert.ok(session.save());
  rollback(storage,session,()=>returnToTown(data,session));
  returnToTown(data,session);
  assert.deepEqual(session.game.magicStoneRecipeProgress,{star:3,pendingFrom:1});
  assert.deepEqual(pendingMagicStoneRecipeNotice(data,session.game),{fromStar:2,toStar:3,count:146});
  const saved=new GameSession({storage});
  assert.equal(magicStoneReturnedStar(data,saved.game),3);
});

test('旧v5は実踏破を復元し、発見、サブ・隠し、試験、下位★では解放を進めない',()=>{
  const game=fresh();delete game.magicStoneRecipeProgress;open(game,main(12));
  game.cleared={[main(4).id]:1};
  assert.equal(magicStoneReturnedStar(data,game),4);
  const sub=nodes.find(n=>n.rank>4&&data.worldDiscovery.kindByKey[n.key]!=='main');
  recordMagicStoneRecipeReturn(data,game,{worldVersion:2,dungeonId:sub.id,snapshot:structuredClone(game)});
  assert.deepEqual(game.magicStoneRecipeProgress,{star:4,pendingFrom:null});
  recordMagicStoneRecipeReturn(data,game,{worldVersion:2,dungeonId:main(12).id,challenge:'arena'});
  recordMagicStoneRecipeReturn(data,game,{worldVersion:2,dungeonId:main(1).id});
  assert.deepEqual(game.magicStoneRecipeProgress,{star:4,pendingFrom:null});
  assert.throws(()=>assertMagicStoneRecipeProgress({magicStoneRecipeProgress:{star:13,pendingFrom:null}}),/不正/);
});

test('地域ヒントだけ先に公開し、敵の討伐情報が揃っても素材を入手するまで名前・絵・地点を隠す',()=>{
  const game=fresh();
  const material=MAGIC_STONE_UNIQUE_MATERIALS.find(r=>r.sites.some(id=>nodes.some(n=>n.id===id&&n.habitat?.some(h=>h.id===r.enemyId))));
  const node=nodes.find(n=>material.sites.includes(n.id)&&n.habitat?.some(h=>h.id===material.enemyId));
  game.catalog={monsters:[material.enemyId],defeats:{[material.enemyId]:99},encounterSites:{[material.enemyId]:{[node.id]:[1]}}};
  assert.ok(revealedUniqueMaterialSites(data,game,material.id).length>0);
  const unknown=magicMaterialPresentation(data,game,material.id);
  assert.equal(unknown.label,'？？？（未発見素材）');assert.equal(unknown.iconId,'material');assert.deepEqual(unknown.sites,[]);
  assert.deepEqual(unknown.regions.map(r=>r.id),[...new Set(nodes.filter(n=>material.sites.includes(n.id)).map(n=>n.region??1))].sort((a,b)=>a-b));
  assert.ok(unknown.regions.every(r=>Object.keys(r).sort().join()==='id,name,unlocked'));
  const many=MAGIC_STONE_UNIQUE_MATERIALS.find(m=>new Set(nodes.filter(n=>m.sites.includes(n.id)).map(n=>n.region??1)).size>1);
  const multi=magicMaterialPresentation(data,game,many.id);
  assert.ok(multi.regions.length>1);
  assert.ok(multi.regions.some(r=>!r.unlocked));
  game.storage.materials[material.id]=1;
  assert.equal(magicMaterialPresentation(data,game,material.id).label,material.name);
  game.discoveredMaterials={[material.id]:true};delete game.storage.materials[material.id];
  const known=magicMaterialPresentation(data,game,material.id);
  assert.equal(known.label,material.name);assert.equal(known.iconId,material.id);assert.ok(known.sites.length);
});

class TestNode {
  constructor(text=''){this.text=text;this.attrs={};this.children=[];}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,fn){this['on'+k]=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  remove(){this.removed=true;}
  all(){return [this,...this.children.flatMap(n=>n.all())].filter(n=>!n.removed);}
  querySelector(){return this.all().find(n=>n.open);}
  get textContent(){return this.text+this.children.filter(n=>!n.removed).map(n=>n.textContent).join('');}
}
test('魔石図鑑も未解放を隠し、新規解放ポップは保存付きの閉じる操作で一度だけ消える',t=>{
  const before={document:globalThis.document,Node:globalThis.Node};
  globalThis.Node=TestNode;
  globalThis.document={createElement:()=>new TestNode(),createTextNode:s=>new TestNode(String(s))};
  t.after(()=>Object.assign(globalThis,before));
  const game=fresh(),storage=new MemoryStorage(),session=new GameSession({storage});
  const locked=magicStoneCatalog.item('gem_blade_elem_fire_mid').name;
  assert.ok(!magicStoneCatalogView(data,{game},{rank:'mid'}).textContent.includes(locked));
  game.magicStoneRecipeProgress={star:5,pendingFrom:4};
  assert.ok(magicStoneCatalogView(data,{game},{rank:'mid'}).textContent.includes(locked));
  assert.ok(session.startNew(game));
  const view=new TestNode();
  showReturnNotices(view,data,session);
  assert.match(view.textContent,/魔石レシピ解放.*106件/);
  const popup=view.querySelector();assert.ok(popup);
  showReturnNotices(view,data,session);assert.equal(view.all().filter(n=>n.open).length,1);
  const close=popup.all().find(n=>typeof n.onclick==='function'&&n.textContent==='閉じる');
  assert.ok(close);close.onclick({preventDefault(){}});
  assert.equal(new GameSession({storage}).game.magicStoneRecipeProgress.pendingFrom,null);
  showReturnNotices(view,data,session);assert.equal(view.querySelector(),undefined);
});
