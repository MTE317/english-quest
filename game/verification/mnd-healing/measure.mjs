// Repro: node game/verification/mnd-healing/measure.mjs 24 game/verification/mnd-healing/boss-results.json
// Fixed encounters and real battle actions, seeded paired answers. Stock, recipe
// unlocks and skill levels are fixtures, not expedition or acquisition modelling.
import { writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { readJson, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, gearDef, aptitudeMul, maxHp, maxMp } from '../../js/character.js';
import { craft } from '../legacy-adventure-v3/workshop.js';
import { actionOptions, collectBattleHits, createBattle, makeEnemy, nextTurn, prepareQuizAction, resolvePending, setPending, skillMp } from '../../js/battle.js';

const data = buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
const cases = [
  { site:'map1_well', level:4, rank:'E', star:1, enh:2, low:'staff_t1', high:'cr1_staff', armor:['affinity_cr1_light_body'] },
  { site:'map3_ocean_palace', level:20, rank:'D+', star:4, enh:5, low:'staff_t8', high:'craft_staff_s4', armor:[] },
  { site:'map5_sector_zero', level:48, rank:'C+', star:7, enh:5, low:'staff_2h_s7', high:'mnd_staff_s7', armor:['affinity_cr_map4_starweave'] },
];
const jobs=['warrior','knight','monk','hunter','black_mage','white_mage'];
const starter=['sword','spear','fist','bow','tome','staff'];
const H='white_mage_';
const heals=[H+'A01',H+'A02',H+'A05'];
const ready=(options,id)=>options.skills.find(row=>row.skill.id===id&&!row.reason);
const equipCraft=(g, id, enh, slot, actor=5)=>{
  craft(data,g,data.equipment.get(id),()=>0);
  const gear=g.storage.gear.pop();
  if(Object.keys(gear.affixes).length) throw Error('expected zero random effects');
  gear.enh=enh;
  g.party[actor].equip[slot]=gear;
};

function makeParty(scenario,build) {
  const g=createNewGame(data,defaultPartySpecs(data).map((s,i)=>({...s,job:jobs[i]})));
  g.rank=scenario.rank;g.gold=1000000;
  g.storage.materials=Object.fromEntries([...data.materials.keys(),...data.essenceDefs.keys()].map(id=>[id,100]));
  g.catalog.recipeProgress={star:scenario.star,victories:[...data.recipeUnlocks.sourceMonsters]};
  for(const [i,m] of g.party.entries()){
    m.lv=scenario.level;
    m.learned=i===5?[...heals]:[jobs[i]+'_A01'];
    m.skillLevels=Object.fromEntries(m.learned.map(id=>[id,scenario.level<=4?1:scenario.level<=20?2:3]));
    m.loadout={actions:[...m.learned],passives:[],ultimate:null};
    m.equip.weapon=makeGear(g,i===5?scenario.low:starter[i]+'_t'+(2*scenario.star-(scenario.star===1?1:0)),{enh:scenario.enh});
    if (g.party[i].equip.offhand && i===5) m.equip.offhand=null;
    if(scenario.star>1){
      const weights=['heavy','heavy','medium','medium','light','light'];
      for(const slot of ['head','body','arm']) equipCraft(g,weights[i]+'_'+slot+'_t'+scenario.star*2,scenario.enh,slot,i);
      equipCraft(g,'cloak_t'+scenario.star*2,0,'cloak',i);
    }
  }
  if(build==='crafted'){
    equipCraft(g,scenario.high,scenario.enh,'weapon');
    for(const id of scenario.armor) equipCraft(g,id,scenario.enh,data.equipment.get(id).slot);
  }
  for(const m of g.party){for(const gear of Object.values(m.equip)) if(gear&&aptitudeMul(data,m.job,gearDef(data,gear))===null) throw Error(m.job+': incompatible '+gear.id);m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  return g;
}
function choose(g,b,opts){
  const i=b.turn.i,m=g.party[i];
  const enemy=b.enemies.map((e,n)=>({e,n})).filter(x=>x.e.hp>0&&!x.e.statuses.petrify).sort((a,z)=>a.e.hp-z.e.hp)[0];
  if(i===5){
    const hurt=g.party.map((m,j)=>({m,j,ratio:m.hp/maxHp(data,m)})).filter(x=>x.m.hp>0&&!b.allies[x.j].statuses.curse&&!b.allies[x.j].statuses.petrify).sort((a,z)=>a.ratio-z.ratio);
    const need=gr=>hurt.filter(x=>x.ratio<gr).length;
    if(need(.78)>=2&&ready(opts,heals[1]))return {type:'skill',skillId:heals[1],target:hurt[0].j};
    if(need(.59)&&ready(opts,heals[0]))return {type:'skill',skillId:heals[0],target:hurt[0].j};
    const sustained=hurt.find(x=>x.ratio<.89&&!b.allies[x.j].masterEffects?.[heals[2]]);
    if(sustained&&ready(opts,heals[2]))return {type:'skill',skillId:heals[2],target:sustained.j};
  } else if(enemy.e.hp>80) {
    const row=ready(opts,m.job+'_A01');
    if(row){
      const element=row.elements.find(e=>enemy.e.weak?.includes(e))??row.elements.find(e=>!enemy.e.resist?.includes(e)&&!enemy.e.immune?.includes(e))??row.elements[0];
      return {type:'skill',skillId:row.skill.id,target:enemy.n,element};
    }
  }
  return {type:'attack',target:enemy?.n??0};
}
function run(s,rule,build,accuracy,seed){
  const g=makeParty(s,build);
  const node=data.worldRoutes.nodes.find(n=>n.id===s.site);
  const fight=Object.values(node.fixedBattles??{}).find(x=>x.boss===node.bossId);
  const enemies=(fight?.enemies??[node.bossId]).map(id=>makeEnemy(data,id));
  const b=createBattle(data,g,{enemies,seed,canFlee:false,healingRulesGeneration:rule});
  const answer=seededRng(seed^0x72a53b6d);
  let questions=0,blocked=0,healed=0,mpSpent=0;
  const casts=[0,0,0];
  const track=advance=>{for(const hit of collectBattleHits(b,advance,{recoveries:true}))
    if(hit.target.side==='ally'&&hit.resource==='HP') healed+=hit.recovery??0;};
  while(!b.result&&questions<480){
    let turn;track(()=>{turn=nextTurn(data,g,b)});if(!turn)break;
    let playable;track(()=>{playable=prepareQuizAction(data,g,b)});if(!playable)continue;
    const i=b.turn.i,opts=actionOptions(data,g,b,i),act=choose(g,b,opts),correct=answer()<accuracy;
    const cost=i===5&&act.type==='skill'?skillMp(data,g.party[i],data.skills.get(act.skillId),{battle:b,actor:i}):0;
    let resolved;questions++;
    setPending(b,act,{wordId:'audit'});
    track(()=>{resolved=resolvePending(data,g,b,correct)});
    if(resolved.blocked){blocked++; throw Error(`${s.site} ${act.skillId}: ${resolved.blocked}`);}
    if (i===5&&act.type==='skill'){casts[heals.indexOf(act.skillId)]++;mpSpent+=cost;}
  }
  return {result:b.result??'timeout',questions,rounds:b.round,casts,mpSpent,healed,healerMp:g.party[5].mp,alive:g.party.filter(m=>m.hp>0).length,blocked};
}
const n=Number(process.argv[2]??24);
if(!Number.isSafeInteger(n)||n<1)throw Error('sample count must be a positive integer');
const output=[];
for(const s of cases)for(const accuracy of [.8,.95])for(const [rule,build] of [[0,'generic'],[1,'generic'],[1,'crafted']]){
  const trials=Array.from({length:n},(_,i)=>run(s,rule,build,accuracy,917+104729*i));
  const avg=key=>Number((trials.reduce((sum,x)=>sum+x[key],0)/n).toFixed(1));
  output.push({scenario:s,rule,build,accuracy,trials:n,wins:trials.filter(x=>x.result==='win').length,
    wipes:trials.filter(x=>x.result==='lose').length,timeouts:trials.filter(x=>x.result==='timeout').length,
    questions:avg('questions'),rounds:avg('rounds'),mpSpent:avg('mpSpent'),healed:avg('healed'),
    healerMp:avg('healerMp'),alive:avg('alive'),
    casts:heals.map((_,i)=>Number((trials.reduce((sum,x)=>sum+x.casts[i],0)/n).toFixed(1)))});
}
console.log(output.map(r=>[r.scenario.site,r.accuracy,r.rule,r.build,r.wins,r.rounds,r.casts.join('/'),r.mpSpent,r.healed,r.alive].join('\t')).join('\n'));
if(process.argv[3]) writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');
