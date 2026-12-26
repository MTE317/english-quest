// Use real encounter generation, turn resolution, loot, AP/XP and recovery.
// Fixed knowledge policy: no future RNG; sample conditional encounters separately
// from natural-routes where the unmodified 8% encounter roll is used.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,makeFixtureGear,prepareBenchmarkEnemies,profiles} from '../star-winrate/measure.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules,recoverAfterBattle,incenseChoice,incenseBuffs} from '../../js/dungeon.js';
import {canEquip,maxHp,maxMp,gearDef,gainXp,gearEffects} from '../../js/character.js';
import {gainAp} from '../../js/ap.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {makeEncounter} from '../../js/encounter.js';
import {createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,finishBattle,battleRewards,battleStats,elementMul,skillMp} from '../../js/battle.js';
import {addRareEncounter,rareDefeat} from '../../js/rare-species.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {rollBattleLoot} from '../../js/loot.js';
import {sellPrice} from '../../js/town.js';
import {rngFor,chooseAction} from '../../../sim/balance.mjs';
const input=JSON.parse(readFileSync(new URL('../step4-world-consistency/expansion-plan.json',import.meta.url)));
const opts=Object.fromEntries(process.argv.slice(2).map(x=>x.split('=')));
const n=+opts.n||10,shard=+opts.shard||0,shards=+opts.shards||1,mode=opts.mode||'pilot';
const beforeRoot=resolve(opts.before||'../step4-expansion-before');
const oldLoad=(await import(pathToFileURL(resolve(beforeRoot,'game/verification/difficulty-design/live-data.mjs')))).loadLiveData;
const pinData=async load=>{const l=await load(),pin={};pinEnemyStatPreview(l,pin);return encounterStatsForRun(l,pin);};
const before=mode==="calibrate"||mode==="chase"?null:await pinData(oldLoad),data=await pinData(loadLiveData);
const ruleMap=new Map([[data,activeWorldEnemyCombatRules(data)],...(before?[[before,activeWorldEnemyCombatRules(before)]]:[])]);
const setups=new Map();
function setup(star,gap=0,stage=2){
 const key=[star,gap,stage].join('/');
 if(setups.has(key))return setups.get(key);
 const base=profiles.find(p=>p.star===Math.min(8,star)&&p.stage===stage);
 const p={...base,star,offset:-gap,lv:base.lv+Math.max(0,star-8)*10,ap:base.ap+Math.max(0,star-8)*500};
 const {game}=fixture(data,p,{supplies:'shop'});
 if(star>=8){
  const m=game.party.find(m=>m.job==='white_mage'),def=data.equipment.get('staff_2h_s'+Math.max(1,star-gap));
  const gear=makeFixtureGear(data,game,m,def,stage===1?0:2,stage===1?0:5,p,1000+star);
  if(gear){for(const slot of ['arm','head','offhand'])if(!canEquip(data,m,'weapon',gear).ok)m.equip[slot]=null;
    assert(canEquip(data,m,'weapon',gear).ok);m.equip.weapon=gear;assert(equipmentWeight(data,m).ok);m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
 }
 setups.set(key,game);return game;
}
const hash=(s,i)=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261^i)>>>0;
function policy(d,g,b,options,hunt,mx){
 const i=b.turn.i,m=g.party[i];const alive=g.party.map((p,j)=>({p,j,ratio:p.hp/mx[j].hp})).filter(x=>x.p.hp>0).sort((a,z)=>a.ratio-z.ratio);
 const dead=g.party.findIndex(p=>p.hp<=0),skills=options.skills.filter(x=>!x.reason),items=options.items.filter(x=>!x.reason).map(x=>x.item);
 if(dead>=0){
  const x=skills.find(x=>x.skill.kind==='revive');if(x)return {type:'skill',skillId:x.skill.id,target:dead};
  const it=items.find(x=>x.effect==='revive_pct');if(it)return {type:'item',itemId:it.id,target:dead};
 }
 const hurt=alive.filter(x=>x.ratio<.65);
 if(hurt.length){
  const group=skills.filter(x=>x.skill.kind==='heal_all').sort((a,z)=>(z.skill.effect.m??1)-(a.skill.effect.m??1))[0];
  const heal=skills.filter(x=>x.skill.kind==='heal').sort((a,z)=>(z.skill.effect.m??1)-(a.skill.effect.m??1))[0];
  if(hurt.length>=2&&group)return {type:'skill',skillId:group.skill.id,target:hurt[0].j};
  if(heal)return {type:'skill',skillId:heal.skill.id,target:hurt[0].j};
  if(hurt[0].ratio<.4){const it=items.find(x=>x.effect==='heal_hp');if(it)return {type:'item',itemId:it.id,target:hurt[0].j};}
 }
 const foes=b.enemies.map((e,j)=>({e,j})).filter(x=>x.e.hp>0);
 const rare=hunt&&foes.find(x=>x.e.rare);
 const st=battleStats(d,g,b,i),weapon=m.equip.weapon&&gearDef(d,m.equip.weapon),wt=d.weaponTypes.get(weapon?.kind);
 let weaponEls=[...new Set([...(wt?.elements??[]),...(weapon?.addedElement?[weapon.addedElement]:[]),...Object.keys(m.equip.weapon?gearEffects(m.equip.weapon):{}).filter(k=>k.startsWith('ELEMENT:')).map(k=>k.slice(8))])];
 if(b.allies[i].imbue)weaponEls=[b.allies[i].imbue];
 const estimate=(e,s)=>{
  const fx=s?.effect??{},base=fx.base??'weapon',mag=base==='mag'||base==='weapon'&&wt?.attackStat==='mag';
  const elements=fx.element&&fx.element!=='best'?[fx.element]:base==='weapon'?weaponEls:s?.elements??[];
  const mul=elements.length?Math.max(...elements.map(el=>elementMul(d,e,el))):1;
  const atk=base==='dex'?st.dex:mag?st.mag:st.str;
  const power=(fx.m??1)*(fx.hits??[1]).reduce((a,b)=>a+b,0);
  let dmg=(atk+(st.attack??0))*power*mul*100/(100+(mag?e.res:e.def)*(1-(fx.defign??0)));
  if(fx.st){const status=d.statusByName.get(fx.st[0]);if(status&&!e.statuses[status.id]&&e.statusAffinity?.[status.id]!=='×'){
   dmg+=Math.min(e.hp*.16,dmg*.4)*fx.st[1];
   if(rare&&e.rare&&['bind','sleep','freeze','stun','paralysis','blind','silence'].includes(status.id))dmg+=e.hp*(status.id==='bind'?.45:.23)*fx.st[1];
  }}
  return Math.min(e.hp*1.2,dmg);
 };
 let best={score:-Infinity,action:{type:'attack',target:foes[0]?.j??0}};
 const tryAction=(score,action)=>{if(score>best.score)best={score,action};};
 for(const {e,j} of rare?[rare]:foes){
  tryAction(estimate(e,null),{type:'attack',target:j});
  for(const x of skills){const s=x.skill,fx=s.effect;
   if(x.targetReasons?.[j])continue;
   if(s.kind==='status'&&rare&&fx.st){
    const stat=d.statusByName.get(fx.st[0]);if(stat&&e.statusAffinity?.[stat.id]!=='×'&&!e.statuses[stat.id]&&['bind','sleep','freeze','stun','paralysis','blind','silence'].includes(stat.id))
      tryAction(e.hp*(stat.id==='bind'?.8:.4)*fx.st[1],{type:'skill',skillId:s.id,target:j});
   }
   if(s.kind!=='attack')continue;
   const all=fx.tgt==='all',random=fx.tgt==='random';
   let score=estimate(e,s);
   if(!rare&&all)score=foes.reduce((a,f)=>a+estimate(f.e,s),0);
   if(!rare&&random)score*=Math.min(fx.n??1,foes.length+.6);
   if(rare&&random)score*=Math.min(1,(fx.n??1)/foes.length);
   const mp=skillMp(d,m,s,{battle:b,actor:i});score-=mp*(m.mp<mx[i].mp*.4?5:1);
   const a={type:'skill',skillId:s.id,target:j};
   if(fx.select_targets)a.targets=[j,...foes.map(f=>f.j).filter(k=>k!==j)].slice(0,fx.target_limit??foes.length);
   tryAction(score,a);
  }
 }
 return best.action;
}
function draw(d,node,seed,filter){
 const rows=d.dungeonFloors.filter(r=>r.dungeonId===node.id&&r.worldEncounter?.formation);
 const rng=rngFor(seed);
 for(let i=0;i<200;i++){
  const row=rows[Math.floor(rng()*rows.length)],foes=makeEncounter(d,node.id,row.floor,rng,{rowOverride:row});
  if(filter(foes))return {foes,floor:row.floor};
 }
 throw Error('missing eligible formation '+node.id);
}
function metrics(d,g,b,node,floor,seed,win){
 if(!win)return {ap:0,xp:0,gold:0,mana:0,essence:0,powder:0,gear:0,epic:0,crystal:0,sale:0};
 const growth=battleRewards(d,g,b,{dungeonId:node.id}),loot=rollBattleLoot(d,g,node.id,floor,b.enemies,rngFor(seed^0x689a6),{ruleSnapshot:g});
 const m=loot.materials??[],total=filter=>m.filter(x=>filter(x.id)).reduce((a,x)=>a+x.count,0);
 return {ap:growth.ap.reduce((a,x)=>a+x,0)/6,xp:growth.xp.reduce((a,x)=>a+x,0)/6,gold:loot.gold,
  mana:total(id=>id.startsWith('mana_star_')),essence:total(id=>d.essenceDefs.has(id)),powder:total(id=>id==='enchant_powder'),
  gear:loot.gear.length,sale:loot.gear.reduce((a,x)=>a+sellPrice(d,x),0),epic:loot.gear.filter(x=>['epic','legendary','artifact','origin'].includes(x.rarity)).length,
  crystal:total(id=>id.startsWith('rarity_crystal_')||id==='rarity_transfer_crystal'||id==='rarity_promotion_crystal')};
}
function fight(d,g,node,foes,floor,seed,{hunt=false,full=false,first=true,incense=null,stopRare=false}={}){
 const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(foes,{...ruleMap.get(d),dungeonId:node.id,floor}),seed,firstBattle:first,canFlee:false});
 if(incense)b.incenseBuffs=incense;
 let ticks=0,q=0,blocked=0;
 const mx=g.party.map(m=>({hp:maxHp(d,m),mp:maxMp(d,m)}));
 while(!b.result&&ticks++<1200&&q<220){
  if(stopRare&&b.enemies.some(e=>e.rare&&(e.hp<=0||e.fled)))break;
  if(!nextTurn(d,g,b))break;if(!prepareQuizAction(d,g,b))continue;
  const i=b.turn.i,options=actionOptions(d,g,b,i);
  let a=full?chooseAction(d,g,b,options,{supportAware:true}):policy(d,g,b,options,hunt,mx);
  if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))a={type:'redesignGuard'};
  setPending(b,a,{wordId:'step4-expansion'});q++;if(resolvePending(d,g,b,true)?.blocked)blocked++;
 }
 const win=b.result==='win',rare=b.enemies.find(e=>e.rare);
 if(win)finishBattle(d,g,b);
 const result={win:+win,killed:+!!rareDefeat(b.enemies),escaped:+!!rare?.fled,questions:q,blocked,timeout:+(!['win','lose'].includes(b.result)&&!(stopRare&&rare&&(rare.hp<=0||rare.fled))),
  hp:g.party.reduce((a,m)=>a+Math.max(0,m.hp),0)/mx.reduce((a,m)=>a+m.hp,0),
  mp:g.party.reduce((a,m)=>a+Math.max(0,m.mp),0)/mx.reduce((a,m)=>a+m.mp,0),
  ...metrics(d,g,b,node,floor,seed,win)};
 return {result,b};
}
const summary=rows=>({samples:rows.length,...Object.fromEntries(Object.keys(rows[0]).map(k=>[k,+(rows.reduce((a,r)=>a+r[k],0)/rows.length).toFixed(5)]))});
const targets=[...input.rare.map(x=>({...x,kind:'rare'})),...input.strong.map(x=>({...x,kind:'strong'}))];
const countStrong=(d,foes)=>foes.some(e=>dropRefreshRole(d,e)==='strong');
if(mode==='routes'){
 const picked=new Map();
 for(const t of targets)if(!picked.has(t.star))picked.set(t.star,t);
 for(const t of input.strong)if(![...picked.values()].some(x=>x.kind==='strong'&&x.star===t.star))picked.set('strong'+t.star,{...t,kind:'strong'});
 for(const [index,t] of [...picked.values()].entries()){
  if(index%shards!==shard)continue;
  const out={site:t.site,kind:t.kind,star:t.star};
  for(const variant of ['before','after','incense']){
   const d=variant==='before'?before:data,node=d.worldRoutes.nodes.find(x=>x.id===t.site),rows=d.dungeonFloors.filter(x=>x.dungeonId===t.site),rs=[];
   for(let i=0;i<n;i++){
    const seed=hash(t.site,838521+i),g=structuredClone(setup(t.star)),rng=rngFor(seed),rareRng=rngFor(seed^0x99a1),rr={rareVersion:1,dungeonId:t.site,worldVisit:1,incense:{}};
    let completed=0,rareSeen=0,strongSeen=0,totals={},last=null;
    if(variant==='incense'){
      const item=[...d.items.values()].find(x=>x.effect==='offense_incense'&&x.alchemyV2.minStar<=t.star&&x.alchemyV2.maxStar>=t.star);
      assert(item);rr.incense.combat={...incenseChoice(d,item,'physical',t.star),itemId:item.id,battles:item.battles};
    }
    for(const row of rows){
      const foes=makeEncounter(d,node.id,row.floor,rng,{rowOverride:row});
      if(row.worldEncounter?.formation&&variant!=='before'){
        Object.assign(rr,{floor:row.floor,battleIndex:completed+1});
        addRareEncounter(rr,foes,e=>dropRefreshRole(d,e),rareRng);
      }
      rareSeen+=+foes.some(e=>e.rare);strongSeen+=+countStrong(d,foes);
      const {result,b}=fight(d,g,node,foes,row.floor,hash(t.site,i*31+row.floor),{hunt:true,first:completed===0,incense:incenseBuffs(rr,t.star)});
      last=result;
      for(const [k,v] of Object.entries(result))if(!['win','hp','mp'].includes(k))totals[k]=(totals[k]??0)+v;
      if(!result.win)break;
      completed++;
      const growth=battleRewards(d,g,b,{dungeonId:node.id});
      g.party.forEach((m,j)=>{gainXp(d,m,growth.xp[j]);gainAp(d,m,growth.ap[j]);});
      recoverAfterBattle(d,g);
      for(const e of Object.values(rr.incense))e.battles--;
    }
    rs.push({...totals,clear:+(completed===rows.length),completed,rareSeen,strongSeen,hp:last.hp,mp:last.mp,retainedGold:completed===rows.length?totals.gold:0});
   }
   out[variant]=summary(rs);
  }
  console.log(JSON.stringify(out));
 }
 process.exit(0);
}
for(const [index,t] of targets.entries()){
 if(index%shards!==shard)continue;
 if(opts.kind&&opts.kind!==t.kind)continue;
 const node=data.worldRoutes.nodes.find(x=>x.id===t.site),oldNode=before?.worldRoutes.nodes.find(x=>x.id===t.site),out={site:t.site,kind:t.kind,star:t.star,region:t.region,reward:t.reward,source:t.source};
 if(mode==='calibrate'||mode==='chase'){
  if(t.kind!=='rare')continue;
  const g0=setup(t.star,0,2);
  const factors=mode==='calibrate'?[1,1.4,1.8,2.3]:[1];
  for(const factor of factors){
    const rs=[];
    for(let i=0;i<n;i++){
     const seed=hash(t.site,(mode==='calibrate'?92737:382911)+i);
     const {foes,floor}=draw(data,node,seed,e=>!countStrong(data,e));
     addRareEncounter({rareVersion:1,dungeonId:t.site,worldVisit:1,floor,battleIndex:1},foes,e=>dropRefreshRole(data,e),()=>0);
     const rare=foes.find(x=>x.rare);assert(rare);rare.hp=rare.maxHp=Math.round(rare.hp*factor);
     rs.push(fight(data,structuredClone(g0),node,foes,floor,seed,{hunt:true,stopRare:true}).result);
    }
    out['hp'+factor]=summary(rs);
  }
  console.log(JSON.stringify(out));continue;
 }
 const cases=(t.kind==='rare'?['normal','rare','hunt']:['normal','before','strong','oneGap','twoGap']).filter(c=>!opts.cases||opts.cases.split(',').includes(c));
 const stage=+(opts.stage||2);
 for(const c of cases){
  if(mode==='pilot'&&(['oneGap','twoGap'].includes(c)))continue;
  const gap=c==='oneGap'?1:c==='twoGap'?2:0,g0=setup(t.star,gap,stage),rs=[];
  for(let i=0;i<n;i++){
   const seed=hash(t.site,12345+i),d=c==='before'?before:data,nd=c==='before'?oldNode:node;
   const isStrong=t.kind==='strong'&&c!=='normal';
   const {foes,floor}=draw(d,nd,seed,e=>isStrong?e.some(x=>x.monsterId===t.source):!countStrong(d,e));
   if(c==='rare'||c==='hunt'){
    addRareEncounter({rareVersion:1,dungeonId:t.site,worldVisit:1,floor,battleIndex:1},foes,e=>dropRefreshRole(d,e),()=>0);
    assert(foes.some(e=>e.rare));
   }
   rs.push(fight(d,structuredClone(g0),nd,foes,floor,seed,{hunt:c==='hunt',full:opts.full==='1'}).result);
  }
  out[c]=summary(rs);
 }
 console.log(JSON.stringify(out));
}
