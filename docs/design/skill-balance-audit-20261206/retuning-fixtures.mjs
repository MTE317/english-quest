// Read-only audit: all writes are isolated to this design directory.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {loadData} from '../../../sim/balance.mjs';
import {GAME_FILES} from '../../../game/js/gamedata.js';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {makeGear,maxHp,maxMp} from '../../../game/js/character.js';
import {effectiveSkill,skillMaxLevel,equipBlock,memberMods} from '../../../game/js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending,actionOptions,targetKind,skillMp,battleStats,enemyStatusChance,nextTurn} from '../../../game/js/battle.js';
import {masterBuff,masterCutBonus} from '../../../game/js/job-combat.js';

const here=fileURLToPath(new URL('.',import.meta.url)),root=resolve(here,'../../..'),out=resolve(here,'retuning-results');
mkdirSync(out,{recursive:true});
const data=loadData({worldLayout:'map5'});
const proposal=JSON.parse(readFileSync(resolve(here,'../dex-job-rebalance/proposal.json'),'utf8'));
const csv=(name,rs)=>{assert(rs.length);const keys=Object.keys(rs[0]),cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';writeFileSync(resolve(out,name),[keys,...rs.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(',')).join('\n')+'\n');};
const json=(name,x)=>writeFileSync(resolve(out,name),JSON.stringify(x,null,2)+'\n');
const round=x=>Math.round(x*1e4)/1e4;
function walk(dir){return readdirSync(resolve(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+'/'+e.name):[dir+'/'+e.name]);}
const paths=[...new Set([...Object.values(GAME_FILES).map(f=>'data/'+f),...walk('game/js').filter(f=>f.endsWith('.js')),'sim/balance.mjs','sim/party-fixtures.mjs','sim/build-catalog.json','docs/design/dex-job-rebalance/skill-review.md','docs/design/dex-job-rebalance/proposal.json','docs/design/equipment-balance-20261206/proposal.json'])].sort();
const manifest=Object.fromEntries(paths.map(f=>[f,createHash('sha256').update(readFileSync(resolve(root,f))).digest('hex')]));
const manifestPath=resolve(here,'source-manifest.json');
assert.deepEqual(manifest,JSON.parse(readFileSync(manifestPath,'utf8')),'Reviewed source baseline changed');

function setup({job='sage',lv=50,kind='tome',star=Math.min(10,Math.ceil(lv/10)),count=1,def=100,shield=null,enh=0,rarity='common',seed=11}={}){
 const d=structuredClone(data);d.balance.battle_formulas={...d.balance.battle_formulas,ally_rand:[1,1],enemy_rand:[1,1],crit_cap:0};
 const specs=defaultPartySpecs(d);specs[0].job=job;const game=createNewGame(d,specs);
 for(const m of game.party){m.lv=lv;m.loadout={actions:[],passives:[],ultimate:null};m.learned=[];m.skillLevels={};m.common=[];m.mastery={};m.ultimateGauge=100;
  for(const slot of Object.keys(m.equip))m.equip[slot]=null;
  m.equip.weapon=makeGear(game,kind+'_t'+star,{enh,rarity});
  for(const slot of ['head','body','arm']){const e=[...d.equipment.values()].find(e=>e.slot===slot&&e.star===star&&e.armorWeight===d.jobsById.get(m.job).startArmorWeight&&!e.recipeId&&!e.unique);assert(e);m.equip[slot]=makeGear(game,e.id,{enh,rarity});}
  if(shield)m.equip.offhand=makeGear(game,shield+'_t'+star,{enh,rarity});
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }
 const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(d,'goblin'),{hp:1e8,maxHp:1e8,def,res:def,spd:1,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],skillProfile:null,tactics:null,statusAffinity:{}}));
 const b=createBattle(d,game,{enemies,seed});b.round=1;
 return {data:d,game,b,m:game.party[0]};
}
function teach(c,id,actor=0,level=null){
 const m=c.game.party[actor],s=c.data.skills.get(id);assert(s,id);
 m.learned=[...new Set([...m.learned,id])];m.skillLevels[id]=level??skillMaxLevel(s);
 if(s.isFinal)m.loadout.ultimate=null;
 if(![...m.loadout.actions,...m.loadout.passives].includes(id)){assert.equal(equipBlock(c.data,m,s),'',id+' legal capacity');if(s.isFinal)m.loadout.ultimate=id;else m.loadout[s.kind==='passive'?'passives':'actions'].push(id);}
}
function act(c,id,{actor=0,target=0,correct=true,...extra}={}){
 c.b.turn={side:'ally',i:actor,bleedProcessed:true};c.b.queue=c.game.party.flatMap((m,i)=>i!==actor&&m.hp>0?[{side:'ally',i}]:[]);
 setPending(c.b,id?{type:'skill',skillId:id,target,...extra}:{type:'attack',target},{});
 const before=c.b.enemies.reduce((s,e)=>s+e.hp,0),mp=c.game.party[actor].mp;
 const result=resolvePending(c.data,c.game,c.b,correct);assert(!result.blocked,result.blocked);
 return {damage:before-c.b.enemies.reduce((s,e)=>s+e.hp,0),mp_spent:mp-c.game.party[actor].mp,gauge:c.game.party[actor].ultimateGauge};
}


export {data,setup,teach,act,csv,json,round,here,out,maxHp,maxMp,effectiveSkill,skillMaxLevel,battleStats,memberMods,nextTurn,setPending,resolvePending,actionOptions,masterBuff,masterCutBonus,makeGear};
