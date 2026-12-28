// 条件付き収支：草原を3勝して通常帰還した場合のみ。戦闘の勝率は測らない。
import assert from 'node:assert/strict';
import { buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { canCraft } from '../legacy-adventure-v3/workshop.js';
import { startRun,startNextBattle,afterBattle,returnToTown,chooseWorldBounty } from '../../js/dungeon.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { MemoryStorage,readJson } from '../../tests/helpers.js';
const count=Number(process.argv[2]??120);
assert.ok(Number.isSafeInteger(count) && count>0);
const source=readJson('material_craft_recipes_v2.json');
const recipeUnlocks=readJson('legacy/recipe_unlocks.json');
const ids=Object.keys(source.introCrafting.recipes).filter(id=>!['katana_t2','whip_t2'].includes(id));
const commonWeapons=['sword_t2','spear_t2','staff_t2','dagger_t2','bow_t2','tome_t2'];
const results=[];
for(const active of [false,true]) {
  const config={...source};
  if(!active)delete config.introCrafting;
  const data=buildGameData({...loadRaw(),materialCraftRecipes:config,recipeUnlocks});
  const crafted={any:0,mainWeapon:0,defenseOrAccessory:0,choice:0};
  const definitions=ids.map(id=>data.equipment.get(id));
  for(let i=0;i<count;i++){
    const s=new GameSession({storage:new MemoryStorage()});
    s.startNew(createNewGame(data,defaultPartySpecs(data)));
    startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:(Math.imul(i+1,0x45d9f3b)>>>0),quizState:{asked:0}});
    for(let win=0;win<3;win++){
      startNextBattle(data,s);
      if(s.run.state==="bounty_choice") chooseWorldBounty(data,s,"skip",s.run.bountyEncounter.instanceId);
      s.run.battle.enemies.forEach(e=>{e.hp=0;});
      s.run.battle.result='win';
      afterBattle(data,s);
    }
    returnToTown(data,s);
    const can=definitions.filter(def=>canCraft(data,s.game,def));
    const main=can.some(def=>commonWeapons.includes(def.id)),defense=can.some(def=>def.slot!=='weapon');
    crafted.any+=Number(Boolean(can.length));crafted.mainWeapon+=Number(main);
    crafted.defenseOrAccessory+=Number(defense);crafted.choice+=Number(main&&defense);
  }
  results.push({active,count,crafted});
}
console.log(JSON.stringify(results,null,2));
