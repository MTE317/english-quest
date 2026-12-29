// Reproducible isolated mechanic probe (not a natural progression or win-rate trial).
// Every action uses the native fixed-equipment, stone snapshot, battle and skill engine.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,computeStats,canEquip,spellPower,mndHealingBase} from '../../js/character.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,setPending,resolvePending,skillMp} from '../../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar} from '../../js/magic-stone-state.js';
import {magicStoneGuard} from '../../js/magic-stone-skill-guards.js';
import {effectiveSkill,skillMaxLevel} from '../../js/growth.js';
import {masterShieldRoom} from '../../js/job-combat.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const catalog=data.fixedEquipmentCatalog;
const spell='V2-white_mage-A01',healAll='V2-white_mage-A02',ultimate='V2-white_mage-U01';
const healPassives=['01','03','05','06','07','08'].map(n=>'V2-white_mage-P'+n);
const g0=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
const rank=star=>star>=9?'high':star>=5?'mid':'low';
function fixture(star,{skill,job,stones=[],passives=[],lvSkill=1,quality=0,seed=412,actor=3}){
  const game=g0(),member=game.party[actor],target=game.party[0];
  if(star>1){const n=data.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending&&data.worldDiscovery.kindByKey[n.key]==='main');
    game.worldJourney.seen.push(n.key);const stone=data.worldRoutes.stones.find(s=>(s.region??1)===(n.region??1));
    if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);}
  assert.equal(magicStoneProgressStar(data,game),star);
  for(const m of game.party)m.lv=star*10;
  member.job=job;
  if(!member.visitedJobs.includes(job))member.visitedJobs.push(job);
  // Use the same common weapon model and quality throughout; armor is starter
  // equipment, unchanged between paired conditions. Higher quality is a
  // deliberately synthetic endpoint, not a guarantee of natural acquisition.
  const type=job==='white_mage'?'staff':job==='paladin'?'sword':'instrument';
  const weapon=catalog.models.find(m=>m.star===star&&m.category==='weapon'&&m.subtype===type&&m.fixed.hands===1);
  assert.ok(weapon);
  member.equip={};
  const gear=makeFixedEquipmentGear(catalog,game,weapon.id,quality);
  assert.ok(canEquip(data,member,'weapon',gear).ok,weapon.id);
  member.equip.weapon=gear;
  member.learned=[...new Set([skill,...passives])];
  member.skillLevels=Object.fromEntries(member.learned.map(id=>[id,data.skills.get(id).isFinal?1:lvSkill]));
  member.loadout={actions:data.skills.get(skill).isFinal?[]:[skill],passives,ultimate:data.skills.get(skill).isFinal?[skill]:[]};
  assert.ok(passives.reduce((n,id)=>n+data.skills.get(id).cost,0)<=15);
  game.party.forEach(m=>{m.hp=maxHp(data,m);m.mp=maxMp(data,m);});
  member.ultimateGauge=100;
  // Measure heal potency, not overhealing: target begins with a real HP deficit.
  target.hp=1;
  const items=stones.map(([id,r])=>'gem_all_'+id+'_'+r);
  game.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,
    instances:items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:member.id,slotIndex:i}))};
  const enemy=Object.assign(makeEnemy(data,'goblin',{lv:1}),{hp:1e8,maxHp:1e8,def:0,res:0,evasion:0});
  const b=createBattle(data,game,{enemies:[enemy],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
  assert.equal(Boolean(b.magicStoneLoadouts),Boolean(items.length));
  return {game,member,target,b,actor,skill,stoneNames:items,weapon:weapon.id};
}
function act(f,skill,target=0,correct=true) {
  const {game,member,b,actor}=f;
  b.round=1;b.turn={side:'ally',i:actor,bleedProcessed:true};setPending(b,{...(skill?{type:'skill',skillId:skill}:{type:'attack'}),target},{});
  const hp=f.target.hp,mp=member.mp,ex=member.ultimateGauge,quoted=skill?skillMp(data,member,data.skills.get(skill),{battle:b,actor}):0;
  const result=resolvePending(data,game,b,correct);
  assert.equal(result.blocked,undefined,result.blocked);
  return {healed:f.target.hp-hp,spent:mp-member.mp,quoted,exBefore:ex,exAfter:member.ultimateGauge,cm:result.cm};
}
const rows=[];
for(let star=1;star<=12;star++){
  // H + MP combinations always obey actual capacity: high+low <=4; mid+low <=3;
  // two lows <=2. MP-only strongest rank is measured independently below.
  const r=rank(star),definitions=[
    ['baseline',{skill:spell,job:'white_mage'}],
    ['healStone',{skill:spell,job:'white_mage',stones:[['support_heal',r]]}],
    ['mpStone',{skill:spell,job:'white_mage',stones:[['support_mp',r]]}],
    ['healingExtreme',{skill:spell,job:'white_mage',quality:3,lvSkill:5,passives:healPassives,stones:[['support_heal',r],['support_mp','low']]}],
    ['shieldBase',{skill:'V2-paladin-A02',job:'paladin',actor:1}],
    ['shieldStone',{skill:'V2-paladin-A02',job:'paladin',actor:1,stones:[['support_shield',r]]}],
    ['ultimateHeal',{skill:ultimate,job:'white_mage',stones:[['support_heal',r]]}]
  ];
  for(const [label,opts] of definitions){
    for(const correct of [true,false]){
      const f=fixture(star,opts),s=computeStats(data,f.member),sp=spellPower(data,f.member);
      const result=act(f,opts.skill,0,correct);
      const shield=f.b.allies[0].masterEffects.blessing?.shield??0,max=maxHp(data,f.target);
      assert.equal(result.quoted,result.spent,label);
      assert.ok(shield>=0&&shield<=Math.floor(max*.5));
      assert.ok(result.healed>=0&&f.target.hp<=max);
      if(label==='ultimateHeal')assert.equal(result.exAfter,0);
      rows.push({star,lv:f.member.lv,label,correct,weapon:f.weapon,stones:f.stoneNames,quality:opts.quality??0,
        mnd:s.mnd,res:s.res,spell:sp,healBase:mndHealingBase(data,s.mnd,sp),maxTargetHp:max,maxCasterMp:maxMp(data,f.member),
        shield,shieldRoom:masterShieldRoom(data,f.game,f.b,0),...result});
    }
  }
  const f=fixture(star,{skill:spell,job:'white_mage'});f.member.mp=0;f.member.ultimateGauge=90;
  const normal=act(f,null,0,true);
  assert.equal(-normal.spent,Math.ceil(maxMp(data,f.member)*.1));
  assert.equal(normal.exAfter,100);
  f.member.mp=0;f.member.ultimateGauge=90;
  const miss=act(f,null,0,false);assert.equal(miss.spent,0);assert.equal(miss.exAfter,90);
  rows.push({star,label:'normalMPandEX',correct:true,maxCasterMp:maxMp(data,f.member),...normal});
  rows.push({star,label:'normalMPandEX',correct:false,maxCasterMp:maxMp(data,f.member),...miss});
}
// Exhaustive base/max skill-level quote checks, not full skill execution.
// The live skillMp code does not need a battle for unconditional town quotes;
// snapshots below add one legal strongest-rank MP stone at each ★.
const costScan={skills:0,rows:0,reduced:0,eligibleUnchanged:0,ineligibleUnchanged:0,zeroCost:0,issues:[]};
const skillRows=[...data.skills.values()].filter(s=>s.id.startsWith('V2-')&&s.kind!=='passive');
costScan.skills=skillRows.length;
for(let star=1;star<=12;star++){
  const base=fixture(star,{skill:spell,job:'white_mage'});
  const withStone=fixture(star,{skill:spell,job:'white_mage',stones:[['support_mp',rank(star)]]});
  for(const skill of skillRows){
    for(const level of new Set([1,skillMaxLevel(skill)])){
      const amounts=[];
      for(const f of [base,withStone]){
        const {member,b,actor}=f;member.job=skill.job;
        if(!member.visitedJobs.includes(skill.job))member.visitedJobs.push(skill.job);
        member.learned=[skill.id];member.skillLevels={[skill.id]:level};
        member.loadout={actions:skill.isFinal?[]:[skill.id],passives:[],ultimate:skill.isFinal?[skill.id]:[]};
        member.mp=maxMp(data,member);
        amounts.push(skillMp(data,member,skill,{battle:b,actor}));
      }
      const [cost,stone]=amounts;
      const s=effectiveSkill(data,base.member,skill);
      costScan.rows++;
      if(!s.mp)costScan.zeroCost++;
      if(!Number.isSafeInteger(cost)||cost<0||!Number.isSafeInteger(stone)||stone<0||stone>cost||(!s.isFinal&&s.mp>0&&stone<1)||s.isFinal&&(stone||cost))
        costScan.issues.push({star,skill:skill.id,level,cost,stone,rawMp:s.mp,final:s.isFinal});
      if(stone<cost)costScan.reduced++;
      else if(s.mp>0&&!s.isFinal)costScan[magicStoneGuard(skill.id,'support_mp')==='MP'?'eligibleUnchanged':'ineligibleUnchanged']++;
    }
  }
}
console.log(JSON.stringify({schema:'support-matrix-v1',fixture:'native fixed gear, simulated legal stone capacity, maxed skill/passives synthetic isolated',seed:412,repetitionsPerCell:1,costScan,rows},null,2));
