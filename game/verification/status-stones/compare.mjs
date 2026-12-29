// Reproducible matched single fights, public fixed equipment data, no player saves.
import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,gearDef,equipRecommended} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {mintFixedEquipmentBatch} from '../../js/fixed-equipment.js';
import {makeEncounter,floorRow} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar} from '../../js/magic-stone-state.js';
import {magicStoneCatalog as catalog} from '../../js/magic-stone-catalog.js';
import {rngFor} from '../../../sim/balance.mjs';

const d=await loadLiveData({fixedEquipmentPublicRelease:true});
const legacy=!!catalog.effect('taunt');
const count=Number(process.env.SEEDS??3);
const extra=process.env.EXTRA==='1';
const stress=process.env.STRESS==='1';
const accuracy=Number(process.env.ACCURACY??1);
const file=process.env.OUT;
const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m){
 const p=pref[m.job]??['attack','heal','passive'];
 const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;}
}

function prepare(star){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  const routes=d.worldRoutes;
  g.worldJourney.stones=routes.stones.filter(s=>s.entries?.every(k=>(routes.nodes.find(n=>n.key===k)?.rank??1)<=star)).map(s=>s.id);
  g.worldJourney.seen=routes.nodes.filter(n=>n.rank<=star&&!n.pending).map(n=>n.key);
  assert.equal(magicStoneProgressStar(d,g),star);
  const models=d.fixedEquipmentCatalog.atStar(star);
  for(const m of g.party){
    m.lv=star*10-(stress?9:5);
    m.ap=star*(stress?40:250);
    train(m);
    g.storage.gear=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,
      models.flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality:stress?0:1}))));
    equipRecommended(d,g,m,{targetStar:star});
    assert(m.equip.weapon);
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  g.storage.gear=[];
  return g;
}

function kit(g,star,mode){
  const rank=star<5?'low':star<9?'mid':'high';
  const stones=emptyMagicStoneState();
  const attack=['atk_weapon_skill','atk_weapon_skill','atk_weapon_skill','atk_magic','atk_magic','atk_magic'];
  const common=['poison','burn','bleed','bind','blind','burn'];
  const status=star<3?common:['poison','burn','bleed','silence','seal','paralysis'];
  const loadouts={
    attack, status,
    extra:['toxic','weaken','sleep','burn','confusion','charm'],
    mixed:[attack[0],legacy?'taunt':'proc_taunt','poison','support_heal','blind',attack[5]],
    special:['poison','proc_taunt','curse','burn','doom','bleed'],
    control:['stun','paralysis','silence','seal','fear','freeze'],
    stun:Array(6).fill('stun')
  };
  g.party.forEach((m,i)=>{
    let effect=loadouts[mode][i];
    if(!catalog.effect(effect))effect='proc_'+effect;
    if(catalog.effect(effect).unlock_star>star)effect='proc_'+common[i];
    const group=catalog.effect(effect).group_specific?catalog.weaponGroup(gearDef(d,m.equip.weapon).kind):'all';
    const itemId=['gem',group,effect,rank].join('_');
    assert(catalog.item(itemId),itemId);
    stones.instances.push({uid:'ms:'+stones.nextUid++,itemId,ownerMemberId:m.id,slotIndex:0});
  });
  g.magicStoneV1=stones;
  return g;
}

for(let star=Number(process.env.FROM??1);star<=Number(process.env.TO??12);star++){
  const base=prepare(star);
  const modes=extra?['extra']:stress?['attack','status','mixed']:legacy?['attack','status','mixed']:['attack','status','mixed','special',...(star>=3?['control','stun']:[])];
  const teams=modes.map(mode=>[mode,kit(structuredClone(base),star,mode)]);
  const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
  const rows=[];
  for(const n of nodes){
    const floors=Array.from({length:n.battles},(_,i)=>floorRow(d,n.id,i+1));
    const field=floors.filter(r=>!r.worldFixedEncounter);
    const bosses=floors.filter(r=>r.worldFixedEncounter?.boss);
    for(let s=0;s<count;s++){
      const trials=[...bosses];
      if(field.length&&!stress)trials.push(field[s%field.length]);
      for(const r of trials){
        const seed=seedFor('status19',n.id,r.floor,s);
        const enemies=makeEncounter(d,n.id,r.floor,rngFor(seed));
        for(const [mode,team] of teams){
          const g=structuredClone(team);
          const b=createBattle(d,g,{enemies:structuredClone(enemies),seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
          assert.equal(b.magicStoneLoadouts?.length,6);
          const effects={};
          const out=runBattle(d,g,b,seed,accuracy,'standard',{onStatusEnter:({side,id})=>{
            if(side==='enemy')effects[id]=(effects[id]??0)+1;
          }});
          const row=[star,r.worldFixedEncounter?'B':'F',mode,n.id,r.floor,seed,out.outcome,out.questions,out.rounds,
            out.hpSpent,out.hpMax,out.mpSpent,out.knockouts,out.enemyActions,effects,out.blocked];
          rows.push(row);
          if(file)appendFileSync(file,JSON.stringify(row)+'\n');
        }
      }
    }
  }
  const result={};
  for(const mode of modes)for(const type of ['F','B']){
    const a=rows.filter(x=>x[1]===type&&x[2]===mode);
    const sum=f=>a.reduce((t,x)=>t+f(x),0);
    result[mode+'_'+type]=[a.length,sum(x=>+(x[6]==='win')),sum(x=>x[7]),sum(x=>x[8]),Math.round(sum(x=>100*x[9]/x[10])),sum(x=>x[11]),sum(x=>x[12]),sum(x=>x[13]),sum(x=>+(x[6]==='timeout')),sum(x=>x[15])];
  }
  const events={};
  for(const r of rows){
    const k=r[2]+'_'+r[1];events[k]??={};
    for(const [id,n] of Object.entries(r[14]))events[k][id]=(events[k][id]??0)+n;
  }
  console.log('EVENTS19 '+JSON.stringify({star,legacy,stress,extra,events}));
  console.log('STONE19 '+JSON.stringify({star,legacy,stress,extra,result}));
}
