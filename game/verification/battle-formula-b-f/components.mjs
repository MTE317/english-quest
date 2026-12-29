// Phase C synthetic component diagnostics, not natural acquisition nor wins.
// Uses public loader, stat calculator, recommendation, attack conversion and
// magic stone calculation functions. No game values or player saves are edited.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {computeStats,equipRecommended,gearDef,weaponPower,spellPower,mndHealingBase} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {mintFixedEquipmentBatch} from '../../js/fixed-equipment.js';
import {makeEncounter,floorRow} from '../../js/encounter.js';
import {rngFor} from '../../../sim/balance.mjs';
import {elementMul} from '../../js/battle.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {magicStoneGuard} from '../../js/magic-stone-skill-guards.js';
import {validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {convertMagicStoneParts,stoneComponentBonus,stonePenetration,stoneCritical,stoneLimitedDamage} from '../../js/magic-stone-combat.js';
import {splitDamage,defenseFactor,affinityAverage} from '../../js/combat-formula.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
assert.equal(data.fixedEquipmentPublicRelease,true);
assert.equal(data.jobs.length,50);assert.equal(data.skills.size,850);assert.equal(catalog.listEffects().length,65);
const out={method:{synthetic:true,seed:29122026,level:'10*star-5',qualities:[0,3],componentCore:1,
  componentCritical:1.5,basePenetration:0,componentStatus:'all four pursuit categories assumed active for a ceiling, not a typical battle',
  raceGate:'assumes representative target race already known',defense:'actual encounter DEF/RES, unbuffed',
  stress:'component core .4, initial DEF/RES penetration .65/.85 and crit 2.9; synthetic boundary only',
  note:'No full combat or damage-to-HP claim in components. Before/after engine fights are separate.'},baseJobs:[],gear:[],stoneExtrema:[]};
const stats=(s)=>Object.fromEntries(['hp','mp','str','dex','mag','mnd','def','res','spd','luk','attack','crit','evasion','statusResist'].map(k=>[k,s[k]]));
const g=createNewGame(data,defaultPartySpecs(data));
const clearGear=m=>{m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));};
for(let star=1;star<=12;star++){
  const lv=star*10-5;
  for(const job of data.jobs){const m=structuredClone(g.party[0]);m.job=job.id;m.visitedJobs=[job.id];m.lv=lv;m.learned=[];m.loadout=null;clearGear(m);out.baseJobs.push({star,lv,job:job.id,stats:stats(computeStats(data,m))});}
  for(const quality of [0,3]){
    const game=createNewGame(data,defaultPartySpecs(data));
    for(const m of game.party){
      m.lv=lv;
      game.storage.gear=mintFixedEquipmentBatch(data.fixedEquipmentCatalog,game,data.fixedEquipmentCatalog.atStar(star)
        .flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality}))));
      equipRecommended(data,game,m,{targetStar:star});const s=computeStats(data,m),w=equipmentWeight(data,m);
      assert(w.ok);assert(m.equip.weapon);
      const equipment=Object.entries(m.equip).filter(([,x])=>x).map(([slot,x])=>({slot,id:x.id,quality:x.quality,star:gearDef(data,x).star}));
      assert(equipment.every(x=>x.star===star&&x.quality===quality));
      out.gear.push({star,lv,quality,job:m.job,weight:w.total,cap:w.cap,equipment,stats:stats(s),
        weapon:weaponPower(data,m,m.equip.weapon),spell:spellPower(data,m),heal:mndHealingBase(data,s.mnd,spellPower(data,m))});
    }
  }
  const node=data.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending&&Array.from({length:n.battles},(_,i)=>floorRow(data,n.id,i+1)).some(r=>!r.worldFixedEncounter));
  const floor=Array.from({length:node.battles},(_,i)=>floorRow(data,node.id,i+1)).find(r=>!r.worldFixedEncounter).floor;
  const enemy=makeEncounter(data,node.id,floor,rngFor(29122026+star))[0];
  const groups=[{skill:'NORMAL',group:'blade',base:'weapon',kind:'phys',el:'slash',normal:true},
    {skill:'V2-warrior-A01',group:'blade',base:'weapon',kind:'phys',el:'slash',normal:false},
    {skill:'V2-black_mage-A01',group:'focus',base:'mag',kind:'mag',el:'fire',normal:false}];
  for(const p of groups){
    const relevant=catalog.listItems().filter(v=>v.unlockStar<=star&&(v.group==='all'||v.group===p.group)
      &&['A','R','B','W','F','K','C12','C8','C50','M','MX','Q'].includes(magicStoneGuard(p.skill,v.effectId))
      &&(v.exclusive!=='race'||enemy.types.includes(v.target))
      &&(!v.effectId.startsWith('phys_')||p.base==='weapon'&&v.effectId==='phys_'+p.el));
    const componentOpts={elements:[p.el],base:p.base,kind:p.kind,fixedElements:[p.el]};
    const baseVal=100*1.5*elementMul(data,enemy,p.el)*defenseFactor(p.base==='weapon'?enemy.def:enemy.res);
    let max=null,count=0,overCap=0;
    let stressCap=0,stressAddCap=0,stressMax=0;
    const ids=new Set(), exclusives=new Set(), cur=[];
    function check(){
      count++;
      const root={originSkillId:p.skill,stones:cur,startStatusesByTarget:{e:['poison','sleep','bind','curse']}};
      const plan=convertMagicStoneParts(root,componentOpts);
      let peakAdd=0,peakMultiplier=0,stressPeak=0;
      const value=splitDamage(100,plan.elements,(el,physical)=>{
        const rate=elementMul(data,enemy,el),df=physical?enemy.def:enemy.res;
        const add=stoneComponentBonus(root,plan,{el,enemyTypes:enemy.types,weak:rate>=1.5,base:p.base,kind:p.kind,selectedNormal:p.normal,offhand:false,targetStableId:'e'});
        const d0=rate*1.5*defenseFactor(df),d1=(1+add)*rate*stoneCritical(root,true,1.5)*defenseFactor(df*(1-stonePenetration(root,physical,0)));
        const limited=stoneLimitedDamage(d0,d1);
        if(d0>0)peakMultiplier=Math.max(peakMultiplier,limited/d0);
        peakAdd=Math.max(peakAdd,add);
        assert(peakMultiplier<=1.5+1e-10 && peakAdd<=.35+1e-10);
        // Deliberate component stress, not a claimed attainable build: start
        // near penetration/critical caps with a depressed pre-stone coefficient.
        const p0=physical?.65:.85,p1=stonePenetration(root,physical,p0);
        const c1=stoneCritical(root,true,2.9);
        assert(p1<=(physical?.70:.90)+1e-12 && c1<=3+1e-12);
        const stress0=.4*rate*2.9*defenseFactor(df*(1-p0));
        const stress1=stoneLimitedDamage(stress0,(.4+add)*rate*c1*defenseFactor(df*(1-p1)));
        if(stress0>0)stressPeak=Math.max(stressPeak,stress1/stress0);
        assert(stressPeak<=1.5+1e-10);
        return limited;
      },plan.shares);
      if(peakMultiplier>=1.5-1e-12)overCap++;
      if(stressPeak>=1.5-1e-12)stressCap++;
      if(peakAdd>=.35-1e-12)stressAddCap++;
      stressMax=Math.max(stressMax,stressPeak);
      if(!max||value>max.value){max={value,items:cur.map(x=>x.itemId),peakAdd,peakMultiplier,affinity:affinityAverage(plan.elements,el=>elementMul(data,enemy,el),plan.shares)};}
    }
    function visit(i,cost){
      check();
      for(let j=i;j<relevant.length;j++){
        const x=relevant[j];
        if(cost+x.cost>magicStoneCapacity(star)||ids.has(x.effectId)||x.exclusive&&exclusives.has(x.exclusive))continue;
        ids.add(x.effectId);if(x.exclusive)exclusives.add(x.exclusive);cur.push(x);
        visit(j+1,cost+x.cost);
        cur.pop();ids.delete(x.effectId);if(x.exclusive)exclusives.delete(x.exclusive);
      }
    }
    visit(0,0);
    validateMagicStoneLoadout(max.items.map((itemId,slotIndex)=>({uid:'diag:'+slotIndex,itemId,slotIndex})),{star,group:p.group,knownRaces:new Set(enemy.types)});
    out.stoneExtrema.push({star,skill:p.skill,enemy:enemy.monsterId,site:node.id,floor,def:enemy.def,res:enemy.res,legalRelevantCombos:count,hit1p5cap:overCap,stress1p5cap:stressCap,addCap:stressAddCap,stressMax,
      unmodified:baseVal,ratio:baseVal>0?max.value/baseVal:null,maximum:max});
  }
  console.log('star',star,'gear rows',out.gear.length,'component legal combos',out.stoneExtrema.filter(x=>x.star===star).reduce((n,x)=>n+x.legalRelevantCombos,0));
}
writeFileSync(process.env.OUT??new URL('./components.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
