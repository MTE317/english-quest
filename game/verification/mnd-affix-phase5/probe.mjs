import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { dropRefreshPool, rollOrdinaryBattleGear } from '../../js/drop-refresh.js';
import { affixV2CommonBasis, affixV2Sample, commonAffixV2Preview, AFFIX_V2 } from '../../js/affix-rulebook-v2.js';
import { baseStat, canEquip, computeStats, equipmentAttackPreview, gearDef, makeGear, maxHp } from '../../js/character.js';
import { createBattle, makeEnemy, resolvePending, setPending } from '../../js/battle.js';
import { facilityValueMul } from '../../js/enchantment-roll.js';
import { seededRng } from '../../tests/helpers.js';

const data = await loadLiveData({legacySkillFixtures:true});
data.balance.battle_formulas.ally_rand=[1,1];
const init = () => createNewGame(data,defaultPartySpecs(data));
const stars=[1,3,5,7], jobs=['white_mage','black_mage','warrior'];
const skills='white_mage_A01';
const marker={mndAffixGeneration:1};
const categories = {weapon:'weapon',head:'armor',body:'armor',arm:'armor',cloak:'cloak',accessory1:'accessory',accessory2:'accessory'};
const purity = (def, effect, position, mul, guided) => {
  const row=commonAffixV2Preview(data,{...def,...marker},guided).find(r=>r.id===effect);
  return row && affixV2Sample(affixV2CommonBasis(data,def,row,'common'),()=>position,mul);
};

function heal(star,job,mode) {
  const game=init(), member=game.party[0], target=game.party[1];
  member.job=job;member.lv=star*10;member.mp=999;target.lv=90;target.hp=1;
  member.learned=[skills];member.loadout={actions:[skills],passives:[],ultimate:null};
  // Measure the shop rank / enhancement sensitivity deliberately independent from how many battles are needed.
  game.rank=({1:'E',3:'D+',5:'C+',7:'A'})[star];
  const mul=facilityValueMul(data,game,2);
  member.equip={};
  const fixedStaff=[...data.healingStaffMnd.keys()].find(id=>data.equipment.get(id)?.star===star);
  const defs=dropRefreshPool(data,star).flatMap(row=>row.defs);
  for(const [slot,category] of Object.entries(categories)){
    const weaponType=job==='white_mage'?'staff':job==='black_mage'?'tome':'sword';
    const def = slot==='weapon' && mode==='fixedStaff' ? data.equipment.get(fixedStaff)
      : defs.find(def=>(slot.startsWith('accessory') ? def.slot==='accessory':def.slot===slot)
        && (category!=='weapon'||def.kind===weaponType)
        && (category!=='armor'||def.armorWeight==='light')
        && (category!=='weapon'||!data.healingStaffMnd.has(def.id)));
    assert(def,`${job}/${star}/${slot}`);
    const effect=mode==='midMnd'||mode==='maxMnd'||(mode==='singleMnd'&&slot==='accessory1')?'MND'
      : mode==='healPower'||(mode==='singleHealPower'&&slot==='accessory1')?'HEAL_POWER':null;
    const value=effect && purity(def,effect,/^(mid|single)/.test(mode)?.5:1,mul);
    const affixes = value ? {[effect]:value} : {};
    const gear = {...makeGear(game,def.id,{enh:3,rarity:'rare',affixes,affixOrigins:value?{[effect]:'common'}:{},
      affixContext:marker,affixGeneration:AFFIX_V2,effectSchema:AFFIX_V2,
      armorRulesGeneration:def.armorStatus?1:undefined}),dropRefresh:true,dropRarityGeneration:1};
    assert(canEquip(data,member,slot,gear).ok,`${job}/${star}/${slot}/${gear.id}`);
    member.equip[slot]=gear;
  }
  const battle = createBattle(data,game,{enemies:[makeEnemy(data,'goblin')],seed:521,healingRulesGeneration:1});
  battle.turn={side:'ally',i:0,bleedProcessed:true};battle.round=2;battle.queue=[];
  target.hp=1;assert(maxHp(data,target)>2000);
  setPending(battle,{type:'skill',skillId:skills,target:1},{});
  const outcome=resolvePending(data,game,battle,true);assert.equal(outcome.blocked,undefined);
  const st=computeStats(data,member), expected=Math.round(equipmentAttackPreview(data,member).heal * data.skills.get(skills).effect.m);
  assert.equal(target.hp-1,expected);
  const sum=effect=>Object.values(member.equip).reduce((n,g)=>n+(g.affixes?.[effect]??0),0).toFixed(1);
  return [star,job,mode,member.lv,gearDef(data,member.equip.weapon).id,mul,baseStat(data,member,'mnd'),st.mnd,sum('MND'),sum('HEAL_POWER'),target.hp-1];
}

const mode=process.argv[2];
if(mode==='battle'){
  console.log('star,job,mode,lv,weapon,workshop_multiplier,base_mnd,effective_mnd,raw_mnd,raw_heal_power,hp_recovered');
  for(const star of stars)for(const job of jobs){
    for(const profile of ['baseline','singleMnd','singleHealPower','midMnd','maxMnd','healPower',...(job==='white_mage'?['fixedStaff']:[])])
      console.log(heal(star,job,profile).join(','));
  }
} else if(mode==='supply'){
  console.log('star,battles,items,mnd_items,percentage,battles_with_mnd,mnd_per_battle');
  for(const star of stars){
    const game=init(), rng=seededRng(1200+star), battles=2500;
    let items=0, found=0, foundBattles=0;
    for(let i=0;i<battles;i++){
      const gear=rollOrdinaryBattleGear(data,game,star,rng,undefined,{mndGeneration:1,onHitGeneration:1});
      const qty=gear.filter(g=>Object.hasOwn(g.affixes,'MND')).length;
      items+=gear.length;found+=qty;foundBattles+=Number(qty>0);
    }
    console.log([star,battles,items,found,(found*100/items).toFixed(3),foundBattles,(found/battles).toFixed(4)].join(','));
  }
} else if(mode==='ranges') {
  console.log('star,workshop_rank,workshop_multiplier,raw_min,raw_max,display_min,display_max,staff_none_pct,staff_life_pct,accessory_none_pct,accessory_life_pct');
  for(let star=1;star<=7;star++)for(const rank of ['E','A']){
    const game=init();game.rank=rank;
    const mul=facilityValueMul(data,game,2);
    const staff={id:'probe',slot:'weapon',kind:'staff',star,...marker}, acc={...staff,slot:'accessory',kind:'ring'};
    const life=data.materials.get('essence_life_1');
    const candidate=(def, mat)=>commonAffixV2Preview(data,def,mat).find(r=>r.id==='MND');
    const rawMin=purity(staff,'MND',0,mul), rawMax=purity(staff,'MND',1,mul);
    console.log([star,rank,mul,rawMin,rawMax,Math.ceil(rawMin),Math.ceil(rawMax),candidate(staff).probability*100,
      candidate(staff,life).probability*100,candidate(acc).probability*100,candidate(acc,life).probability*100]
      .map(n=>typeof n==='number'?+n.toFixed(3):n).join(','));
  }
} else throw new Error('Usage: probe.mjs battle|ranges|supply');
