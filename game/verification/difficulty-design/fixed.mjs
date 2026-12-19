// English Quest fixed-party benchmarks. This file is never loaded by the game.
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadLiveData } from './live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { aptitudeGrade, canEquip, computeStats, gearDef, makeGear, maxHp, maxMp, spellPower } from '../../js/character.js';
import { learnAndEquipSkill, learnBlock, upgradeSkill, upgradeSkillBlock, learnedSkillLevel } from '../../js/growth.js';
import { createBattle, collectBattleHits, makeEnemy, enemyIntent, nextTurn, prepareQuizAction, actionOptions, setPending,
  resolvePending } from '../../js/battle.js';
import { dropRefreshPool, dropRefreshRole } from '../../js/drop-refresh.js';
import { makeEncounter } from '../../js/encounter.js';
import { RARITY_FIRST, RARITY_FIRST_IDS } from '../../js/rarity-first.js';
import { commonAffixV2Candidates, affixV2CommonBasis, affixV2Sample, AFFIX_V2 } from '../../js/affix-rulebook-v2.js';
import { withCraftFixedEffects } from '../../js/individual-equipment.js';
import { craftAccess } from '../../js/craft-access.js';
import { workshopEnhanceCap } from '../../js/facilities.js';
import { rngFor } from '../../../sim/balance.mjs';

const configs = [
  ['map1_well','E',90], ['map2_stoneguard_pass','E+',120], ['map2_forest_king_gate','D',180],
  ['map3_ocean_palace','D+',240], ['map4_thundercrest','C',320], ['map5_ancient_city_heart','C+',400],
  ['map5_sector_zero','B',500],
];
const target = [.10,.30,.45,.65,.85,.95];
const conditions = [
  ['previous_standard',-1,0,0,false],['same_common',0,0,0,false],['same_rare',0,2,0,false],
  ['same_rare3',0,2,3,false],['same_rare3_counter',0,2,3,true],['same_epic5_counter',0,3,5,true],
];
const lineup = ['warrior','knight','thief','hunter','black_mage','white_mage'];
const alternative = [
  ['monk','knight','thief','hunter','black_mage','white_mage'],
  ['warrior','knight','bard','hunter','black_mage','white_mage'],
];
const armor = {warrior:'heavy',knight:'heavy',thief:'light',hunter:'medium',black_mage:'light',white_mage:'light',monk:'medium',bard:'light'};
const preferences = {
  warrior:['sword','axe','greatsword'], knight:['spear','sword'], thief:['dagger'], hunter:['bow'],
  black_mage:['tome'], white_mage:['staff'], monk:['fist'],bard:['instrument'],
};
const profiles = {
  warrior:['A01','A03','A04','P01'], knight:['A02','A01','A03','P01'], thief:['A01','A05','A04','P01'], hunter:['A01','A05','A03','P01'],
  black_mage:['A01','A02','A03','A07','A08','A09','P01'],white_mage:['A01','A02','A03','A04','P01'],
  monk:['A01','A02','P01'],bard:['A01','A02','A03','P01'],
};
const clamp = (v,min,max)=>Math.max(min,Math.min(max,v));
const mean = xs => xs.length ? Math.round(xs.reduce((s,x)=>s+x,0)/xs.length*100)/100 : null;
const pct = (a,n) => Math.round(a/n*1e4)/100;
function gearFixture(data,g,m,slot,star,rarity,enh,pick,matchElement,defensiveElement) {
  const defs=dropRefreshPool(data,star).flatMap(row=>row.defs);
  const options=defs.filter(def=>def.slot===(slot==='offhand'?'shield':slot.startsWith('accessory')?'accessory':slot)
    && pick(def));
  assert(options.length, [m.job,slot,star].join(':'));
  const def=options.find(x=>x.armorStatus==='public'&&x.armorBaseStatsV1&&!Object.keys(x.intrinsicEffects??{}).length)??options[0];
  const config=data.balance.loot_refresh.rarityFirst, recipe=craftAccess(data,def)?.recipe;
  const identity=data.dropRefreshFixedIdentity?.get(def.id);
  const fixed=identity?{...identity,...recipe?.fixedEffects}:recipe?.fixedEffects;
  const canonical=withCraftFixedEffects(def,fixed);
  const pool=commonAffixV2Candidates(data,canonical);
  const bias = slot==='weapon' ? [
      ...(matchElement && !['black_mage','white_mage','bard'].includes(m.job)?['ELEMENT:'+matchElement]:[]),
      ...(['black_mage','white_mage','bard'].includes(m.job)
        ? (m.job==='white_mage'?['HEAL_POWER','MP_SAVE','MP','MAG']:['MAG','MP_SAVE','MP','CRT'])
        : ['STR','DEX','CRT','HP']),
    ] : [...(defensiveElement?['ELEM_RES:'+defensiveElement]:[]),'HP','DEF','RES','MP','ALL_STATUS_RES'];
  const affixes={}, positions={}, origins={};
  for(const _ of Array(rarity)) {
    const row=bias.map(id=>pool.find(r=>r.id===id&&!Object.keys(affixes).some(k=>k.split(':')[0]===r.family))).find(Boolean)
      ?? pool.find(r=>r.numeric&&!Object.keys(affixes).some(k=>k.split(':')[0]===r.family));
    assert(row);
    if(row.numeric) {
      affixes[row.id]=affixV2Sample(affixV2CommonBasis(data,canonical,row,'common'),()=>.55,data.balance.loot_refresh.affixMultiplier);
      positions[row.id]=.55;
    } else affixes[row.id]=row.min;
    origins[row.id]='common';
  }
  const gear=makeGear(g,def.id,{rarity:RARITY_FIRST_IDS[rarity],enh,affixes,affixOrigins:origins,affixGeneration:AFFIX_V2,effectSchema:AFFIX_V2,
    affixContext:{source:'drop',workshopMultiplier:data.balance.loot_refresh.affixMultiplier,rawIncludes:['star','rarity','workshop']},armorRulesGeneration:def.armorStatus?1:undefined});
  Object.assign(gear,{dropRefresh:true,dropRarityGeneration:RARITY_FIRST,dropRarityFill:config.gapFill[rarity],
    dropRarityEnhance:config.enhanceGapPerLevel,dropRarityStarOneBase:config.starOneWeaponBase,affixPositions:positions});
  if(recipe?.weaponBase!=null)gear.craftWeaponBase=recipe.weaponBase;
  if(def.dropBaseMultiplier!=null)gear.dropBaseMultiplier=def.dropBaseMultiplier;
  if(fixed)gear.craftFixedEffects={...fixed};
  assert(canEquip(data,m,slot,gear).ok, JSON.stringify([m.job,slot,def.id,canEquip(data,m,slot,gear)]));
  return gear;
}
function learn(data,m,id) {
  const s=data.skills.get(id);
  if (!s) return false;
  if (!learnBlock(data,m,s))learnAndEquipSkill(data,m,id);
  return m.loadout.actions.includes(id)||m.loadout.passives.includes(id);
}
const skillAction=(id,target,element)=>({type:'skill',skillId:id,target,...(element?{element}:{})});
function fixture(data,star,boss,c,party=lineup,phase='boss') {
  const [,offset,rarity,enh,counter]=conditions[c];
  const current=star+offset;
  const g=createNewGame(data,defaultPartySpecs(data).map((s,i)=>({...s,job:party[i]})));
  g.rank=configs[phase==='entry'&&star>1?star-2:star-1][1];
  const physical=boss.weak.find(el=>['slash','pierce','blunt'].includes(el));
  const exploit=boss.weak.find(el=>!['slash','pierce','blunt'].includes(el));
  const defElement=boss.skillProfile?.skills.filter(x=>x.magic&&x.element&&x.element!=='none').sort((a,b)=>(b.power??0)-(a.power??0))[0]?.element??boss.attackElement;
  let spending=[];
  for(const [i,m] of g.party.entries()){
    m.lv=star*10-(phase==='entry'?9:phase==='middle'?5:0);
    const budget=phase==='entry'&&star===1 ? m.ap : Math.floor(configs[star-1][2]*(phase==="entry" ? .35 : phase==="middle" ? .65 : 1)), stdRank=workshopEnhanceCap(data,g);
    m.ap=budget;
    let ids=profiles[m.job];
    if(counter&&m.job==='white_mage')ids=['A02','A01','A03','A04','P01'];
    if(counter&&m.job==='black_mage'&&exploit) {
      const match=[...data.skills.values()].find(s=>s.job==='black_mage'&&s.kind==='attack'&&s.elements?.includes(exploit));
      if(match)ids=[match.id.split('_').at(-1),...ids];
    }
    if(m.job==='white_mage'){
      const id='white_mage_A01';
      assert(learn(data,m,id));
      const prereq=star>=3?3:2;
      while(learnedSkillLevel(m,data.skills.get(id))<prereq&&!upgradeSkillBlock(data,m,data.skills.get(id)))upgradeSkill(data,m,id);
    }
    const used=[...new Set(ids)].filter(code=>learn(data,m,m.job+'_'+code));
    for(const code of used.slice(0,star>=3?3:2)){
      const id=m.job+'_'+code;
      while(learnedSkillLevel(m,data.skills.get(id))<Math.min(4,1+Math.floor((star+1)/2))
        &&!upgradeSkillBlock(data,m,data.skills.get(id)))upgradeSkill(data,m,id);
    }
    spending.push({budget,used:budget-m.ap,workshopCap:stdRank});
    if(current>0) {
      const opts=dropRefreshPool(data,current).filter(p=>p.category==='weapon'&&p.defs.some(def=>['S','A'].includes(aptitudeGrade(data,m.job,def))));
      const desired=preferences[m.job];
      const match=counter&&physical&&m.job==='warrior' ? opts.find(p=>p.defs.some(def=>data.weaponTypes.get(def.kind)?.elements.includes(physical))) : null;
      const selected=match?.kind??desired.find(k=>opts.some(p=>p.kind===k))??opts[0]?.kind;
      m.equip.weapon=gearFixture(data,g,m,'weapon',current,rarity,enh,def=>def.kind===selected,exploit&&counter?exploit:null);
      if(m.equip.offhand&&!canEquip(data,m,'offhand',m.equip.offhand).ok)m.equip.offhand=null;
      for(const slot of ['head','body','arm']) {
        const s0=(rarity>=2&&slot!=='body')?Math.max(1,current-1):current;
        m.equip[slot]=gearFixture(data,g,m,slot,s0,slot==='body'&&rarity>=2?1:0,0,def=>def.armorWeight===armor[m.job],null,defElement);
      }
      if(m.job==='knight') {
        const shield=dropRefreshPool(data,current).find(p=>p.category==='shield'&&p.kind==='shield');
        if(shield) m.equip.offhand=gearFixture(data,g,m,'offhand',current,rarity>=2?1:0,0,def=>def.kind==='shield',null,defElement);
      }
      if(current>=2||counter)m.equip.cloak=gearFixture(data,g,m,'cloak',current,counter?1:0,0,()=>true,null,defElement);
      if(counter)m.equip.accessory1=gearFixture(data,g,m,'accessory1',current,2,0,
        def=>['ring','necklace','charm'].includes(def.kind),null,defElement);
    }
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const snapshot=g.party.map((m,i)=>({job:m.job,lv:m.lv,...spending[i],stats:computeStats(data,m),spell:spellPower(data,m),
    skillLevels:Object.fromEntries([...m.loadout.actions,...m.loadout.passives].map(id=>[id,learnedSkillLevel(m,data.skills.get(id))])),
    gear:Object.fromEntries(Object.entries(m.equip).filter(([,gear])=>gear).map(([slot,gear])=>[slot,
      {id:gear.id,star:gearDef(data,gear).star,rarity:gear.rarity,enh:gear.enh,affixes:gear.affixes}]))}));
  return {g,counter,snapshot};
}

function select(data,g,b,setup,options) {
  const i=b.turn.i,m=g.party[i], counter=setup.counter;
  const boss=b.enemies.findIndex(e=>e.boss&&e.hp>0), foe=b.enemies[boss>=0?boss:0];
  const enemyTarget=b.enemies.map((e,j)=>[e,j]).filter(([e])=>e.hp>0).sort((a,z)=>a[0].hp-z[0].hp)[0]?.[1]??0;
  const available=options.skills.filter(x=>!x.reason);
  const skill=id=>available.find(x=>x.skill.id===id);
  const living=g.party.map((a,j)=>({a,j,ratio:a.hp/setup.snapshot[j].stats.hp})).filter(({a})=>a.hp>0).sort((a,z)=>a.ratio-z.ratio);
  const hurt=living.filter(x=>x.ratio<(counter ? .8 : .68));
  const eligible=living.filter(({j})=>!b.allies[j].statuses.curse&&!b.allies[j].statuses.petrify);
  const target=eligible[0]?.j??living[0]?.j??i;
  const charged=counter&&b.enemies.some(e=>e.hp>0&&enemyIntent(data,e,b.round).warning);
  if (m.job==='white_mage') {
    const fallen=g.party.findIndex(a=>a.hp<=0);
    if(counter&&fallen>=0&&skill('white_mage_A04')&&living[0]?.ratio>.38)return skillAction('white_mage_A04',fallen);
    if(hurt.length>=2&&skill('white_mage_A02'))return skillAction('white_mage_A02',target);
    if((eligible[0]?.ratio??1)<(counter ? .69 : .53)&&skill('white_mage_A01'))return skillAction('white_mage_A01',target);
    const silenced=counter&&living.find(({j})=>b.allies[j].statuses.silence||b.allies[j].statuses.paralysis);
    if(silenced&&skill('white_mage_A03'))return skillAction('white_mage_A03',silenced.j);
  }
  if(m.job==='knight') {
    if(counter&&skill('knight_A01')&&charged&&eligible[0]&&eligible[0].j!==i&&eligible[0].ratio<.72)return skillAction('knight_A01',eligible[0].j);
    if(skill('knight_A02')&&!b.partyBuffs.def&&b.round<=(counter?6:2))return skillAction('knight_A02',i);
  }
  if (charged&&living.find(x=>x.j===i)?.ratio<.47)return {type:'redesignGuard'};
  if (m.job==='bard') {
    const buff=available.find(x=>x.skill.kind==='party_buff'&&Object.keys(x.skill.effect.buff??{}).some(k=>!b.partyBuffs[k]));
    if(buff&&b.round<=2)return skillAction(buff.skill.id,i);
  }
  const attacks=available.filter(x=>x.skill.kind==='attack');
  if(counter&&m.job==='black_mage') {
    const match=attacks.find(x=>x.elements.some(el=>foe?.weak.includes(el)||foe?.strongWeak.includes(el)));
    if(match)return skillAction(match.skill.id,enemyTarget,match.elements.find(el=>foe.weak.includes(el)||foe.strongWeak.includes(el)));
  }
  const chosen=attacks.find(x=>x.skill.id===m.job+'_A01')??attacks[0];
  if(chosen && (counter ? m.mp>=setup.snapshot[i].stats.mp*.16||foe.hp<foe.maxHp*.24 : m.mp>=setup.snapshot[i].stats.mp*.26)) {
    const element=counter?chosen.elements.find(el=>foe?.weak.includes(el)||foe?.strongWeak.includes(el)):null;
    return skillAction(chosen.skill.id,enemyTarget,element??chosen.elements[0]);
  }
  return {type:'attack',target:enemyTarget,...(counter&&foe?.weak.includes('pierce')&&m.job==='hunter'?{element:'pierce'}:{})};
}

function fight(data,setup,enemies,seed,accuracy,{probeRounds=Infinity}={}) {
  // Damage, rewards and real quiz action resolution are unchanged. No simulation-only bonuses.
  const g=structuredClone(setup.g);
  const b=createBattle(data,g,{enemies:structuredClone(enemies),seed,firstBattle:true,canFlee:false});
  const answers=rngFor(seed^0x5f3759df);
  let count=0,damage=0,hpDamage=0,healed=0,healOne=0,healAll=0,singleCasts=0,massCasts=0,spent=0,abilityHits=0,enemyActions=0,guards=0,cover=0,weakHits=0;
  const actionDamage=Array(6).fill(0),casts=Array(6).fill(0);
  const enemyBasic = enemies.map(e=>new Set(e.skillProfile?.skills.filter(s=>s.basic).map(s=>s.name)??[]));
  const observe=fn=>{
    let recovered=0;
    for(const h of collectBattleHits(b,fn,{recoveries:true})) {
      if(h.target.side==='enemy') {
        damage+=h.damage??0;
        if(h.source?.side==='ally')actionDamage[h.source.i]+=h.damage??0;
        if((h.damage??0)>0&&['weak','strongWeak'].includes(h.effectiveness))weakHits++;
      }
      else {
        hpDamage+=h.damage??0;
        if(h.resource==='HP'){healed+=h.recovery??0;recovered+=h.recovery??0;}
      }
    }
    return recovered;
  };
  while(!b.result&&count<240&&b.round<=probeRounds) {
    let turn,ready;
    observe(()=>{turn=nextTurn(data,g,b,{onEnemyAction:(j,name)=>{enemyActions++;if(name!=='通常攻撃'&&name!=='待機'&&!enemyBasic[j].has(name))abilityHits++;}})});
    if(!turn||b.round>probeRounds)break;
    observe(()=>{ready=prepareQuizAction(data,g,b)});
    if(!ready)continue;
    const i=b.turn.i,m=g.party[i],options=actionOptions(data,g,b,i);
    const action=select(data,g,b,setup,options);
    const sk=action.skillId&&data.skills.get(action.skillId);
    const mp=m.mp;
    let result;
    setPending(b,action,{wordId:'difficulty-fixture'});
    let recovery;
    try { recovery=observe(()=>{result=resolvePending(data,g,b,answers()<accuracy)}); }
    catch(e) { throw Error(JSON.stringify({round:b.round,action,member:setup.snapshot[i],enemy:b.enemies[action.target]}),{cause:e}); }
    if(result.blocked) throw Error(action.skillId+': '+result.blocked);
    if(sk?.kind==='heal'){healOne+=recovery;singleCasts++;}
    if(sk?.kind==='heal_all'){healAll+=recovery;massCasts++;}
    if(action.type==='redesignGuard')guards++;
    if(sk?.id==='knight_A01')cover++;
    if(sk){spent+=Math.max(0,mp-m.mp);casts[i]++;}
    count++;
  }
  return {win:b.result==='win',timeout:!b.result||b.result==='timeout',round:b.round,count,damage,hpDamage,healed,healOne,healAll,singleCasts,massCasts,spent,abilityHits,enemyActions,guards,cover,weakHits,actionDamage,casts,
    missing:g.party.reduce((n,m,i)=>n+setup.snapshot[i].stats.hp-m.hp,0),
    ko:g.party.filter(m=>m.hp<=0).length, remainingMp:g.party.reduce((n,m)=>n+m.mp,0)};
}

function metrics(samples) {
  const n=samples.length,wins=samples.filter(s=>s.win), p=wins.length/n, half=1.96*Math.sqrt(p*(1-p)/n+1.96**2/(4*n*n));
  const interval=[-1,1].map(sign=>pct(clamp((p+1.96**2/(2*n)+sign*half)/(1+1.96**2/n),0,1),1));
  const q = (xs,q) => xs.length ? xs.toSorted((a,b)=>a-b)[Math.ceil(xs.length*q)-1] : null;
  const fields=['round','count','damage','hpDamage','healed','spent','abilityHits','enemyActions','guards','cover','weakHits','ko','remainingMp'];
  return {n,wins:wins.length,pct:pct(wins.length,n),ci95:interval,timeouts:samples.filter(r=>r.timeout).length,
    ...Object.fromEntries(fields.map(k=>[k,mean(samples.map(f=>f[k]))])),
    winRounds:mean(wins.map(f=>f.round)),winMedianRounds:q(wins.map(f=>f.round),.5),winP90Rounds:q(wins.map(f=>f.round),.9),
    winQuestions:mean(wins.map(f=>f.count)),winP90Questions:q(wins.map(f=>f.count),.9),

    avgOneHeal:mean(samples.filter(f=>f.singleCasts).map(f=>f.healOne/f.singleCasts)),
    avgAllHeal:mean(samples.filter(f=>f.massCasts).map(f=>f.healAll/f.massCasts)),
    damagePerRound:mean(samples.map(f=>f.damage/Math.max(1,f.round))),
    perActorDamagePerRound:Array.from({length:6},(_,i)=>mean(samples.map(f=>f.actionDamage[i]/Math.max(1,f.round)))),
  };
}
function enemyView(e) {
  return { id:e.monsterId,name:e.name,level:e.lv,hp:e.maxHp,mp:e.maxMp,str:e.str,mag:e.mag,def:e.def,res:e.res,spd:e.spd,
    element:e.attackElement,weak:e.weak,strongWeak:e.strongWeak,resist:e.resist,immune:e.immune,evasion:e.evasion,statusAffinity:e.statusAffinity,skills:e.skillProfile?.skills };
}
const seedAt=(i,starting=0x43dd810b)=>(starting+Math.imul(i+1,0x9e3779b9))>>>0;
async function oneStar(star,samples,sensitivity, calibSamples,alternativeSamples) {
  const data=await loadLiveData({legacySkillFixtures:true});
  const [site]=configs[star-1];
  const node=data.worldRoutes.nodes.find(n=>n.id===site);
  const fixed=Object.values(node.fixedBattles).find(f=>f.boss===node.bossId);
  const base=fixed.enemies.map(id=>makeEnemy(data,id,{dungeonId:site,boss:id===node.bossId}));
  const original=base.find(x=>x.monsterId===node.bossId);
  const turns=conditions.map((_,c)=>fixture(data,star,original,c));
  const sample=(turn,enemies,n,accuracy,calib=false,probe)=>Array.from({length:n},(_,i)=>fight(data,turn,enemies,seedAt(i,calib?0x172b4b38:undefined),accuracy,probe?{probeRounds:probe}:{}));
  // Candidate pool uses the existing moves, affinity and targetable formation. Level is separate from authored stats and rewards.
  const recalc=(original, hp, pressure)=>{
    const m=turns[4].snapshot;
    const avgDef=mean(m.map(a=>a.stats.def));
    const avgRes=mean(m.map(a=>a.stats.res));
    const avgSpd=mean(m.map(a=>a.stats.spd));
    return {...original,lv:star*10,hp,maxHp:hp,mp:Math.max(original.mp,10+2*star),maxMp:Math.max(original.mp,10+2*star),
      str:Math.round(original.str*pressure),mag:Math.round(original.mag*pressure),
      def:Math.round(Math.max(original.def,avgDef*.36)),res:Math.round(Math.max(original.res,avgRes*.36)),
      spd:Math.round(avgSpd*.86),calibrationOnly:true};
  };
  if(process.env.FIXED_LOG)console.error('★'+star,'calibration start');
  const m=turns[4].snapshot;
  const avgMaxHp=mean(m.map(a=>a.stats.hp));
  const avgMaxDef=mean(m.map(a=>a.stats.def));
  const avgMaxRes=mean(m.map(a=>a.stats.res));
  const tankFactor=(100+(avgMaxDef+avgMaxRes)/2)/100;
  const avgPressure=(original.str+original.mag)/2;
  const pressureAnchor=clamp(avgMaxHp*tankFactor*.65/avgPressure,.3,6);
  const probe=recalc(original,999999,pressureAnchor*.35);
  const probeDamage=mean(sample(turns[4],[probe],6,.8,true,4).map(x=>x.damage/4));
  const targetHp=Math.round(probeDamage*6.1/10)*10;
  const candidates=[];
  // Coarse calibration separate from published trial seeds. The gradient and duration
  // cannot be guaranteed to align; retain all candidate scores for review.
  for(const hpScale of [.68,.84,1.0]) for(const pressureScale of [.32,.45,.58,.72,.9,1.15]){
    const bx=recalc(original,Math.max(300,Math.round(targetHp*hpScale/10)*10),pressureAnchor*pressureScale);
    const mm=turns.map((t,c)=>metrics(sample(t,[bx],calibSamples,.8,true)));
    const error=mean(mm.map((m,c)=>Math.abs(m.pct/100-target[c])));
    const roundPenalty=mm[4].winRounds==null?2:Math.max(0,5-mm[4].winRounds,mm[4].winRounds-8)*.14;
    candidates.push({hpScale,pressureScale,enemy:enemyView(bx),score:error+roundPenalty,rows:mm.map(x=>[x.wins,x.winRounds]),bx});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const best=candidates[0], candidate=[best.bx];
  if(process.env.FIXED_LOG)console.error('★'+star,'boss calibrated',best.hpScale,best.pressureScale,best.rows);
  if(process.env.FIXED_CHECKPOINT) writeFileSync(process.env.FIXED_CHECKPOINT+star+'.json',JSON.stringify({star,site,original:base.map(enemyView),provisional:enemyView(best.bx),out:[]})+'\n');
  const out=[];
  for(const [name,enemies] of [['current',base],['provisional',candidate]]) for(const accuracy of [.8,.6,1]) {
    const n=accuracy===.8?samples:sensitivity;
    if(!n)continue;
    for(const [c,t] of turns.entries()){
      const q=metrics(sample(t,enemies,n,accuracy));
      out.push({boss:name,accuracy,condition:conditions[c][0],party:'reference',...q});
    }
    if(process.env.FIXED_LOG)console.error('★'+star,name,accuracy,'matrix done');
    if(process.env.FIXED_CHECKPOINT)writeFileSync(process.env.FIXED_CHECKPOINT+star+'.json',JSON.stringify({star,site,original:base.map(enemyView),provisional:enemyView(best.bx),out})+'\n');
  }
  for(const [i,alt] of alternative.entries()) for(const c of [3,4,5]) if(alternativeSamples) {
    const f=fixture(data,star,original,c,alt), q=metrics(sample(f,candidate,alternativeSamples,.8));
    out.push({boss:'provisional',accuracy:.8,condition:conditions[c][0],party:'alt'+(i+1),...q});
  }
  return {star,site,probeDamage,pressureAnchor,targetHp, original:base.map(enemyView),provisional:enemyView(best.bx),
    calibrationTrialsPerCell:calibSamples,calibration:candidates.map(({bx,enemy,...x})=>({...x,hp:enemy.hp,str:enemy.str,mag:enemy.mag})),
    fixture:Object.fromEntries(turns.map((t,i)=>[conditions[i][0],t.snapshot])),out};
}
async function paceStar(star,n) {
  const data=await loadLiveData({legacySkillFixtures:true});
  const nodes=data.worldRoutes.nodes.filter(n=>n.rank===star);
  const all=data.dungeonFloors.filter(f=>nodes.some(n=>n.id===f.dungeonId));
  const ordinary=all.filter(f=>f.worldEncounter?.formation);
  const mids=all.filter(f=>f.worldFixedEncounter?.boss
    &&dropRefreshRole(data,makeEnemy(data,f.worldFixedEncounter.boss,{dungeonId:f.dungeonId,boss:true}))==='midboss');
  const reference=makeEnemy(data,nodes.find(n=>n.id===configs[star-1][0]).bossId);
  const out=[];
  for(const role of ['lowerNormal','appropriateNormal','strong','midboss']){
    if(role==='midboss'&&!mids.length)continue;
    const results=[],sizes=[],enemiesLv=[],loc=new Set();
    const fixtureIndex=role==='lowerNormal'?0:role==='midboss'?3:1;
    const setup=fixture(data,star,reference,fixtureIndex);
    for(const [i,m] of setup.g.party.entries()) {
      m.lv=role==='appropriateNormal'||role==='strong'?star*10-5:star*10;
      m.hp=maxHp(data,m);m.mp=maxMp(data,m);
      setup.snapshot[i].lv=m.lv;setup.snapshot[i].stats=computeStats(data,m);
    }
    for(let i=0;i<n;i++){
      let chosen,foes;
      const rng=rngFor(seedAt(i)^0xf52323);
      const floors=role==='midboss'?mids:ordinary;
      for(let j=0;j<84;j++){
        chosen=floors[Math.floor(rng()*floors.length)];
        if(!chosen)break;
        foes=makeEncounter(data,chosen.dungeonId,chosen.floor,rng,{boss:role==='midboss',season:'spring',elites:role==='strong'});
        if(role!=='strong'||foes.some(e=>['strong','midboss'].includes(dropRefreshRole(data,e))))break;
        foes=null;
      }
      if(!foes)continue;
      loc.add(chosen.dungeonId);sizes.push(foes.length);enemiesLv.push(...foes.map(e=>e.lv));
      results.push(fight(data,setup,foes,seedAt(i),.8));
    }
    if(results.length)out.push({star,site:[...loc].join('/'),boss:role,accuracy:.8,condition:conditions[fixtureIndex][0],party:'reference',
      playerLevel:setup.g.party[0].lv,meanEnemyLv:mean(enemiesLv),meanEnemyCount:mean(sizes),...metrics(results)});
  }
  return {star,out};
}
async function stageProfiles() {
  const data=await loadLiveData({legacySkillFixtures:true});
  return configs.map(([site],i)=>{
    const star=i+1;
    const id=data.worldRoutes.nodes.find(n=>n.id===site).bossId;
    const e=makeEnemy(data,id,{dungeonId:site,boss:true});
    const original=[enemyView(e)], provisional=original[0];
    return {star,site,original,provisional,fixture:{entry:fixture(data,star,e,0,lineup,'entry').snapshot,
      middle:fixture(data,star,e,1,lineup,'middle').snapshot, boss_prepared:fixture(data,star,e,4).snapshot}};
  });
}
function profilesToCsv(path,profiles,includeBosses=true) {
  const csv=(headers,rows)=>headers.join(',')+'\n'+rows.map(row=>row.map(value=>
    value==null?'':typeof value==='string'&&/[,"\n]/.test(value)?'"'+value.replaceAll('"','""')+'"':value
  ).join(',')).join('\n')+'\n';
  const stats=['hp','mp','str','dex','mag','mnd','def','res','spd','luk','attack','offhandAttack','crit','evasion','statusResist'];
  const partyHeader=['star','condition','job','lv','AP_budget','AP_used','workshop_cap',...stats,'spell','weapon','weapon_star','weapon_rarity','weapon_enhance','equipment','skills'];
  const bossHeader=['star','site','rule','role','id','name','level','hp','mp','str','mag','def','res','spd','element','weak','resist',
    'affinity','basic_attack_power','skills'];
  const party=[],boss=[];
  for(const p of profiles){
    for(const [c,rows] of Object.entries(p.fixture))for(const m of rows) {
      const w=m.gear.weapon;
      party.push([p.star,c,m.job,m.lv,m.budget,m.used,m.workshopCap,...stats.map(k=>m.stats[k]),m.spell,w.id,w.star,w.rarity,w.enh,
        Object.entries(m.gear).map(([k,g])=>k+':'+g.id+'/'+g.star+'/'+g.rarity+'+'+g.enh).join('|'),
        Object.entries(m.skillLevels).map(([id,l])=>id+':'+l).join('|')]);
    }
    for(const [name,rows] of [['current',p.original],['provisional',[p.provisional]]])for(const e of rows) {
      boss.push([p.star,p.site,name,e.id===p.provisional.id?'milestone':'escort',e.id,e.name,e.level,e.hp,e.mp,e.str,e.mag,e.def,e.res,e.spd,
        e.element,[...e.weak,...e.strongWeak].join('|'),[...e.resist,...e.immune].join('|'),
        Object.entries(e.statusAffinity??{}).map(([id,value])=>id+':'+value).join('|'),e.skills?.find(s=>s.basic)?.power,
        e.skills?.map(s=>[s.id,s.kind,s.type,s.element,s.targets,s.power,s.weight,s.mp,s.cooldown].map(v=>v??'-').join('/')).join('|')]);
    }
  }
  writeFileSync(path+'-party.csv',csv(partyHeader,party));
  if(includeBosses)writeFileSync(path+'-boss.csv',csv(bossHeader,boss));
}

if(isMainThread && process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2), get=(flag,d)=>args.find(x=>x.startsWith('--'+flag+'='))?.split('=')[1]??d;
  if(get('stages','')) {
    profilesToCsv(get('stages',''),await stageProfiles(),false);
    process.exit(0);
  }
  if(get('flatten','')) {
    const path=get('flatten','');
    const {readFileSync}=await import('node:fs');
    const p=JSON.parse(readFileSync(path+'-profiles.json','utf8'));
    profilesToCsv(path,p.result);
    process.exit(0);
  }
  const stars=String(get('stars','1,2,3,4,5,6,7')).split(',').map(Number);
  const samples=Number(get('n',200)),sensitivity=Number(get('sensitivity',200)),calibration=Number(get('calibration',10)),alt=Number(get('alt',30)),pace=Number(get('pace',0));
  assert(stars.length&&stars.every(x=>Number.isInteger(x)&&x>=1&&x<=7)&&[samples,sensitivity,calibration,alt].every(x=>Number.isInteger(x)&&x>=0)&&samples>0&&calibration>0);
  const run=star=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{star,samples,sensitivity,calibration,alt,pace}});
    worker.on('message',resolve);worker.on('error',reject);
    worker.on('exit',code=>{if(code)reject(Error('worker exit '+code));});
  });
  const result=await Promise.all(stars.map(run));
  const header=['star','site','boss','accuracy','condition','party',...Object.keys(result[0].out[0]).filter(k=>!['star','site','boss','accuracy','condition','party'].includes(k))];
  const rows=result.flatMap(({star,site,out})=>out.map(row=>header.map(key=>key==='star'?(row.star??star):key==='site'?(row.site??site):Array.isArray(row[key])?row[key].join('/'):row[key]).join(',')));
  if(get('out','')){
    const prefix=get('out','');
    writeFileSync(prefix+'-results.csv',header.join(',')+'\n'+rows.join('\n')+'\n');
    if(!pace){
      const profiles=result.map(({out,...rest})=>rest);
      writeFileSync(prefix+'-profiles.json',JSON.stringify({basingMain:'b2377ba',target,conditions,alternative,result:profiles})+'\n');
      profilesToCsv(prefix,profiles);
    }
  } else console.log(header.join(',')+'\n'+rows.join('\n'));
} else if (!isMainThread && workerData?.star) {
  parentPort.postMessage(workerData.pace ? await paceStar(workerData.star,workerData.pace) : await oneStar(workerData.star,workerData.samples,workerData.sensitivity,workerData.calibration,workerData.alt));
}

export { configs, fixture, fight, metrics, seedAt };
