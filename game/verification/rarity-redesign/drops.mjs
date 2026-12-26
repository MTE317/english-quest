import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadRaw} from '../monster-materials-v2/supply.mjs';
import {buildGameData} from '../../js/gamedata.js';
import {MemoryStorage,readJson,seededRng} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun,startNextBattle,afterBattle,chooseWorldBounty} from '../../js/dungeon.js';
import {dropRefreshPool,dropRefreshNamed,dropRefreshRole} from '../../js/drop-refresh.js';
import {makeGear,canEquip,aptitudeGrade} from '../../js/character.js';
import {sellPrice} from '../../js/town.js';
import {bulkDismantleYield,enhanceQuote} from '../../js/workshop.js';
import {enchantCost} from '../../js/enchantment-roll.js';
import {enchantPowderCost} from '../../js/workshop-materials.js';
import {jobChangeFee} from '../../js/growth.js';

const raw=loadRaw();
const data=buildGameData({...raw,materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const party=fresh().party;
const raidCount=[1,3,5,10,20,50,100];
const tiers=['common','uncommon','rare','epic','legendary','artifact','origin'];
const cutoff=[.35,.63,.81,.92,.97,.995,1];
const cats=['weapon','armor','shield','cloak','accessory'];
const cases=[[.15,.3,.6,false],[.3,.8,1,true],[.5,.8,1,true],[.7,.8,1,true],[1,.8,1,true]];
const N=Number(process.argv[2]??3000);
assert.ok(Number.isInteger(N)&&N>=10);
const rngFor=(i,s)=>seededRng(Math.imul(i+1,s)>>>0);
const pick=(a,rng)=>a[Math.floor(a.length*rng())];
const mean=(x,n=N)=>+(x/n).toFixed(5);
const q=(a,p)=>a.toSorted((x,y)=>x-y)[Math.ceil(a.length*p)-1];
const total=x=>Object.values(x).reduce((a,b)=>a+b,0);
const weighted=(rows,rng)=>{
  let r=rng()*rows.at(-1).end;
  return rows.find(x=>r<x.end);
};
assert.equal(cutoff.at(-1),1);
assert.ok(cutoff.every((x,i)=>!i||x>cutoff[i-1]));
const sites=['map1_grassland','map1_well','map2_sluice_ruins'];
const routes={};
function takeTemplate(site,i,challenge=false) {
  const seed=Math.imul(i+1,0x45d9f3b)>>>0;
  const s=new GameSession({storage:new MemoryStorage()});
  s.startNew(fresh());
  if(site==='map1_well')s.game.worldJourney.visited.push('02');
  if(site==='map2_sluice_ruins')s.game.worldJourney.stones.push('map_stone_2');
  startRun(data,s,{dungeonId:site,stoneId:'00',...(site==='map2_sluice_ruins'?{worldStoneId:'map_stone_2'}:{}),seed,quizState:{asked:0}});
  const route=data.dungeonFloors.filter(f=>f.dungeonId===site);
  const enemies=[];
  let gold=0,mainGear=0,powder=0,stone=0,wholeStone=0;
  for(let j=0;j<(site==='map2_sluice_ruins'?5:route.length);j++){
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,challenge?'challenge':'skip',s.run.bountyEncounter.instanceId);
    const group=s.run.battle.enemies;
    for(const e of group){enemies.push({id:e.monsterId,role:dropRefreshRole(data,e)});e.hp=0;}
    s.run.battle.result='win';
    const l=afterBattle(data,s).loot;
    gold+=l.gold;mainGear+=l.gear.length;
    powder+=l.materials.filter(m=>m.id==='enchant_powder').reduce((x,m)=>x+m.count,0);
    stone+=l.materials.filter(m=>/enhancement_stone_fragment_/.test(m.id)).reduce((x,m)=>x+m.count,0);
    wholeStone+=l.materials.filter(m=>/^enhancement_stone_[1-5]$/.test(m.id)).reduce((x,m)=>x+m.count,0);
  }
  return {enemies,gold,mainGear,powder,stone,wholeStone};
}
for(const site of sites)routes[site]=Array.from({length:192},(_,i)=>takeTemplate(site,i));
const bountyTemplates=Array.from({length:192},(_,i)=>takeTemplate('map1_grassland',i,true));
const meanBounties=bountyTemplates.reduce((s,t)=>s+t.enemies.filter(e=>e.role==='bounty').length,0)/192;
const disposals={};
const masks=new Map();
const pool=(star,incense)=>{
  let end=0;
  return dropRefreshPool(data,star).map(r=>({...r,end:end+=r.weight*(incense&&r.category==='weapon'&&r.kind==='sword'?10:1)}));
};
const namedCache=new Map();
for(const star of [1,2])for(const l of dropRefreshPool(data,star)){
  const representative=l.defs[0];
  disposals[star]??=tiers.map(rarity=>{
    const g=makeGear({},representative.id,{});
    g.dropRefresh=true;g.craftRating={rarity};g.rarity=rarity;
    const yieldRow=bulkDismantleYield(data,[g]);
    return {G:sellPrice(data,g),fragments:total(yieldRow.fragments),fragmentByType:yieldRow.fragments,powder:yieldRow.powder};
  });
  if(l.category==='weapon')for(const d of l.defs)masks.set(d.id,party.reduce((m,c,j)=>m|(canEquip(data,c,'weapon',{id:d.id,enh:0,rarity:'common'}).ok&&['S','A','B'].includes(aptitudeGrade(data,c.job,d))?1<<j:0),0));
}
function addMatch(bits,mask){
  let next=bits;
  for(let s=0;s<64;s++)if(bits&(1n<<BigInt(s)))for(let j=0;j<6;j++)if((mask&1<<j)&&!(s&1<<j))next|=1n<<BigInt(s|1<<j);
  return next;
}
const freshTotals=()=>({gear:0,rarity:Array(7).fill(0),cat:Array(5).fill(0),ge1:0,origin:0,swordHigh:0,ironOrigin:0,twoHighEffects:0,sale:0,fragments:0,powder:0,battleGold:0});
function simulate(site,star,scenario,incense,challenge=false) {
  const [normal,strong,midboss,double]=scenario;
  const bag=pool(star,incense);
  const rates={normal,strong,midboss,boss:1,bounty:1};
  const totals=Object.fromEntries(raidCount.map(n=>[n,freshTotals()]));
  const times={firstGear:[],sixApt:[],firstLegendary:[],firstOrigin:[],firstSwordHigh:[],firstIronOrigin:[],firstTwoHighEffects:[]};
  const distribution=Object.fromEntries(raidCount.map(n=>[n,[]]));
  const namedRole=new Set(['midboss','boss','bounty']);
  for(let i=0;i<N;i++){
    const rng=rngFor(i,0x9e3779b1), routeRng=rngFor(i,0x85ebca6b);
    const a=freshTotals(),first={};
    let fits=1n;
    for(let j=1;j<=100;j++){
      const t=pick(challenge?bountyTemplates:routes[site],routeRng);
      a.battleGold+=t.gold;
      for(const e of t.enemies){
        if(rng()>=rates[e.role])continue;
        let list=[];
        if(namedRole.has(e.role)){
          const key=star+':'+e.id;
          if(!namedCache.has(key)){
            let end=0;
            namedCache.set(key,dropRefreshNamed(data,e.id,star).map(x=>({...x,end:end+=x.weight})));
          }
          list=namedCache.get(key);
        }
        const main=weighted(list.length?list:bag,rng);
        const lucky=main.def??pick(main.defs,rng);
        collect(lucky);
        if(double&&(e.role==='boss'||e.role==='bounty'))collect(pick(weighted(bag,rng).defs,rng));
      }
      if(a.gear&&!first.firstGear)first.firstGear=j;
      if((fits&(1n<<63n))&&!first.sixApt)first.sixApt=j;
      for(const [k,x] of Object.entries({firstLegendary:a.ge1,firstOrigin:a.origin,firstSwordHigh:a.swordHigh,firstIronOrigin:a.ironOrigin,firstTwoHighEffects:a.twoHighEffects}))if(x&&!first[k])first[k]=j;
      if(raidCount.includes(j)){
        const out=totals[j];
        distribution[j].push(a.gear);
        for(const k of Object.keys(out)){
          if(Array.isArray(out[k])) a[k].forEach((v,z)=>out[k][z]+=v);
          else out[k]+=k==='gear'||['sale','fragments','powder','battleGold'].includes(k)?a[k]:Number(a[k]>0);
        }
      }
    }
    for(const k of Object.keys(times))times[k].push(first[k]??101);
    function collect(d){
      const r=rng(),idx=cutoff.findIndex(x=>r<x),kind=d.kind;
      const category=['head','body','arm'].includes(d.slot)?'armor':d.slot;
      a.gear++;a.rarity[idx]++;a.cat[cats.indexOf(category)]++;
      if(idx>=4)a.ge1++;
      if(idx===6)a.origin++;
      if(idx>=4&&kind==='sword'&&category==='weapon')a.swordHigh++;
      if(idx===6&&d.id==='sword_t2')a.ironOrigin++;
      let highs=0;
      for(let rolls=0;rolls<idx;rolls++)if(rng()>=.9)highs++;
      if(highs>=2)a.twoHighEffects++;
      const c=disposals[star][idx];
      a.sale+=c.G;a.fragments+=c.fragments;a.powder+=c.powder;
      if(!(fits&(1n<<63n))&&masks.get(d.id))fits=addMatch(fits,masks.get(d.id));
    }
  }
  return {site,star,scenario,incense,challenge,units:{sale:'全売却上限',fragments:'全分解の代替ケース',twoHighEffects:'独立一様な数値抽選のみの設計用上限（固定値や候補枯渇は未反映）'},
    at:Object.fromEntries(raidCount.map(n=>[n,{...Object.fromEntries(Object.entries(totals[n]).map(([k,v])=>[k,Array.isArray(v)?v.map(z=>mean(z)):mean(v)])),gearP10:q(distribution[n],.1),gearP50:q(distribution[n],.5),gearP90:q(distribution[n],.9),noGear:mean(distribution[n].filter(x=>!x).length)}])),
    times:Object.fromEntries(Object.entries(times).map(([k,a])=>[k,{p50:q(a,.5),p90:q(a,.9),censoredAt100:mean(a.filter(x=>x===101).length)}]))};
}
// Exact conditional probability given the sampled encounter distribution. Rare-name tails
// do not need millions of item rolls. The stay-on-one-route repetition is intentional.
function exactRareTails(site,star,scenario,incense,challenge=false){
  const [normal,strong,midboss,double]=scenario;
  const rates={normal,strong,midboss,boss:1,bounty:1};
  const bag=pool(star,incense);
  const events={
    legendary:d=>.08,origin:d=>.005,swordLegendary:d=>d.slot==='weapon'&&d.kind==='sword'?.08:0,
    ironOrigin:d=>d.id==='sword_t2'?.005:0,
    twoHighEffects:d=>cutoff.reduce((v,c,i)=>v+(c-(cutoff[i-1]??0))*(1-.9**i-(i?i*.1*.9**(i-1):0)),0)
  };
  const average=(rows,f)=>rows.reduce((a,x,i)=>a+(x.end-(rows[i-1]?.end??0))*(x.def?f(x.def):x.defs.reduce((k,d)=>k+f(d),0)/x.defs.length),0)/rows.at(-1).end;
  return Object.fromEntries(Object.entries(events).map(([k,f])=>{
    const normalSuccess=average(bag,f);
    const samples=challenge?bountyTemplates:routes[site];
    const p0=samples.reduce((s,t)=>s+t.enemies.reduce((p,e)=>{
      const list=namedCache.get(star+':'+e.id);
      const namedSuccess=['midboss','boss','bounty'].includes(e.role)&&list?.length?average(list,f):normalSuccess;
      const second=double&&['boss','bounty'].includes(e.role)?normalSuccess:0;
      return p*(1-rates[e.role]+rates[e.role]*(1-namedSuccess)*(1-second));
    },1),0)/samples.length;
    const wait=p=>p0>=1-Number.EPSILON?null:Math.ceil(Math.log1p(-p)/Math.log(p0));
    return [k,{p50:wait(.5),p90:wait(.9),chance:Object.fromEntries(raidCount.map(n=>[n,+(1-p0**n).toFixed(8)]))}];
  }));
}
const cost=[];
for(const [star,id] of [[1,'sword_t2'],[2,dropRefreshPool(data,2).find(r=>r.kind==='sword').defs[0].id]]){
  const game=fresh(),steps=[];
  let expectedG=0;
  const expectedStones={};
  for(let enh=0;enh<10;enh++){
    const gear=makeGear(game,id,{enh});gear.enh=enh;
    const quote=enhanceQuote(data,game,gear);
    if(!quote?.row)continue;
    const pity=data.balance.equipment_economy.enhance.pityPerFailure;
    let miss=1,attempts=0;
    for(let i=0;miss>1e-10;i++){
      attempts+=miss;
      miss*=1-Math.min(1,quote.odds+i*pity);
    }
    expectedG+=attempts*quote.price;
    expectedStones[quote.stone.id]=(expectedStones[quote.stone.id]??0)+attempts*quote.stone.count;
    steps.push({to:enh+1,price:quote.price,expectedAttempts:+attempts.toFixed(4),cumulativeExpectedG:+expectedG.toFixed(2),stone:quote.stone,cumulativeExpectedStones:Object.fromEntries(Object.entries(expectedStones).map(([k,v])=>[k,+v.toFixed(3)])),basicMaterials:quote.basicMaterials,permittedAtStart:quote.unlocked});
  }
  const def=data.equipment.get(id);
  cost.push({star,id,steps,rerolls:Object.fromEntries(['full','value'].map(k=>[k,{G:enchantCost(data,def,k),powder:enchantPowderCost(data,k)}]))});
}
const outputs={
  seedCount:N,expeditionFee:data.worldRoutes.expeditionFee,meanOptionalBountiesPerGrassTrip:meanBounties,
  assumptions:['Known formations resampled, forced wins and safe returns; bounty declined except in the marked grassland scenario. Sluice = first five wins only.',
    'No player stock, eventual equip upgrades, losses, quest/shop/healing expenses, or learned bonuses simulated.',
    'The .15 scenario applies core #462 chances but NEW tiers. The legacy current-main observations are separate.',
    'Only sword weights multiplied ×10; forced use each trip, not self-sustaining on all routes.',
    '101 on wait quantiles means >100. Sim observations at 0 are not exact mathematical probabilities.',
    'High quality = independent uniform ≥90th percentile; two rolls is an upper model, no fixed-value effects.'],
  order:{tiers,cats},
  current:Object.fromEntries(sites.map(site=>[site,{mainGearPerTrip:mean(routes[site].reduce((s,a)=>s+a.mainGear,0),192),battleGPerTrip:mean(routes[site].reduce((s,a)=>s+a.gold,0),192),powderPerTrip:mean(routes[site].reduce((s,a)=>s+a.powder,0),192),wholeStonePerTrip:mean(routes[site].reduce((s,a)=>s+a.wholeStone,0),192),fragmentPerTrip:mean(routes[site].reduce((s,a)=>s+a.stone,0),192),roles:Object.fromEntries(['normal','strong','midboss','boss','bounty'].map(k=>[k,mean(routes[site].reduce((s,a)=>s+a.enemies.filter(e=>e.role===k).length,0),192)]))}])),
  jobExample:{startGold:fresh().gold,startingJobs:party.map(x=>x.job),gunnerFirstFee:jobChangeFee(data,party[0],'gunner')},
  disposals,cost,
  scenarios:cases.flatMap(c=>[false,true].map(incense=>simulate(sites[0],1,c,incense)))
    .concat([sites[1],sites[2]].flatMap((site,i)=>[cases[1],cases[2]].map(c=>simulate(site,i+1,c,false))))
    .concat(simulate(sites[0],1,cases[2],false,true))
};
for(const s of outputs.scenarios){
  s.exactRareTails=exactRareTails(s.site,s.star,s.scenario,s.incense,s.challenge);
  for(const a of Object.values(s.at)){
    assert.ok(Math.abs(total(a.rarity)-a.gear)<0.00005);
    assert.ok(Math.abs(total(a.cat)-a.gear)<0.00005);
    assert.ok(a.gearP10<=a.gearP50 && a.gearP50<=a.gearP90 && a.noGear>=0 && a.noGear<=1);
  }
}
for(let i=0;i<cases.length;i++){
  const a=outputs.scenarios[i*2],b=outputs.scenarios[i*2+1];
  assert.equal(a.at[100].gear,b.at[100].gear);
  assert.deepEqual(a.exactRareTails.origin,b.exactRareTails.origin);
  assert.ok(a.exactRareTails.ironOrigin.chance[100]<b.exactRareTails.ironOrigin.chance[100]);
}
writeFileSync(new URL('./drops-results.json',import.meta.url),JSON.stringify(outputs,null,2)+'\n');
