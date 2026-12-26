// Real completed campaign save copies; no gear, AP or material injections.
// Purchase, skill upgrade and enhance via real transaction methods. No settlement claimed.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createBattle,makeEnemy} from '../../js/battle.js';
import {CHAMPION_TIERS,championCanChallenge} from '../../js/arena-champions.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {buyItem,itemShopStock} from '../../js/town.js';
import {maxHp,maxMp,equipRecommended} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {enhanceQuote,enhance} from '../../js/workshop.js';
import {availableStones} from '../../js/workshop-materials.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from './replay-candidate.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const data=await loadLiveData(),tier=CHAMPION_TIERS[11];
const seeds=[317,811,1226,2777,9011,18301];
const cases=(process.env.CASES??'1,0.9,0.8,none').split(',');
for(const c of cases){
 const cp=JSON.parse(gunzipSync(await readFile(new URL('../step8-natural/checkpoints/adaptive-'+c+'.json.gz',import.meta.url))));
 const orig=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']).game;
 assert(championCanChallenge(data,orig,tier.id));
 for(const mode of ['natural','supplies','trained']){
  const prepared=structuredClone(orig);let upgrades=0,skills=0,shop=0,trainingGold=0;
  const beforeAP=prepared.party.reduce((n,m)=>n+m.ap,0);
  if(mode==='trained'){
    for(const m of prepared.party){
      for(const s of jobSkills(data,m.job,m))if(!learnBlock(data,m,s)){learnAndEquipSkill(data,m,s.id);skills++;}
      for(const id of [...new Set([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),...(Array.isArray(m.loadout?.ultimate)?m.loadout.ultimate:[m.loadout?.ultimate])].filter(Boolean))]){
        const s=data.skills.get(id);while(!upgradeSkillBlock(data,m,s)){upgradeSkill(data,m,id);skills++;}
      }
      equipRecommended(data,prepared,m);
    }
    const initial=prepared.gold;
    for(let i=0;i<8;i++){
      for(const m of prepared.party)for(const slot of ['weapon','body','head','arm','offhand']){
        const gear=m.equip[slot];if(!gear)continue;
        const def=data.equipment.get(gear.id),target=slot==='weapon'?7:4;
        if(def.star<11||gear.enh>=target)continue;
        const q=enhanceQuote(data,prepared,gear);
        if(!q?.unlocked||q.price>prepared.gold-500000||availableStones(prepared,q.stone)<q.stone.count||q.mana?.missing)continue;
        enhance(data,prepared,gear,rngFor(seedFor('step83-arena',c,gear.uid,i)));upgrades++;
      }
    }
    trainingGold=initial-prepared.gold;
  }
  if(mode!=='natural'){
    const pre=prepared.gold;
    for(const id of ['life_drop','vital_l','mana_l','grand_incense','panacea']){
      const row=itemShopStock(data,prepared).find(x=>x.item.id===id);
      if(row&&prepared.gold>=row.price*8&&((prepared.items[id]??0)<8))buyItem(data,prepared,id,8-(prepared.items[id]??0));
    }
    shop=pre-prepared.gold;
  }
  assertExpeditionWeight(data,prepared);recoverTownParty(data,prepared);
  let wins=0;
  for(const seed of seeds){
    const g=structuredClone(prepared),run={enemyConceptRevision:activeEnemyConceptRevision(data)};
    pinEnemyActionCounts(data,run);
    const foes=[makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:120,boss:true})];applyEnemyConcepts(run,foes);
    const b=createBattle(data,g,{enemies:foes,seed,canFlee:true,onHitStackingGeneration:activeOnHitStacking(data),horizonMpBudget:horizonAllowance(data,g)??null});
    globalThis.__championMemo=true;
    const r=runBattle(data,g,b,seed,1,mode==='natural'?'standard':'expert',{maxQuestions:360,recoveryPolicy:mode!=='natural'});
    globalThis.__championMemo=false;
    wins+=Number(r.outcome==='win');
    console.log(JSON.stringify({case:c,mode,seed,outcome:r.outcome,questions:r.questions,rounds:r.rounds,knockouts:r.knockouts,remainingBossPct:Math.round(100*b.enemies[0].hp/b.enemies[0].maxHp),items:r.itemCounts,shop,trainingGold,upgrades,skills,apSpent:beforeAP-prepared.party.reduce((n,m)=>n+m.ap,0)}));
  }
  console.error(c,mode,wins+'/'+seeds.length,'shop',shop,'training',trainingGold,upgrades,skills);
 }
}
