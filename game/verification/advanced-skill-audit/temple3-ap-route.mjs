import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson,MemoryStorage} from '../../tests/helpers.js';
import {GameSession} from '../../js/save.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,returnToTown,travelWorldExit} from '../../js/dungeon.js';
import {nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {buyItem,revive,stayInn,sellGear} from '../../js/town.js';
import {jobChangeFee,changeJob,learnSkill,learnBlock,equipSkill,upgradeSkill,upgradeSkillBlock} from '../../js/growth.js';
import {availableAp} from '../../js/ap.js';
import {canEquip,gearDef,equipFromStorage} from '../../js/character.js';
import {facilityUpgrade} from '../../js/workshop.js';
import {chooseAction,prepareNextBattle,rngFor} from '../../../sim/balance.mjs';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
const d=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
function spendAP(s,starterOnly=false){
  // Role-neutral comparison: invest in a legal early skill and keep its highest
  // affordable level, not in arbitrary amounts subtracted from save AP.
  for(const m of s.game.party){
    const sk=[...d.skills.values()].find(x=>x.job===m.job&&x.kind==='attack'
      &&!x.effect.prerequisites?.length&&x.apToLearn===10);
    if(!sk)continue;
    if(!learnBlock(d,m,sk)){learnSkill(d,m,sk.id);equipSkill(d,m,sk.id);}
    if(starterOnly) continue;
    while(!upgradeSkillBlock(d,m,sk))upgradeSkill(d,m,sk.id);
    const other=[...d.skills.values()].filter(x=>x.job===m.job&&!x.isFinal);
    for(let i=0;i<other.length;i++){
      for(const x of other) if(!learnBlock(d,m,x))learnSkill(d,m,x.id);
      for(const x of other) while(!upgradeSkillBlock(d,m,x))upgradeSkill(d,m,x.id);
    }
  }
}
function battle(s,rng){
  prepareNextBattle(d,s.game);
  startNextBattle(d,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
  const b=s.run.battle;
  let q=0;
  while(nextTurn(d,s.game,b)){
    if(!prepareQuizAction(d,s.game,b))continue;
    let choice=chooseAction(d,s.game,b);
    if(choice.type==='flee')choice={type:'attack',target:b.enemies.findIndex(e=>e.hp>0)};
    setPending(b,choice,{wordId:'audit'});resolvePending(d,s.game,b,rng()<.8);
    if(++q>250)throw Error('too many questions');
  }
  const result=afterBattle(d,s);
  if(s.run)flushPendingLoot(d,s);
  return result.result;
}
for(const spend of [false,true])for(const seed of [2,7,19,47]){
  const s=new GameSession({storage:new MemoryStorage()});
  s.startNew(createNewGame(d,defaultPartySpecs(d)));spendAP(s,true);
  const temple2Fee=Number(d.facilityRanks.find(r=>+r.rank===2).invest_cost);
  const temple3Fee=Number(d.facilityRanks.find(r=>+r.rank===3).invest_cost);
  const jobFee=jobChangeFee(d,s.game.party[0],'dragoon');
  const rand=rngFor(seed^0xaa6655);
  let reached, battles=0,wipes=0;
  for(let attempt=1;attempt<=40;attempt++){
    for(let i=0;i<s.game.party.length;i++)if(s.game.party[i].hp<=0)try{revive(d,s.game,i);}catch{}
    if(s.game.party.filter(m=>m.hp>0).length<3)break;
    if(spend)spendAP(s);
    if (s.game.facilities.temple===1 && s.game.gold>=temple2Fee+800 && s.game.rank!=='E') facilityUpgrade(d,s.game,'temple');
    if(s.game.facilities.temple===2 && s.game.gold>=temple3Fee+jobFee && !['E','E+'].includes(s.game.rank)) {
      facilityUpgrade(d,s.game,'temple');
      changeJob(d,s.game,0,'dragoon');
      reached={seed,spend,completed:attempt-1,battles,wipes,rank:s.game.rank,lv:s.game.party[0].lv,available:availableAp(d,s.game.party[0]),ap:s.game.party[0].ap,gold:s.game.gold,temple2Fee,temple3Fee,jobFee};
      break;
    }
    if(attempt>1)try{stayInn(d,s.game,false);}catch{}
    const have=s.game.items.potion??0;
    if(have<3)try{buyItem(d,s.game,'potion',3-have);}catch{}
    const map2=s.game.worldJourney.stones.includes('map_stone_2') && s.game.party[0].lv>=8 && s.game.party.every(m=>m.hp>0) && attempt%3===1;
    startRun(d,s,{dungeonId:map2?'map2_sluice_ruins':'map1_grassland',
      worldStoneId:map2?'map_stone_2':undefined,stoneId:'00',quizState:{asked:0},seed:seed+attempt*813});
    const options=map2 ? (attempt%3===1?['forward']:[]) : (attempt%3===0?['forward','forward']:['left','right']);
    for(const entrance of ['',...options]){
      if(entrance){
        if(s.run?.state!=='cleared')break;
        travelWorldExit(d,s,entrance,s.run.worldVisit);
      }
      while(s.run?.state==='ready'){battles++;if(battle(s,rand)!=='win'){wipes++;break;}}
    }
    if(s.run?.state==='cleared')returnToTown(d,s);
    for(const m of s.game.party)for(const slot of ['weapon','head','body','arm']){
      const current=gearDef(d,m.equip[slot]);
      const g=s.game.storage.gear.find(g=>{
        const def=gearDef(d,g);
        return def?.slot===slot&&def.star>(current?.star??0)&&
          (slot!=='weapon'||def.kind===current?.kind)&&canEquip(d,m,slot,g).ok;
      });
      if(g)equipFromStorage(d,s.game,m,slot,g.uid);
    }
    for(const g of [...s.game.storage.gear])if(!g.locked)sellGear(d,s.game,g.uid);
  }
  console.log(JSON.stringify(reached??{seed,spend,battles,wipes,state:'limit',gold:s.game.gold}));
}
