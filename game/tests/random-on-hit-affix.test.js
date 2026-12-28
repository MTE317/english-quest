import test from 'node:test';
import { activeOnHitStacking, normalOnHitRates } from '../js/on-hit-status.js';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import {v3AdventureRaw,  readJson, MemoryStorage, seededRng } from './helpers.js';
import { AFFIX_V2, commonAffixV2Candidates, commonAffixV2Preview, affixV2Material } from '../js/affix-rulebook-v2.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { canEquip, gearAffixValue, gearDef, makeGear, maxHp, maxMp } from '../js/character.js';
import { createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { rollBattleLoot } from '../js/loot.js';
import { dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { enchant, enchantDefinition, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { craftAccess } from '../js/craft-access.js';
import { withCraftFixedEffects } from '../js/individual-equipment.js';

const raw={...v3AdventureRaw(loadRaw()),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const beforePublishing={...data,affixV2:{...data.affixV2,onHitStacking:{...data.affixV2.onHitStacking,enabled:false}}};
assert.equal(activeOnHitStacking(data),0); // checked current release configuration
data.affixV2.onHitStacking={...data.affixV2.onHitStacking,enabled:true}; // candidate fixture, not live switch

const leaf=(id,star=1)=>dropRefreshPool(data,star).find(g=>g.defs.some(g=>g.id===id));
const def=(id,star=1)=>leaf(id,star).defs.find(d=>d.id===id);
const flags={onHitGeneration:1};
const poison='STATUS_ON_HIT:poison';
const burn='STATUS_ON_HIT:burn';
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const draw=(...seq)=>()=>seq.shift()??.72;
const actual=(d)=>{
 const det=craftAccess(data,d)?.recipe?.fixedEffects;
 const identity=data.dropRefreshFixedIdentity?.get(d.id);
 return withCraftFixedEffects(d,identity?{...identity,...det}:det);
};
function selection(d, key, material) {
 const rows=commonAffixV2Preview(data,d,material);
 let prefix=0;
 for(const r of rows){
  if(r.id===key)return prefix+r.probability/2;
  prefix+=r.probability;
 }
 assert.fail(key);
}
function pick(id,g,star=1,generation=flags,key=poison) {
 const group=leaf(id,star),i=group.defs.findIndex(x=>x.id===id);
 const selected={...actual(group.defs[i]),onHitAffixGeneration:1};
 const selector=selection(selected,key);
 return rollDropRefreshGearSet(data,g,{monsterId:'slime'},star,
   draw(0,0,(i+.5)/group.defs.length,.4,selector,.5),row=>Number(row===group),true,true,generation)[0];
}

test('新世代だけ武器・装飾の弱い状態5種を追加し、同一個体の固定状態系統全体を除外する',()=>{
 const weapon=def('sword_t2'), acc=def('ring_t2'), shield=def('shield_t1');
 const candidates=(d)=>commonAffixV2Candidates(data,d).filter(r=>r.family==='STATUS_ON_HIT');
 assert.equal(candidates(weapon).length,0);
 assert.equal(candidates({...shield,onHitAffixGeneration:1}).length,0);
 const keys=['poison','burn','bleed','blind','weaken'].map(id=>'STATUS_ON_HIT:'+id).sort();
 for(const [d,range] of [[weapon,[5,8]],[acc,[3,5]]]){
  const tagged={...d,onHitAffixGeneration:1}, rows=candidates(tagged);
  assert.deepEqual(rows.map(r=>r.id).sort(),keys);
  assert(rows.every(r=>r.min===range[0]&&r.max===range[1]&&!r.twoHandScale&&!r.workshopScale&&!r.rarityScale));
  assert.equal(candidates({...tagged,intrinsicEffects:{'STATUS_ON_HIT:stun':7}}).length,0);
  assert.equal(candidates({...tagged,excludedCommonIds:[burn]}).length,0);
 }
});

test('新ドロップ→エッセンス方向付け→全再付与→数値再抽選で枠・等級・保存値を維持',()=>{
 const g=fresh(), gear=pick('ring_t2',g);
 assert.equal(gear.effectSchema,AFFIX_V2);
 assert.deepEqual(gear.affixes,{[poison]:4});
 assert.equal(gear.affixContext.onHitAffixGeneration,1);
 g.storage.gear.push(gear);
 g.storage.materials.enchant_powder=9;
 const material=data.materials.get('essence_v2_fire_1');
 g.storage.materials[material.id]=1;
 const d=enchantDefinition(data,gear);
 const guide=affixV2Material(data,d,material);
 assert(guide.preferred.includes(burn));
 assert.equal(affixV2Material(data,def('ring_t2'),material).preferred.includes(burn),false);
 const without=commonAffixV2Preview(data,d).find(r=>r.id===burn);
 const withGuide=commonAffixV2Preview(data,d,material).find(r=>r.id===burn);
 assert(withGuide.probability>without.probability);
 enchant(data,g,gear,material.id,draw(selection(d,burn,material),.5));
 assert.deepEqual(gear.affixes,{[burn]:4});
 assert.equal(gear.rarity,'uncommon');
 assert.equal(gear.affixContext.onHitAffixGeneration,1);
 reroll(data,g,gear,burn,()=>0);
 assert.equal(gear.affixes[burn],3);
 reroll(data,g,gear,burn,()=>.9999);
 assert.equal(gear.affixes[burn],5);
 assert.equal(g.storage.materials[material.id]??0,0);
 assert.equal(g.storage.materials.enchant_powder,3);
});

test('新両手抽選値は強化・両手で増えず、旧個体由来の付与倍率は保持',()=>{
 const g=fresh(), m=g.party[0], current=pick('greatsword_t2',g), legacy=structuredClone(current);
 delete legacy.affixContext.onHitAffixGeneration;
 assert.equal(current.affixes[poison],6.5);
 assert.equal(gearAffixValue(data,current,gearDef(data,current),m,poison,6.5),6.5);
 current.enh=10;
 assert.equal(gearAffixValue(data,current,gearDef(data,current),m,poison,6.5),6.5);
 assert.equal(gearAffixValue(data,legacy,gearDef(data,legacy),m,poison,6.5),9.75);
});

test('旧遠征は新候補を抽選せず、出発スナップショットと新装備の契約を再読込できる',()=>{
 const storage=new MemoryStorage(), s=new GameSession({storage}), game=fresh();
 const newItem=pick('ring_t2',game), oldItem=pick('ring_t2',game,1,{});
 game.storage.gear.push(newItem,oldItem); s.startNew(game);
 startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:9});
 const again=new GameSession({storage});again.load(data);
 assert.equal(again.run.onHitAffixGeneration,1);
 assert.equal(again.run.onHitStackingGeneration,1);
 assert.deepEqual(again.game.storage.gear.find(x=>x.uid===newItem.uid),newItem);
 assert.equal(again.game.storage.gear.find(x=>x.uid===oldItem.uid).affixContext.onHitAffixGeneration,undefined);
 const enemy=makeEnemy(data,'slime',{dungeonId:'map1_grassland'});
 const g=fresh();
 const current=rollBattleLoot(data,g,'map1_grassland',1,[enemy],seededRng(1),{ruleSnapshot:again.run}).gear;
 const old=rollBattleLoot(data,g,'map1_grassland',1,[enemy],seededRng(1),{ruleSnapshot:{worldVersion:2,dropRarityGeneration:1}}).gear;
 assert(current.length>=2&&current.every(x=>x.affixContext.onHitAffixGeneration===1));
 assert(old.length===current.length&&old.every(x=>x.affixContext.onHitAffixGeneration===undefined));
});

function scene(seed,options={}){
 const g=fresh(), m=g.party[0];m.lv=20;
 const make=(id,affixes={})=>makeGear(g,id,{affixes,affixOrigins:Object.fromEntries(Object.keys(affixes).map(id=>[id,'common'])),
   affixGeneration:2,effectSchema:2,affixContext:{onHitAffixGeneration:1}});
 m.equip.weapon=make(options.whip?'whip_t1':'sword_t2',options.weapon??{});
 if(options.whip) m.equip.weapon.craftFixedEffects={NORMAL_ALL:50}; // 個別武器世代でも全体通常攻撃経路を実際に通す。
 m.equip.accessory1=make('ring_t2',options.accessory??{});
 m.equip.accessory2=make('ring_t2',options.accessory2??{});
 if(options.dual) {
  const passive=[...data.skills.values()].find(s=>s.kind==='passive'&&s.effect?.dual_wield_types?.includes('sword'));
  m.learned=[passive.id];m.loadout={actions:[],passives:[passive.id],ultimate:null};
  m.equip.offhand=make('sword_t2',options.weapon??{});
  assert(canEquip(data,m,'offhand',m.equip.offhand).ok);
 }
 if(options.skill){m.learned=['warrior_A01'];m.loadout={actions:['warrior_A01'],passives:[],ultimate:null};}
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const e=options.boss?'map1_well_keeper':'slime';
 const enemies=Array.from({length:options.whip?8:1},()=>Object.assign(makeEnemy(data,e,{dungeonId:options.boss?'map1_well':'map1_grassland',boss:!!options.boss}),
   {hp:90000,maxHp:90000,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],...options.enemy}));
 const b=createBattle(data,g,{enemies,seed,onHitStackingGeneration:options.generation??0});
 assert.equal(b.affixRulesGeneration,2);
 b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
 if(options.react){
  for(const ally of g.party.slice(1))ally.hp=0;
  b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(data,g,b);
  return {damaged:b.enemies[0].hp<90000,statuses:Object.keys(b.enemies[0].statuses??{})};
 }
 setPending(b,options.skill?{type:'skill',skillId:'warrior_A01',target:0}:{type:'attack',target:0},{wordId:'proof'});
 assert.equal(resolvePending(data,g,b,true).blocked,undefined);
 if(options.whip)assert(b.enemies.slice(1).some(e=>e.hp<90000),'全体通常攻撃が命中していない');
 if(options.record) return b.enemies.map(e=>({...e.statusHits}));
 return b.enemies.map(e=>Object.values(e.statusHits??{}).reduce((a,v)=>a+v,0));
}
test('鞭8体・追撃・二刀流・重複装飾で追加抽選せず、技能や耐性無効では発動しない',()=>{
 let accessoryProc=0, weaponProc=0, dualProc=0;
 for(let i=1;i<=300;i++){
  const seed=Math.imul(i,0x9e3779b9)>>>0;
  const only=scene(seed,{accessory:{[poison]:5}});
  assert.deepEqual(scene(seed,{accessory:{[poison]:5},accessory2:{[poison]:5}}),only);
  accessoryProc+=only[0];
  const [main,...sides]=scene(seed,{whip:true,weapon:{[burn]:8,EXTRA_HIT:15},accessory:{[poison]:5}});
  assert(main<=1&&sides.every(v=>v===0));
  weaponProc+=main;
  const [dual]=scene(seed,{dual:true,weapon:{[poison]:8},accessory:{[poison]:5}});
  assert(dual<=1);
  dualProc+=dual;
  assert.deepEqual(scene(seed,{skill:true,weapon:{[poison]:8},accessory:{[poison]:5}}),[0]);
  assert.deepEqual(scene(seed,{boss:true,weapon:{[poison]:8},accessory:{[poison]:5},enemy:{statusAffinity:{poison:'×'}}}),[0]);
 }
 assert(accessoryProc>0&&weaponProc>0&&dualProc>0);
});

test('反撃が実際に命中しても、武器と装飾からは状態異常を抽選しない',()=>{
 let reactions=0;
 for(let i=1;i<=100;i++)for(const generation of [0,1]){
  const seed=Math.imul(i,0x9e3779b9)>>>0;
  const out=scene(seed,{weapon:{[poison]:8,COUNTER:100},accessory:{[burn]:5},generation,react:true,enemy:{skillProfile:null,magicRate:0}});
  assert.deepEqual(out.statuses,[]);
  reactions+=+out.damaged;
 }
 assert(reactions>0,'反撃のダメージが実測できていない');
});

test('遠征の戦闘ルールはセーブと次の戦闘でも出発時の世代を維持',()=>{
 for(const mode of ['old','new','pending-release']){
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(fresh());
  const rules=mode==='pending-release'?beforePublishing:data;
  startRun(rules,s,{dungeonId:'map1_grassland',stoneId:'00',seed:99});
  if(mode==='old')s.updateRun(r=>{ delete r.onHitStackingGeneration; });
  const reloaded=new GameSession({storage});
  reloaded.load(rules);
  startNextBattle(rules,reloaded);
  assert.equal(reloaded.run.battle.onHitStackingGeneration,mode==='new'?1:undefined);
  const again=new GameSession({storage});
  again.load(rules);
  assert.deepEqual(again.run.battle,reloaded.run.battle);
 }
});

test('通常攻撃の加算上限を個別に適用し、既存の単一固定効果を下げない',()=>{
 const sources=[['poison',.08],['poison',.05],['burn',.05]];
 const additive={mode:'additive',singleCap:.5,defaultCap:.15,caps:{poison:.20}};
 assert.deepEqual(normalOnHitRates(sources,additive),[['poison',.13],['burn',.05]]);
 const max={...additive,mode:'maximum'};
 assert.deepEqual(normalOnHitRates(sources,max),[['poison',.08]]);
 assert(Math.abs(normalOnHitRates(sources,{...additive,mode:'independent'})[0][1]-.126)<1e-12);
 assert.deepEqual(normalOnHitRates([...sources,['poison',.08],['stun',.30],['stun',.10]],additive),
   [['poison',.20],['burn',.05],['stun',.30]]);
});

test('新遠征の実戦で同じ状態を加算、異なる状態も個別抽選し、副対象・技能には出ない',()=>{
 const weapon={[poison]:8}, accessory={[poison]:5}, accessory2={[burn]:5};
 let before=0, after=0, burns=0, combined=0, bossImmune=0;
 for(let i=1;i<=700;i++) {
  const seed=Math.imul(i,0x9e3779b9)>>>0;
  const opts={weapon,accessory,accessory2,record:true};
  const [old]=scene(seed,opts), [cur]=scene(seed,{...opts,generation:1});
  before+=old.poison??0;after+=cur.poison??0;burns+=cur.burn??0;
  combined+=+(!!cur.poison&&!!cur.burn);
  const [main,...other]=scene(seed,{...opts,generation:1,whip:true});
  assert((main.poison??0)<=1&&(main.burn??0)<=1&&other.every(x=>!Object.keys(x).length));
  const [skill]=scene(seed,{...opts,generation:1,skill:true});
  assert.deepEqual(skill,{});
  const [boss]=scene(seed,{...opts,generation:1,boss:true,enemy:{statusAffinity:{poison:'×'}}});
  bossImmune+=boss.poison??0;
 }
 assert(after>before && burns>0 && combined>0 && bossImmune===0);
});
