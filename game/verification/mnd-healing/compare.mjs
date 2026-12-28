import assert from 'node:assert/strict';
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { readJson } from '../../tests/helpers.js';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxHp, maxMp, spellPower, computeStats, canEquip } from '../../js/character.js';
import { changeJob } from '../../js/growth.js';
import { createBattle, makeEnemy, resolvePending, setPending, skillMp } from '../../js/battle.js';
import { craft } from '../legacy-adventure-v3/workshop.js';

const data=buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
data.balance.battle_formulas.ally_rand=[1,1];
const levels=[1,9,15,22,29,36,43];
const whiteWeapon=['cr1_staff','cr2_staff','w3_staff_heal','craft_staff_s4','w5_staff_heal','mnd_staff_s6','mnd_staff_s7'];
const heal=data.skills.get('white_mage_A01');
function measure(star, level, enh, black, crafted, generation) {
  const specs=defaultPartySpecs(data);specs[0].job='white_mage';
  const game=createNewGame(data,specs), m=game.party[0], target=game.party[1];
  m.learned=[heal.id];m.loadout={actions:[heal.id],passives:[],ultimate:null};
  game.gold=5e5;
  if(black)changeJob(data,game,0,'black_mage');
  m.lv=level;
  const blank=(id)=>makeGear(game,id,{});
  function fromRecipe(slot,id){
    const def=data.equipment.get(id);
    assert(def,id);
    craft(data,game,def,()=>0);
    const gear=game.storage.gear.pop();
    assert.ok(canEquip(data,m,slot,gear).ok,`${m.job} ${id}`);
    m.equip[slot]=gear;
  }
  m.equip.weapon=blank(`${black?'tome':'staff'}_t${star*2}`);
  if(crafted) {
    // Supply checks elsewhere validate availability; intentionally no random rolls or farming simulation.
    game.rank='B';
    game.catalog.recipeProgress={star:7,victories:[...data.recipeUnlocks.sourceMonsters]};
    game.storage.materials=Object.fromEntries([...data.materials.keys(),...data.essenceDefs.keys()].map(id=>[id,100]));
    fromRecipe('weapon',black?`tome_t${star*2}`:whiteWeapon[star-1]);
    fromRecipe('body',star>=5?'affinity_cr_map4_starweave':'affinity_cr1_light_body');
  }
  m.equip.weapon.enh=enh;
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  target.lv=88;target.hp=1;
  const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin')],seed:17,healingRulesGeneration:generation});
  b.round=2;b.turn={side:'ally',i:0,bleedProcessed:true};
  const mp=skillMp(data,m,heal,{battle:b,actor:0});
  const before=target.hp;
  setPending(b,{type:'skill',skillId:heal.id,target:1},{});
  assert.equal(resolvePending(data,game,b,true).blocked,undefined);
  return { hp:target.hp-before, mp, weapon:m.equip.weapon.id, mnd:computeStats(data,m).mnd, spell:spellPower(data,m) };
}

const rows=[];
for (let star=1;star<=7;star++) for(const enh of [0,5,10]) {
  const level=levels[star-1];
  const same={white:measure(star,level,enh,false,false,1),black:measure(star,level,enh,true,false,1)};
  const build={white:measure(star,level,enh,false,true,1),black:measure(star,level,enh,true,true,1)};
  assert.ok(same.white.hp>same.black.hp);
  assert.ok(build.white.hp>build.black.hp);
  rows.push({star,level,enh,same,build,priorWhite:measure(star,level,enh,false,false,0).hp});
}
console.log(JSON.stringify(rows,null,2));
