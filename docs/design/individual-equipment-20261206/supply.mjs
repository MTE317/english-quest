// Actual encounter/season/elite/bounty/material functions, proposed equipment lottery.
// Victories assumed; no combat or UI changes, no game data mutated.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {loadData,rngFor} from '../../../sim/balance.mjs';
import {makeEncounter,planWorldBounty,makeWorldBountyOffer} from '../../../game/js/encounter.js';
import {rollBattleLoot} from '../../../game/js/loot.js';
import {roundGold} from '../../../game/js/gold.js';
const dir=new URL('./results/',import.meta.url),read=n=>JSON.parse(readFileSync(new URL(n,dir))),put=(n,v)=>writeFileSync(new URL(n,dir),JSON.stringify(v)+'\n');
const data=loadData({worldLayout:'map5'}),all=read('equipment.json'),tables=read('dungeon-tables.json'),rules=read('rules.json'),unique=read('unique-drops.json'),economy=JSON.parse(readFileSync(new URL('../loot-economy-20261206/proposal.json',import.meta.url)));
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending),cats=[...data.weaponTypes.keys()],shields=['small_shield','shield','great_shield'],mixed=new Set(['katana','axe','spear','hammer','staff','instrument']);
const sampleCount=Number(process.env.EQ_MASTER_SAMPLES??256),runs=[],summaries=[],freq=[],reservoir={},bountyTrials=[];
const choice=(a,r)=>a[Math.floor(r()*a.length)];
const weighted=(a,ws,r)=>{let p=r()*ws.reduce((a,b)=>a+b,0);return a.find((_,i)=>(p-=ws[i])<0)??a.at(-1);};
const stats=a=>{a=[...a].sort((a,b)=>a-b);const n=a.length,m=a.reduce((a,b)=>a+b,0)/n;return {n,mean:m,p05:a[Math.floor((n-1)*.05)],p50:a[Math.floor((n-1)*.5)],p95:a[Math.floor((n-1)*.95)],se:Math.sqrt(a.reduce((a,b)=>a+(b-m)**2,0)/Math.max(1,n-1)/n)};};
const sum=a=>a.reduce((x,y)=>x+y,0);
const pools=new Map();
for(const g of all.filter(g=>g.class==='generic'&&g.newDrop)) {const key=[g.star,g.slot,g.kind,g.hands].join(':');if(!pools.has(key))pools.set(key,[]);pools.get(key).push(g.id);}
// Other slots preserve the exact existing definitions, sampled by category first.
const other=[...data.equipment.values()].filter(g=>!g.unique&&!g.recipeId&&g.source.includes('ドロップ')&&!['weapon','shield'].includes(g.slot));
function normalDrop(star,table,strong,r){
 const slot=weighted(rules.tableOrder,rules.tables[table],r);let category,hand=null,id;
 if(slot==='weapon') {category=choice(cats,r);hand=mixed.has(category)?(r()<.7?1:2):all.find(g=>g.kind===category&&g.class==='generic').hands;id=choice(pools.get([star,slot,category,hand].join(':'))??[],r);}
 else if(slot==='shield'){category=choice(shields,r);hand=1;id=choice(pools.get([star,slot,category,hand].join(':'))??[],r);}
 else {const actualSlot=slot==='armor'?choice(['head','body','arm'],r):slot;const p=other.filter(g=>g.star===star&&g.slot===actualSlot);const kinds=[...new Set(p.map(g=>g.kind||g.armorWeight))];category=choice(kinds,r);id=choice(p.filter(g=>(g.kind||g.armorWeight)===category),r)?.id;}
 if(!id)throw Error(`Empty pool ${star}/${slot}/${category}/${hand}`);
 const ri=weighted([0,1,2,3,4,5,6],economy.drop[strong?'strongRarity':'normalRarity'],r);
 return {id,slot,category,hands:hand,rarity:ri};
}
for(const node of nodes){
 const cfg=tables.find(t=>t.id===node.id),route=data.dungeonFloors.filter(x=>x.dungeonId===node.id),local=[],counts={},battleBins={},monsters={};
 for(const [si,season] of data.seasons.entries()){
  const records=[];
  for(let i=0;i<sampleCount;i++){
   const seed=20261206+Number(node.key)*100003+si*2000003+i*9176,r=rngFor(seed),lr=rngFor(seed^0x65789432),nr=rngFor(seed^0x7f42ab91),ur=rngFor(seed^0x3a421b55);
   const game={party:[],storage:{gear:[],materials:{}},nextGearUid:1};const bounty=planWorldBounty(data,game,node,r);
   const out={battles:0,enemies:0,strong:0,elites:0,bounties:0,gear:0,legendary:0,gold:0,materials:{},unique:[],battleCounts:[],wanted:0,legendWanted:0,shield:0};
   for(const row of route)for(let bi=0;bi<row.battles;bi++){
    const isBounty=bounty?.floor===row.floor&&bounty.battle===bi;
    const es=isBounty?makeWorldBountyOffer(data,node.id,row,bounty,season.id,r).enemies:makeEncounter(data,node.id,row.floor,r,{boss:row.lastBattleIsBoss&&bi===row.battles-1,season:season.id,elites:true,maxElites:Math.max(0,data.monsterElites.maxPerExpedition-out.elites),rowOverride:row});
    out.elites+=es.filter(e=>e.eliteId).length;out.battles++;out.enemies+=es.length;out.bounties+=+isBounty;
    const loot=rollBattleLoot(data,game,node.id,row.floor,es,lr,{route});out.gold+=roundGold(data,loot.gold)+(isBounty?(es.find(e=>e.bounty).rewardProfile?.gold??bounty.rewardGold):0);
    for(const m of loot.materials)out.materials[m.id]=(out.materials[m.id]??0)+m.count;
    let normals=0,strong=0,bl=0;
    for(const e of es){
     const isStrong=!!(e.boss||e.bounty||e.eliteId);out.strong+=+isStrong;monsters[e.monsterId]=(monsters[e.monsterId]??0)+1;
     const [lo,hi]=economy.drop[isStrong?'strongCount':'normalCount'];const n=lo+Math.floor(nr()*(hi-lo+1));isStrong?strong+=n:normals+=n;
     for(let k=0;k<n;k++){
      const g=normalDrop(cfg.star,cfg.table,isStrong,nr);out.gear++;out.legendary+=+(g.rarity>=4);bl++;
      out.wanted+=+(g.category==='sword');out.legendWanted+=+(g.category==='sword'&&g.rarity>=4);out.shield+=+(g.slot==='shield');
      const key=[g.slot,g.category,g.hands??'',g.rarity].join('|');counts[key]=(counts[key]??0)+1;
     }
     const u=unique.find(x=>x.monsterId===e.monsterId);
     if(u&&u.candidates.length&&ur()<u.totalProbability)out.unique.push(weighted(u.candidates,u.candidates.map(x=>x.weight),ur).equipmentId);
    }
    out.battleCounts.push({normal:normals,strong});const bk=normals+':'+strong;battleBins[bk]=(battleBins[bk]??0)+1;
   }
   // All sampled nodes are current world nodes: dungeon.js/expeditionFee returns this exact fee (currently 0).
   out.gold-=data.worldRoutes.expeditionFee;
   records.push(out);local.push(out);
  }
  reservoir[node.id+':'+season.id]=records.slice(0,128).map(x=>({materials:x.materials,gold:x.gold,battles:x.battles,battleCounts:x.battleCounts}));
  for(const metric of ['enemies','strong','elites','bounties','gear','legendary','wanted','legendWanted','shield'])summaries.push({...cfg,season:season.id,metric,...stats(records.map(x=>x[metric]))});
 }
 for(const [key,n]of Object.entries(counts)){const [slot,category,hands,rarity]=key.split('|');freq.push({...cfg,slot,category,hands,rarity,n,perBattle:n/(sampleCount*4*cfg.battles)});}
 for(const [mid,n]of Object.entries(monsters))if(unique.some(u=>u.monsterId===mid))bountyTrials.push({...cfg,monster:mid,encounters:n,expeditions:sampleCount*4,perExpedition:n/(sampleCount*4)});
 runs.push({...cfg,samples:local.length,battleBins,...Object.fromEntries(['enemies','strong','elites','bounties','gear','legendary'].map(k=>[k,stats(local.map(x=>x[k]))]))});
 console.log(`MAP${cfg.map} ${cfg.id}: ${local.length} expeditions`);
}
put('supply-summary.json',runs);put('supply-season.json',summaries);put('supply-frequency.json',freq);put('supply-monsters.json',bountyTrials);writeFileSync(new URL('material-reservoir.json.gz',dir),gzipSync(JSON.stringify(reservoir),{level:9}));
put('simulation-meta.json',{seed:20261206,samplesPerSeasonDungeon:sampleCount,expeditions:sampleCount*4*nodes.length,assumedVictories:true,partyBonuses:false,lure:false,actualEncounterAndMaterialCode:true,equipmentLottery:'proposed_3_tables_category_first',node:process.version});
