import { writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { craft,craftAccess,craftNeeds,enhanceQuote } from '../legacy-adventure-v3/workshop.js?v=regional-craft-quality-1';
import { enchantCost } from '../../js/enchantment-roll.js?v=crafted-redesign-1';
import { sellPrice } from '../../js/town.js?v=return-rank-1';
import { matchesNeed } from '../legacy-town/material-needs.js';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { enchantPowderCost } from '../../js/workshop-materials.js?v=total-test-1';
import { seededRng,readJson } from '../../tests/helpers.js';
import { loadRaw } from './supply.mjs';

const data=buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json')});
const newGame=()=>createNewGame(data,defaultPartySpecs(data));
const def=data.equipment.get('sword_t2');
const recipe=craftAccess(data,def).recipe;
const trials=3000;
const samples=[];
for (const essenceId of ['essence_ice_1','essence_humanoid_demon_1','essence_beast_dragon_1']) {
  for (const basicId of ['slime_mat','nut_squirrel_mat']) {
    const rng=seededRng(915), game=newGame();
    let str=0,dex=0,both=0;
    for (let i=0;i<trials;i++) {
      game.gold=recipe.gold;
      game.storage.materials={[basicId]:1,[essenceId]:1};
      craft(data,game,def,rng,{essenceId});
      const {affixes}=game.storage.gear.pop();
      str+=Number('STR' in affixes); dex+=Number('DEX' in affixes); both+=Number('STR' in affixes&&'DEX' in affixes);
    }
    samples.push({essenceId,basicId,trials,str,dex,both});
  }
}

const economy=[];
for (const id of ['sword_t2','sword_t4','sword_t6','sword_t8','sword_t10']) {
  const def=data.equipment.get(id),game=newGame(), recipe=craftAccess(data,def).recipe;
  for (const need of craftNeeds(data,def,recipe)) {
    const id=need.id??[...data.materials.keys()].find(id=>matchesNeed(data,id,need));
    game.storage.materials[id]=need.count;
  }
  game.gold=recipe.gold;
  craft(data,game,def,seededRng(8));
  const gear=game.storage.gear.at(-1);
  economy.push({id,star:def.star,craftGold:recipe.gold,actualResale:sellPrice(data,gear),
    enhancement:enhanceQuote(data,game,gear),fullReforge:{gold:enchantCost(data,def,'full'),powder:enchantPowderCost(data,'full')},
    valueReroll:{gold:enchantCost(data,def,'value'),powder:enchantPowderCost(data,'value')}});
}
writeFileSync(new URL('affix-economy-results.json',import.meta.url),JSON.stringify({samples,economy},null,2)+'\n');
console.log(samples);
