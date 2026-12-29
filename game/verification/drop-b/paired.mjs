// Matched smoke test of the release economy. One clear per site, not a campaign:
// Grant the sampled rewards first. Smoke: one field and one fixed encounter per
// star, if available. DROP_B_FULL=1: one field per site and all fixed encounters.
// Both start at full resources. Do not claim campaign win rates from this sample.
import assert from 'node:assert/strict';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,equipRecommended} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {makeEncounter,floorRow} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {expeditionMagicStoneSnapshot} from '../../js/magic-stone-state.js';
import {rngFor} from '../../../sim/balance.mjs';
import {fixedDropSite} from '../../js/fixed-equipment-acquisition.js';
import {dungeonProfileV4} from '../../js/affix-design-v4.js';
import {rollBattleLoot} from '../../js/loot.js';
import {sellPrice} from '../../js/town.js';

export function compareDrops(d,{full=process.env.DROP_B_FULL==='1',onRow=()=>{}}={}) {
  // Match the standard AP priority used by verification/status-stones.
  const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
  function train(m){
   const p=pref[m.job]??['attack','heal','passive'];
   const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
   const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
   for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;}
  }
  const arms=[true,false].map(previous=>{
    const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
    const starters=new Set(g.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(x=>x.uid)));
    return {previous,g,starters};
  });
  const rows=[];
  for(let star=1;star<=12;star++){
    const sites=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
    const fights=[], selected=new Set();
    for(const n of sites){
      let sampled=false;
      for(let i=1;i<=n.battles;i++){
        const fixed=!!floorRow(d,n.id,i).worldFixedEncounter;
        const seed=seedFor('equipment-B',n.id,i);
        const enemies=makeEncounter(d,n.id,i,rngFor(seed));
        const play=full?(fixed||!sampled):!selected.has(fixed);
        selected.add(fixed);
        fights.push({n,i,seed,enemies,play,fixed});
        if(!fixed)sampled=true;
      }
    }
    for(const {previous,g,starters} of arms){
      const result={star,previous,gear:0,gold:0,sale:0,catalysts:0,byGroup:{},weapons:0,field:[0,0],fixed:[0,0]};
      for(const {n,i,seed,enemies} of fights){
        const site=fixedDropSite(star,n.id,dungeonProfileV4(n.id)?.category??null);
        if(previous)delete site.revision;
        const ruleSnapshot={fixedEquipmentSchema:g.fixedEquipmentSchema,worldVersion:2,affixDesignVersion:4,
          dropRarityGeneration:1,adventureStonesV3:true,adventureSiteV4:n.id,fixedEquipmentDropSite:site};
        const loot=rollBattleLoot(d,g,n.id,i,enemies.map(e=>({...e,hp:0})),rngFor(seed+1),{ruleSnapshot,equipmentRng:rngFor(seed+2)});
        g.storage.gear.push(...loot.gear);
        result.gear+=loot.gear.length;
        result.gold+=loot.gold;
        for(const m of loot.materials)if(m.id.startsWith('ms_catalyst_')){
          const group=m.id.slice('ms_catalyst_'.length);
          result.byGroup[group]=(result.byGroup[group]??0)+m.count;
          result.catalysts+=m.count;
        }
      }
      for(const m of g.party){
        m.lv=star*10-5;
        m.ap=250;
        train(m);
        equipRecommended(d,g,m,{targetStar:star});
        assert.ok(m.equip.weapon);
        result.weapons+=Number(d.fixedEquipmentCatalog.get(m.equip.weapon.id).star===star);
        m.hp=maxHp(d,m);m.mp=maxMp(d,m);
      }
      // Keep next-tier pieces; value only unused, sellable equipment.
      g.storage.gear=g.storage.gear.filter(x=>{
        const model=d.fixedEquipmentCatalog.get(x.id);
        if(model.star>star||x.locked)return true;
        if(!starters.has(x.uid)&&(!previous||model.category!=='weapon'))result.sale+=sellPrice(d,x);
        return false;
      });
      for(const {play,seed,enemies,fixed} of fights){
        if(!play)continue;
        const copy=structuredClone(g);
        const b=createBattle(d,copy,{enemies:structuredClone(enemies),seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(copy)});
        const out=runBattle(d,copy,b,seed,1,'standard');
        const record=fixed?result.fixed:result.field;
        record[0]+=Number(out.outcome==='win');record[1]++;
      }
      rows.push(result);
      onRow(result);
    }
  }
  return rows;
}
