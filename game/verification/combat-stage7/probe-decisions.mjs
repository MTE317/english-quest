// Candidate-only diagnostics: not connected to battle or used for balance activation.
import { readFileSync } from 'node:fs';
import { actionGate, defaultRules, grouped, incoming, resourceBudget, statusChance } from '../combat-integration/candidate.mjs';
const round = n => Math.round(n * 1000) / 1000;
const csvData = new URL('../../../docs/design/integrated-builds-v3-20261212/equipment-cases.csv', import.meta.url);
const cap100 = (total, cap) => Math.min(total, cap);
const magic = [];
for (const gear of [0, .25, .4]) {
  for (const spell of [{ label:'魔力集中', gain:.35, cost:.2 }, { label:'禁断の権能', gain:.4, cost:.3 }]) {
    const core = .225;
    for (const mode of ['cap40','cap60','cap80','costWithinGroup','sourceCaps40','noCostIfCapped']) {
      const cap = {cap40:.4,cap60:.6,cap80:.8,costWithinGroup:.4,sourceCaps40:.4,noCostIfCapped:.4}[mode];
      const base = mode==='sourceCaps40' ? cap100(gear,cap)+cap100(core,cap) : cap100(gear+core,cap);
      const equipped = mode==='costWithinGroup' ? base+spell.gain
        : mode==='sourceCaps40' ? cap100(gear,cap)+cap100(core+spell.gain,cap)
        : cap100(gear+core+spell.gain,cap);
      const applied=cap100(equipped,1), extra=mode==='noCostIfCapped'&&applied===base?0:spell.cost;
      magic.push({gear,skill:spell.label,mode,marginal:round((1+applied)/(1+base)-1),
        extraMpFraction:extra,relativeDamagePerMp:round((1+applied)/(1+base)/(1+extra))});
    }
  }
}
const healInputs={mnd:200,weaponSupport:180,power:1,hp:500,maxHp:1000,requestedBarrierRatio:.4,
  permanentPassive:1,gearHeal:.2,conditional:.25,otherMnd:30};
const heal = [];
for(const mode of ['cap100','cap150','sourceCaps','shiftToMnd','splitImmediatePeriodic','overflowBarrier']) {
  const mnd=healInputs.mnd+(mode==='shiftToMnd'?healInputs.otherMnd:0);
  const gear=mode==='shiftToMnd'?0:healInputs.gearHeal;
  const h=mnd+Math.min(healInputs.weaponSupport*.5,mnd*.35);
  for(const periodic of [false,true]){
    const cap=mode==='cap150'?1.5:mode==='splitImmediatePeriodic'&&periodic?1.2:1;
    const permanent=Math.min(cap,healInputs.permanentPassive+(mode==='sourceCaps'?0:gear))
      +(mode==='sourceCaps'?Math.min(.25,gear):0);
    const total=Math.round(h*healInputs.power*(1+permanent+healInputs.conditional));
    const actual=Math.min(total,healInputs.maxHp-healInputs.hp);
    heal.push({mode,periodic,base:h,beforeOverheal:total,actual,overheal:total-actual,
      barrier:mode==='overflowBarrier'?Math.min(healInputs.maxHp*.2,Math.floor((total-actual)*healInputs.requestedBarrierRatio)):0});
  }
}
// Accuracy of the preparation, survival of the same target, and status
// success are factors, not independent estimates taken from the campaign.
const conditional = [];
for(const casts of [2,4,10]) for(const p of [.15,.35,.65,.85]){
  const basic=casts, preparationActions=1;
  // Once prepared, an illustrative 2.0x payoff applies with p per remaining action.
  conditional.push({actionBudget:casts,conditionRate:p,prep:preparationActions,
    expectedRelativeDamage:round((casts-preparationActions)*(1+p)/basic)});
}
const evasion=[];for(const base of [.30,.45,.60])for(const gear of [0,.15,.3]){
  const effective=Math.min(.6,base+gear);
  evasion.push({base,gear,effective:round(effective),wasted:round(base+gear-effective)});
}
const mp=[];
for(const cap of ['unlimited','perBattle','perExpedition','person','transferOnly']){
  const maxMp=100,casts=6,share=6,generate=12;
  const totalMax=maxMp*share;
  let granted=0, remaining=Math.floor(totalMax*.5);
  const individual=Array(share).fill(Math.floor(maxMp*.5));
  for(let bi=0;bi<3;bi++){
    if(cap==='perBattle')remaining=Math.floor(totalMax*.5);
    for(let i=0;i<casts;i++){
      if(cap==='unlimited')granted+=generate*share;
      else if(cap==='person')for(let member=0;member<share;member++){
        // Concentrated deficit on two roles: demonstrate stranded personal budgets.
        const paid=Math.min(member<2?generate:0,individual[member]);
        granted+=paid;individual[member]-=paid;
      } else if(cap!=='transferOnly'){
        const paid=Math.min(remaining,2*generate);
        remaining-=paid;granted+=paid;
      }
    }
  }
  // Also report same-deficit unlimited comparator; transfer never creates net MP.
  mp.push({mode:cap,partyMaxMp:totalMax,battles:3,castsPerBattle:casts,
    missingRecipients:2,attemptedAtFullHeadroom:3*casts*generate*share,
    generatedUnderTwoDeficits:cap==='unlimited'?3*casts*generate*2:granted});
}
const simpleCsv = line => [...line.matchAll(/"((?:[^"]|"")*)"|([^,]+)/g)].map(m=>m[1]?.replaceAll('""','"')??m[2]);
const equipmentRows = readFileSync(csvData,'utf8').trim().split(/\r?\n/).slice(1).map(simpleCsv);
if(equipmentRows.length!==126)throw Error('Invalid build audit input');
const weight = equipmentRows.map(([build,star,_level,rawWeight,rawCap])=>{
  const load=Number(rawWeight),cap=Number(rawCap);return {build,star:Number(star),weight:load,cap,margin:cap-load};
});
const caps=grouped('offensive',[{key:'normal',rate:1},{key:'generic',rate:1}],defaultRules)
  *grouped('elemental',[{key:'element',rate:1.5}],defaultRules)
  *grouped('conditional',[{key:'species',rate:.6},{key:'status',rate:.6}],defaultRules);
const repeated=new Set([0,1,2].map(hits=>statusChance({id:'stun',equipment:[.1],passive:[.15],boss:true,control:true,hits})));
const gate=actionGate(), trigger={type:'follow',actor:0,rootAction:7,round:0};
const budget=resourceBudget(600,.5);
const extremes={simultaneousMultiplierBound:caps,afterWeaknessAndCritBound:caps*6,
  firstBossControlChanceFromSix:round(1-(1-[...repeated][0])**6),
  repeatedSameControlChanceFromSix:round(1-(1-[...repeated][1])**6),
  followFirst:gate(trigger),followDuplicate:gate(trigger),recursiveFollow:gate({...trigger,depth:1}),
  guardAfterFloor:incoming({amount:1000,resistance:.8,physicalCut:.7,guard:.5}).hp,
  floorAfterGuard:incoming({amount:1000,resistance:.8,physicalCut:.7,guard:.5,floorBeforeGuard:false}).hp,
  generationExhaustion:Array.from({length:3},()=>budget.generate(150,150)),
  exFromUltimate:budget.ex(100,{source:'hit',root:'test',fromUltimate:true})};
console.log(JSON.stringify({scope:'static candidate sensitivity; no battle simulation',magic,heal,conditional,evasion,mp,
  weight:{total:weight.length,over:weight.filter(w=>w.margin<0).length,marginAtLeast4:weight.filter(w=>w.margin>=4).length,
    examples:weight.filter(w=>[1,4,7].includes(w.star))},extremes},null,2));
