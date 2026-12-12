import test from 'node:test';
import assert from 'node:assert/strict';
import {data,fresh,mint,supportedStars} from '../verification/upper-equipment-trial/fixtures.mjs';
import {installIntroEquipmentTrial} from '../js/intro-equipment-trial.js';
import {computeStats,equipmentPerformance,gearDef,maxHp,maxMp} from '../js/character.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {jobSkills,learnAndEquipSkill,learnBlock} from '../js/growth.js';
import {normalizeGame} from '../js/game-state.js';
import {dropRefreshPool,dropRefreshNamed} from '../js/drop-refresh.js';
import {allyElementMultiplier,createBattle,makeEnemy,resolvePending,setPending} from '../js/battle.js';
import {GameSession} from '../js/save.js';
import {startRun} from '../js/dungeon.js';
import {readJson,MemoryStorage} from './helpers.js';

const decor=readJson('cloak_accessory_equipment_trial.json');
const config=(file)=>({...readJson(file),enabled:true});
const setup=(enabled)=>installIntroEquipmentTrial(data,config('intro_equipment_trial.json'),
  supportedStars.map(star=>config('star'+star+'_equipment_trial.json')),{...decor,enabled});
const release=fresh();setup(false);const earlier=fresh();setup(true);const trial=fresh();
const candidates={};
for(let star=1;star<=7;star++){
 const nodes=data.worldRoutes.nodes.filter(n=>n.rank===star&&(star!==1||['map1_grassland','map1_well'].includes(n.id)));
 const regular=dropRefreshPool(data,star).flatMap(r=>r.defs);
 const encounters=nodes.flatMap(n=>[...n.pool,n.bossId,...(n.habitat??[]).map(x=>x.id),...Object.values(n.fixedBattles??{}).map(b=>b.boss)].filter(Boolean));
 const ids=new Set(encounters);
 const named=[...ids].flatMap(id=>dropRefreshNamed(data,id,star).map(x=>x.def));
 const extras=[...data.extraNamedDrops].filter(([k])=>k.endsWith(':'+star)&&ids.has(k.slice(0,k.lastIndexOf(':')))).map(([,r])=>r.def);
 candidates[star]={nodes,regular,named,extras};
}

test('140件の最新版設計と、公開抽選での入手対象を区別する',()=>{
 let available=0;const absent=[];
 for(const [id,star,slot,name,weight,base,fixed] of decor.items){
  const row=data.introEquipmentTrial.rows.get(id);assert.deepEqual([row.star,row.name,row.weight,row.base,row.fixed],[star,name,weight,base,fixed]);
  const {regular,named,extras}=candidates[star];
  if([...regular,...named,...extras].some(d=>d.id===id))available++;else absent.push(id);
 }
 assert.equal(available,140,JSON.stringify(absent));
});

test('既存の公開・先行試遊セーブに遡及せず、対象の新規セーブと遠征にだけ固定する',()=>{
 for(const source of [release,earlier])assert.equal(mint(structuredClone(source),'map1_grassland',['ring_t2']).get('ring_t2').introEquipmentTrial,undefined);
 const ring=mint(structuredClone(trial),'map1_grassland',['ring_t2']).get('ring_t2');assert.equal(ring.introEquipmentTrial,1);
 const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(trial);
 startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:4});
 const restored=new GameSession({storage});restored.load(data);assert.equal(restored.run.cloakAccessoryTrial,1);
 setup(false);try{assert.throws(()=>normalizeGame(data,structuredClone(trial)),/装飾装備の試遊/);}finally{setup(true);}
});

test('各★のネイティブ抽選品は固定値が重ならず、装備時の重量は0。コモン+0と強化値も保持',()=>{
 for(const {nodes,regular} of Object.values(candidates)){
  const site=nodes[0].id;
  const ids=['cloak','accessory'].map(slot=>regular.find(d=>d.slot===slot)?.id).filter(Boolean);assert.equal(ids.length,2);
  const g=structuredClone(trial),m=g.party[0];
  for(const [idx,id] of ids.entries()){
   const item=mint(g,site,[id]).get(id),row=data.introEquipmentTrial.rows.get(id);
   assert.equal(item.introEquipmentTrial,1);assert.equal(gearDef(data,item).name,row.name);
   assert(Object.keys(row.fixed).every(key=>!Object.hasOwn(item.affixes,key)));
   const common={...item,rarity:'common',dropRarityFill:0,enh:0,affixes:{},affixOrigins:{}};
   assert.deepEqual(equipmentPerformance(data,m,common).base,row.base,id);
   const stronger=equipmentPerformance(data,m,{...common,enh:3}).base;
   assert(Object.keys(row.base).some(k=>stronger[k]>row.base[k]),id);
   const before={weight:equipmentWeight(data,m).total,stats:computeStats(data,m)};
   m.equip[idx===0?'cloak':'accessory1']=common;
   assert.equal(equipmentWeight(data,m).total,before.weight);
   const after=computeStats(data,m);
   for(const k of ['str','dex','mag','res','spd'])if(row.base[k])assert.equal(after[k]-before.stats[k],row.base[k]);
  }
 }
});

test('固定出血は実戦の命中通常攻撃のみ、耐性無効や武器技では発動しない',()=>{
 const {nodes}=candidates[3];
 const item=mint(structuredClone(trial),nodes[0].id,['cr3_bracelet']).get('cr3_bracelet');
 assert.equal(gearDef(data,item).intrinsicEffects['STATUS_ON_HIT:bleed'],4);
 const sample=(seed,skill,immune)=>{
   const g=structuredClone(trial),m=g.party[0];m.lv=20;
   m.equip.accessory1={...item,affixes:{},affixOrigins:{}};m.hp=maxHp(data,m);m.mp=maxMp(data,m);
   m.ap=999;
   const active=skill&&jobSkills(data,m.job,m).find(s=>s.id.includes('-A')&&!s.isFinal&&!learnBlock(data,m,s));
   if(skill){assert(active);learnAndEquipSkill(data,m,active.id);}
   const enemy=Object.assign(makeEnemy(data,'slime',{dungeonId:'map1_grassland'}),{hp:90000,maxHp:90000,evasion:0,
      statusAffinity:{bleed:immune?'×':'○'}});
   const b=createBattle(data,g,{enemies:[enemy],seed});assert.equal(b.affixRulesGeneration,2);
   b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
   setPending(b,skill?{type:'skill',skillId:active.id,target:0}:{type:'attack',target:0},{wordId:'test'});
   assert.equal(resolvePending(data,g,b,true).blocked,undefined);
   return !!b.enemies[0].statuses.bleed;
 };
 let procs=0;
 for(let n=1;n<=256;n++){procs+=sample(n,false,false);assert.equal(sample(n,false,true),false);assert.equal(sample(n,true,false),false);}
 assert(procs>=2&&procs<=25,procs);
});

test('無属性耐性は明示的な無属性だけに効く',()=>{
 const site=candidates[2].nodes[0].id,g=structuredClone(trial);
 const item=mint(g,site,['craft_resist_elem_res_none']).get('craft_resist_elem_res_none');
 const b=createBattle(data,g,{enemies:[makeEnemy(data,'slime',{dungeonId:'map1_grassland'})],seed:4});
 const base=Object.fromEntries(['none','fire','slash',''].map(a=>[a,allyElementMultiplier(data,g,b,0,a,true)]));
 g.party[0].equip.accessory1={...item,affixes:{},affixOrigins:{}};
 assert.equal(allyElementMultiplier(data,g,b,0,'none',true),base.none-.1);
 for(const a of ['fire','slash',''])assert.equal(allyElementMultiplier(data,g,b,0,a,true),base[a]);
});
