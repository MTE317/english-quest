import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,championCleared,installChampionArena,grantChampionVictory,activeArenaTier,arenaRunAction,settleChampionVictory} from '../js/arena-champions.js';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,grantArenaJobs,inheritanceCanChallenge} from '../js/arena-jobs.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {GameSession,BattleSettlementSaveError} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {SAVE_KEY} from '../js/storage.js';
import {createBattle,makeEnemy,finishBattle} from '../js/battle.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {recoverTownParty} from '../js/town-recovery.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {monsterCatalogDetail} from '../js/ui/monster-catalog-view.js';
import {monsterSpriteUrl,enemySpriteUrl,battleEnemyArt} from '../js/ui/enemy-sprite.js';
import {enableArenaFlee,settleArenaFlee} from '../js/arena-retreat.js';
import {arenaMenu} from '../js/ui/arena-menu.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const site=t=>data.worldRoutes.nodes.find(n=>n.rank===t.rank&&!n.pending&&n.fixedBattles?.[n.battles]?.boss);
const open=(g,t)=>{g.cleared[site(t).id]=1;};
function start(s,t){
  s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,championArenaVersion:CHAMPION_ARENA_VERSION,arenaTier:t.id,questionPool:['x']},
    r=>pinEnemyActionCounts(data,r));
  const enemy=makeEnemy(enemyActionDataForRun(data,s.run),t.enemyId,{boss:true,lv:t.recommendedLevel});
  s.setBattle(createBattle(data,s.game,{enemies:[enemy],seed:23,canFlee:true}));
}
function win(s){
  s.run.battle.enemies[0].hp=0;s.run.battle.result='win';
  assert.ok(s.save());
}
function finish(s){
  s.endBattle((g,r)=>{finishBattle(data,g,r.battle);recordMonsterDefeats(g,r.battle.enemies);});
}
test('全12階級は地域の最終ボスのみで独立解放、ジョブ解放戦には影響しない',()=>{
  const g=fresh();
  for(const t of CHAMPION_TIERS)assert.equal(championCanChallenge(data,g,t.id),false);
  const ordinary=data.worldRoutes.nodes.find(n=>!n.pending&&!n.fixedBattles?.[n.battles]?.boss);
  g.cleared[ordinary.id]=1;
  assert.equal(championCanChallenge(data,g,CHAMPION_TIERS[ordinary.rank-1].id),false);
  const jobCount=g.unlockedJobs.length;const gold=g.gold;
  for(const t of [...CHAMPION_TIERS].reverse()){
    open(g,t);assert.ok(championCanChallenge(data,g,t.id));
    const before=g.gold,reward=grantChampionVictory(data,g,t.id);
    assert.ok(reward.gold>0&&Object.keys(reward.materials).length);
    assert.equal(g.gold,before+reward.gold);assert.ok(championCleared(g,t.id));
    assert.equal(grantChampionVictory(data,g,t.id),null);
    for(const id of Object.keys(reward.materials))assert.ok(g.discoveredMaterials[id]);
  }
  assert.equal(g.unlockedJobs.length,jobCount);assert.ok(g.gold>gold);
  assert.equal(inheritanceCanChallenge(g,JOB_ARENA_TIERS[1].id),false);
  g.cleared[JOB_ARENA_TIERS[0].gateSiteId]=1;
  grantArenaJobs(data,g,JOB_ARENA_TIERS[0].id);
  normalizeGame(data,g);
  assert.equal(Object.keys(g.championArenaClears).length,12);
  g.cleared[JOB_ARENA_TIERS[1].gateSiteId]=1;
  assert.ok(inheritanceCanChallenge(g,JOB_ARENA_TIERS[1].id));
});

test('公開マスターは専用敵12体、別々の12枚の透過画像、行動と同★補正を持つ',()=>{
  assert.equal(catalogMonsters(data).filter(m=>m.arenaKind==='champion').length,12);
  assert.equal(catalogMonsters(data).filter(m=>m.arenaKind==='jobs').length,5);
  const hashes=new Set();
  for(const t of CHAMPION_TIERS){
    const m=data.monsters.get(t.enemyId),e=makeEnemy(data,t.enemyId,{boss:true,lv:t.recommendedLevel});
    assert.equal(m.rank,t.rank);assert.equal(e.lv,t.recommendedLevel);
    assert.ok(e.boss&&e.actionCount>=2&&e.skillProfile.skills.length>=4);
    assert.equal(e.gearGapStar,t.rank===1?undefined:t.rank);
    assert.ok(m.dungeons.length===0&&m.baseExp===0&&m.baseAp===0);
    const url=enemySpriteUrl(undefined,t.enemyId);
    assert.equal(url,monsterSpriteUrl(t.enemyId));
    const bytes=readFileSync(new URL(url));assert.equal(bytes.readUInt32BE(16),72);assert.equal(bytes.readUInt32BE(20),72);
    assert.equal(bytes[25],6);hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size,12);
});

test('不正な設定は登録前に拒否し、既存マスターを変更しない',()=>{
  const config=JSON.parse(readFileSync(new URL('../../data/arena_champions_v2.json',import.meta.url),'utf8'));
  for(const change of [c=>c.bosses.pop(), c=>c.bosses[11].reward.gold=-1,c=>c.bosses[11].actionCount=9,c=>c.bosses[11].weak=[]]){
    const fake={...data,balance:{...data.balance},monsters:new Map([...data.monsters].filter(([,m])=>m.arenaKind!=='champion'))};
    const n=fake.monsters.size,c=structuredClone(config);
    change(c);assert.throws(()=>installChampionArena(fake,c));assert.equal(fake.monsters.size,n);
  }
});

class BlockStorage extends MemoryStorage {
  blocked=false;
  setItem(key,value){
    if(this.blocked&&key===SAVE_KEY){const {run}=JSON.parse(value);if(!run||run.battlesDone===1)throw Error('QuotaExceededError');}
    super.setItem(key,value);
  }
}
test('開始・勝利・保存失敗・再読込・再戦で報酬を一度だけ精算',()=>{
  const t=CHAMPION_TIERS[6],g=fresh(),store=new BlockStorage();open(g,t);
  let s=new GameSession({storage:store});assert.ok(s.startNew(g));
  const before=structuredClone(s.game);start(s,t);
  assert.equal(arenaRunAction(s.run),'keep');assert.equal(activeArenaTier(s.run),t);
  assert.throws(()=>settleChampionVictory(data,s),/勝利記録/);
  s.run.battle.round=2;assert.ok(s.save());s=new GameSession({storage:store});assert.equal(s.run.battle.round,2);
  win(s);store.blocked=true;
  assert.throws(()=>finish(s),BattleSettlementSaveError);
  assert.equal(s.run.battlesDone,0);assert.equal(s.game.catalog?.defeats?.[t.enemyId],undefined);
  store.blocked=false;finish(s);
  store.blocked=true;assert.throws(()=>settleChampionVictory(data,s),/保存/);
  assert.equal(s.game.gold,before.gold);assert.equal(championCleared(s.game,t.id),false);
  store.blocked=false;s=new GameSession({storage:store});
  const reward=settleChampionVictory(data,s);assert.equal(s.run,null);
  assert.equal(s.game.gold,before.gold+reward.gold);assert.ok(championCleared(s.game,t.id));
  assert.equal(s.game.catalog.defeats[t.enemyId],1);
  assert.deepEqual(s.game.party.map(m=>[m.xp,m.ap]),before.party.map(m=>[m.xp,m.ap]));
  assert.deepEqual(s.game.unlockedJobs,before.unlockedJobs);
  const snapshot=structuredClone(s.game);start(s,t);win(s);finish(s);assert.equal(settleChampionVictory(data,s),null);
  assert.equal(s.game.gold,snapshot.gold);assert.deepEqual(s.game.storage,snapshot.storage);
  assert.equal(s.game.catalog.defeats[t.enemyId],2);
});
test('敗北・逃亡・中止は挑戦前の資産を維持、世代不整合は再開しない',()=>{
  const t=CHAMPION_TIERS[0],g=fresh(),store=new MemoryStorage();open(g,t);
  const s=new GameSession({storage:store});s.startNew(g);
  const old=structuredClone(s.game);
  for(const outcome of ['lose','fled','cancel']){
    start(s,t);s.game.gold=0;s.game.items={};s.game.party[0].hp=0;
    if(outcome==='fled'){enableArenaFlee(s.run);assert.ok(s.run.battle.canFlee);s.run.battle.result='fled';settleArenaFlee(s,x=>recoverTownParty(data,x));}
    else s.rollbackRun(x=>recoverTownParty(data,x));
    assert.equal(s.game.gold,old.gold);assert.deepEqual(s.game.items,old.items);assert.deepEqual(s.game.storage,old.storage);
    assert.equal(championCleared(s.game,t.id),false);
    assert.ok(s.game.catalog.monsters.includes(t.enemyId));
  }
  assert.equal(arenaRunAction({challenge:'arena',jobArenaVersion:1,championArenaVersion:999,arenaTier:t.id}),'rollback');
  assert.equal(arenaRunAction({challenge:'arena',jobArenaVersion:1,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:JOB_ARENA_TIERS[0].id}),'keep');
});

test('タブ・未解放・挑戦可能・制覇表示、DOMにも未遭遇の敵情報を載せない',t=>{
  class N{
    constructor(tag='',text=''){this.tag=tag;this.value=text;this.children=[];this.attrs={};this.events={};}
    append(...v){this.children.push(...v);}
    setAttribute(k,v){this.attrs[k]=String(v);}
    addEventListener(k,v){this.events[k]=v;}
    get textContent(){return this.value+this.children.map(c=>c.textContent).join(' ');}
    set textContent(v){this.value=v;this.children=[];}
  }
  const previous={Node:globalThis.Node,document:globalThis.document};
  globalThis.Node=N;globalThis.document={createElement:tag=>new N(tag),createTextNode:v=>new N('',String(v))};
  t.after(()=>{globalThis.Node=previous.Node;globalThis.document=previous.document;});
  const walk=n=>[n,...n.children.flatMap(walk)];
  const g=fresh();open(g,CHAMPION_TIERS[2]);open(g,CHAMPION_TIERS[7]);grantChampionVictory(data,g,CHAMPION_TIERS[7].id);
  let selected=null,started=null;const menu=active=>arenaMenu({data,game:g,active,onSelect:v=>selected=v,onStart:v=>started=v});
  const jobs=walk(menu('jobs'));const jobRows=jobs.filter(n=>n.tag==='section'&&n.className?.startsWith('arena-tier'));
  assert.equal(jobRows.length,5);
  for(const [i,tier] of JOB_ARENA_TIERS.entries()){
    assert.match(jobRows[i].textContent,/いずれかの最終ボス討伐/);
    for(const gate of tier.gateSites)assert.ok(jobRows[i].textContent.includes(data.worldRoutes.nodes.find(n=>n.id===gate.siteId).name));
  }
  g.cleared[JOB_ARENA_TIERS[0].gateSites[1].siteId]=1;
  const openedFirst=walk(menu('jobs')).find(n=>n.tag==='section'&&n.className?.startsWith('arena-tier'));
  assert.match(openedFirst.textContent,/挑戦可能/);
  assert.equal(walk(openedFirst).find(n=>n.tag==='button').attrs.disabled,undefined);
  delete g.cleared[JOB_ARENA_TIERS[0].gateSites[1].siteId];
  jobs.find(n=>n.attrs.id==='arena-tab-champion').events.click();assert.equal(selected,'champion');
  const champ=menu('champion'),nodes=walk(champ);
  const rows=nodes.filter(n=>n.tag==='section'&&n.className?.startsWith('arena-tier'));assert.equal(rows.length,12);
  assert.equal(walk(rows[0]).find(n=>n.tag==='button').attrs.disabled,'');
  assert.match(rows[7].textContent,/制覇済み/);assert.match(rows[2].textContent,/挑戦可能/);
  walk(rows[2]).find(n=>n.tag==='button').events.click();assert.deepEqual(started,CHAMPION_TIERS[2]);
  assert.equal(nodes.filter(n=>n.tag==='img').length,0);
  for(const tier of CHAMPION_TIERS){
    const m=data.monsters.get(tier.enemyId);
    assert.ok(!champ.textContent.includes(m.name));
    assert.deepEqual(monsterCatalogDetail(data,g,m),[]);
  }
  for(const tier of CHAMPION_TIERS){
    const art=battleEnemyArt(undefined,{monsterId:tier.enemyId});
    assert.equal(art.children[0].attrs.width,'72');
    assert.equal(art.children[0].attrs.height,'72');
    assert.equal(art.children[0].attrs['data-art-size'],'72');
    assert.match(art.children[0].attrs.src,/\?v=style-d-1$/);
  }
  const inheritanceArt=battleEnemyArt(undefined,{monsterId:'job_trial_v2_1'});
  assert.equal(inheritanceArt.children[0].attrs['data-art-size'],undefined);

});
