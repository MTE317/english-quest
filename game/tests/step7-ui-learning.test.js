import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MemoryStorage, readJson, T0} from './helpers.js';
import {LearningStore,LEARNING_KEY,withLearningLock,scopedDebugStorage,isDebugPage,debugHref,setDebugDayOffset,getDebugDayOffset} from '../js/storage.js';
import {Scheduler} from '../js/srs.js';
import {battleCheckpoint} from '../js/battle-checkpoint.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {loadLearningCatalog,loadWordCatalog} from '../js/learning-catalog.js';
import {catalogExperienceRows,catalogDropNotes,monsterCatalogView,MONSTER_PAGE_SIZE} from '../js/ui/monster-catalog-view.js';
import {supplySummary} from '../js/ui/expedition-ui.js';
import {catalogEnemyProfiles} from '../js/monster-catalog-details.js';
import {levelBasedEnemyXp,recordExpeditionBossXpWins} from '../js/expedition-experience.js';
import {dropRefreshMonsterInfo} from '../js/ui/drop-refresh-catalog.js';
import {catalogMonsters} from '../js/monster-catalog.js';

const sch=new Scheduler(readJson('srs.json'));
const day=sch.dayOf(T0);
const attempt=(id,correct,index=0)=>({id,correct,time:T0,index});

test('別タブの同じ単語は最新FSRSで再計算し、正誤の合計と再出題待ちを保持',async()=>{
  const memory=new MemoryStorage(),a=new LearningStore(memory),b=new LearningStore(memory);
  await Promise.all([
    withLearningLock(()=>a.reviewAnswer('x',sch,attempt('a',true))),
    withLearningLock(()=>b.reviewAnswer('x',sch,attempt('b',false,1))),
  ]);
  const r=new LearningStore(memory);
  assert.deepEqual(r.dailyTotal(day),{answered:2,correct:1});
  assert.equal(r.get('x').correct,1);
  assert.equal(r.get('x').wrong,1);
  assert.equal(r.get('x').retryAfter,2+sch.retryGap);
  const expected=sch.review(sch.review(null,true,T0),false,T0);
  assert.equal(r.get('x').s,expected.s);
  assert.equal(r.get('x').d,expected.d);
});

test('保存障害と再読込後も、同じ回答IDは初回の回答だけを確定',()=>{
  const memory=new MemoryStorage(),s=new LearningStore(memory);
  const write=memory.setItem.bind(memory);
  memory.setItem=(k,v)=>{if(k===LEARNING_KEY)throw Error('quota');write(k,v);};
  assert.throws(()=>s.reviewAnswer('x',sch,attempt('a',true)),/保存できません/);
  assert.equal(s.get('x'),null);
  assert.equal(s.dailyTotal(day).answered,0);
  memory.setItem=write;
  const receipt=s.reviewAnswer('x',sch,attempt('a',true));
  const reloaded=new LearningStore(memory);
  assert.deepEqual(reloaded.reviewAnswer('x',sch,attempt('a',false,1)),receipt);
  assert.equal(reloaded.dailyTotal(day).answered,1);
  assert.equal(reloaded.get('x').correct,1);
  assert.throws(()=>reloaded.reviewAnswer('y',sch,attempt('a',true)),/回答ID/);
});

test('失敗した戦闘保存の再試行は、処理済みのダメージ・消費を再実行しない',()=>{
  let action=1,persisted=0,completed=0,retry,blocked=true,current=true;
  battleCheckpoint({persist:()=>{if(blocked)return false;persisted=action;return true;},
    isCurrent:()=>current,next:()=>completed++,onFailure:(error,r,stale)=>{assert(!stale);retry=r;}});
  assert.equal(completed,0);assert.equal(persisted,0);
  blocked=false;retry();retry();
  assert.equal(action,1);assert.equal(persisted,1);assert.equal(completed,1);
  current=false;
  battleCheckpoint({persist:()=>assert.fail('stale write'),isCurrent:()=>current,next:()=>assert.fail('advanced'),
    onFailure:(e,r,stale)=>assert(stale)});
});

test('開発用保存と日時操作は通常の保存・学習を変更しない',()=>{
  const base=new MemoryStorage(),dev=scopedDebugStorage(base);
  base.setItem('englishQuest.save.v5','normal');base.setItem(LEARNING_KEY,'normal-learning');
  dev.setItem('englishQuest.save.v5','test');dev.setItem(LEARNING_KEY,'test-learning');
  setDebugDayOffset(7,dev);
  assert.equal(getDebugDayOffset(base),0);
  assert.equal(getDebugDayOffset(dev),7);
  dev.removeItem('englishQuest.save.v5');new LearningStore(dev).clear();
  assert.equal(base.getItem('englishQuest.save.v5'),'normal');
  assert.equal(base.getItem(LEARNING_KEY),'normal-learning');
  const loc={href:'https://example.test/game/index.html?debug=1'};
  assert.ok(isDebugPage(loc)); assert.ok(isDebugPage({href:'https://example.test/game/quiz.html'}));
  assert.ok(!isDebugPage({href:'https://example.test/game/save.html'}));
  assert.equal(debugHref('party.html?tab=storage',loc),'https://example.test/game/party.html?tab=storage&debug=1');
});

const data=await loadLiveData();

test('回復薬の全等級・治療・蘇生・帰還の所持総数はアイテム効果から集計',()=>{
  const inventory={hi_potion:7,x_potion:2,hi_ether:5,ether:1,antidote:3,life_drop:2,return_feather:1,unknown:99};
  assert.deepEqual(supplySummary(data,inventory).map(x=>x.count),[9,6,3,2,1]);
});

test('全★の図鑑経験値は初回・再戦の実行時補正と一致し、図鑑参照は保存状態を変更しない',()=>{
  let checked=0,changes=0;
  for(const node of data.worldRoutes.nodes) for(const h of node.habitat??[]){
    const m=data.monsters.get(h.id);
    if(!m?.isBoss)continue;
    const site={id:node.id,star:node.rank,floors:[]}, enemy=catalogEnemyProfiles(data,m,site)[0]?.enemy;
    if(!enemy?.boss||enemy.bounty)continue;
    const g={catalog:{},cleared:{}};
    const rows=Object.fromEntries(catalogExperienceRows(data,enemy,site));
    assert.equal(rows['基礎経験値'],Math.round(levelBasedEnemyXp(data,enemy,node.id,{campaignBalance:false})));
    assert.equal(rows['初回討伐'],Math.round(levelBasedEnemyXp(data,enemy,node.id,{game:g})));
    recordExpeditionBossXpWins(data,g,node.id,[enemy]);
    assert.equal(rows['再戦'],Math.round(levelBasedEnemyXp(data,enemy,node.id,{game:g})));
    checked++;if(rows['初回討伐']!==rows['再戦'])changes++;
  }
  assert.equal(checked,97);assert.equal(changes,95);
});

test('賞金首の固有装備当選時レアリティと戦闘単位の粉を現行値で説明',()=>{
  let found=0;
  for(const node of data.worldRoutes.nodes)for(const h of node.habitat??[]){
    const m=data.monsters.get(h.id);if(m?.role!=='bounty')continue;
    const info=dropRefreshMonsterInfo(data,{},m,node.id), rr=info?.rewards?.[0];
    if(rr?.bountyEpicRate==null)continue;
    const notes=catalogDropNotes(data,info,rr).join(' ');
    assert.match(notes,/固有装備が出た場合：エピック以上 45%/);
    assert.match(notes,new RegExp('エンチャント粉 '+data.balance.loot_refresh.essenceRefresh.powder.bounty+'個'));
    found++;
  }
  assert.ok(found>0);
});

test('図鑑は最大48枠ずつ表示し、未発見の名前を検索しても開示しない',()=>{
  class MockNode {
    constructor(tag,text=''){this.tag=tag;this.text=text;this.children=[];this.attrs={};this.events={};}
    append(...n){this.children.push(...n);}replaceChildren(...n){this.children=n;}
    setAttribute(k,v){this.attrs[k]=v;}addEventListener(k,v){this.events[k]=v;}
    get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
    set textContent(v){this.text=v;this.children=[];}
    all(){return [this,...this.children.flatMap(n=>n.all())];}
  }
  const old={document:globalThis.document,Node:globalThis.Node};
  globalThis.document={createElement:t=>new MockNode(t),createTextNode:t=>new MockNode('',String(t))};globalThis.Node=MockNode;
  try{
    const g={catalog:{monsters:['slime']},worldJourney:{seen:[]}}, state={};
    const root=monsterCatalogView(data,g,state), all=()=>root.all();
    const slots=()=>all().filter(n=>n.className==='shop-slot');
    assert.equal(slots().length,MONSTER_PAGE_SIZE);
    assert.match(root.textContent,new RegExp('1 / '+catalogMonsters(data).length+'種'));
    all().find(n=>n.attrs['data-catalog-page']==='next').events.click();
    assert.equal(state.page,1);assert.ok(slots().every(n=>n.attrs.disabled===''));
    const hidden=catalogMonsters(data).find(m=>m.id!=='slime'&&m.name!==data.monsters.get('slime').name);
    all().find(n=>n.attrs.type==='search').events.input({target:{value:hidden.name}});
    assert.equal(slots().length,0);assert.doesNotMatch(root.textContent,new RegExp(hidden.name));
  }finally{Object.assign(globalThis,old);}
});

test('単語専用ロードは現行全教材の語彙・例文・所属と完全一致し、英作文とチャンクを取得しない',async()=>{
  const calls=[],old=globalThis.fetch;
  globalThis.fetch=async url=>{
    const bytes=await readFile(new URL(url));calls.push({name:new URL(url).pathname.split('/').at(-1),bytes:bytes.length});
    return new Response(bytes);
  };
  try{
    const full=await loadLearningCatalog(),before=calls.splice(0);
    const active=await loadWordCatalog();
    assert.deepEqual(active.lexicon,full.lexicon);
    assert.deepEqual(active.mainCategories,full.mainCategories);
    assert.equal(before.length,8);assert.equal(calls.length,5);
    assert.equal(before.reduce((s,r)=>s+r.bytes,0)-calls.reduce((s,r)=>s+r.bytes,0),585941);
  }finally{globalThis.fetch=old;}
});
