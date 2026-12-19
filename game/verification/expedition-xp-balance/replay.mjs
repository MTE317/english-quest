import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { pinEnemyStatPreview, encounterStatsForRun } from '../../js/encounter-stat-preview.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeEncounter } from '../../js/encounter.js';
import { battleRewards } from '../../js/battle.js';
import { gainXp } from '../../js/character.js';
import { seededRng } from '../../js/dungeon.js';
import { recordExpeditionBossXpWins } from '../../js/expedition-experience.js';

const samples = Number(process.argv[2] ?? 320);
const firstSeed = Number(process.argv[3] ?? 76101);
const mode = process.argv[4] ?? 'tuned';
const stars = process.argv.slice(5).map(Number);
if (!Number.isSafeInteger(samples) || samples <= 0 || !Number.isSafeInteger(firstSeed)
  || !['tuned', 'c'].includes(mode) || stars.some(star => !Number.isInteger(star) || star < 1 || star > 6)) {
  throw Error('Usage: replay.mjs [samples] [first seed] [tuned|c] [stars 1–6]');
}

const live = await loadLiveData();
const pin = {};
pinEnemyStatPreview(live, pin);
const data = encounterStatsForRun(live, pin);
if (mode === 'c') data.balance = {...data.balance, player:{...data.balance.player, xp_to_next_overrides:undefined}};
const base = createNewGame(data, defaultPartySpecs(data));
base.party = [base.party[0]];
Object.assign(base.party[0], {equip:{}, learned:[], loadout:null});
const floors = new Map(data.worldRoutes.nodes.map(node => [node.id, data.dungeonFloors.filter(row => row.dungeonId === node.id)]));
const repeat = items => [...items, ...items, ...items];
const stageOne = ['grassland', 'woods', 'well', 'hill', 'highway', 'field', 'old_road']
  .map(id => data.worldRoutes.nodes.find(node => node.id === 'map1_' + id));

function hash(text, start, multiplier) {
  let n = start;
  for (const char of text) n = (Math.imul(n, multiplier) + char.charCodeAt(0)) >>> 0;
  return n;
}

function scenario(star) {
  if (star === 1) return {
    standard:repeat(stageOne), grouped:stageOne.flatMap(node=>repeat([node])),
    detour:[...repeat(stageOne.slice(0,4)), ...repeat(stageOne.slice(4))],
    bossFirst:repeat([0,2,6,1,3,4,5].map(index=>stageOne[index])),
  };
  const sites = data.worldRoutes.nodes.filter(node=>node.rank===star).sort((a,b)=>a.level-b.level);
  const standard = sites.length <= 8 ? sites : Array.from({length:8},(_,i)=>sites[Math.round(i*(sites.length-1)/7)]);
  const bosses = sites.filter(node=>floors.get(node.id).some(row=>row.lastBattleIsBoss));
  const normals = sites.filter(node=>!bosses.includes(node));
  const a=normals[Math.floor(normals.length*.35)], b=normals[Math.floor(normals.length*.7)];
  const insert = extras => [...standard.slice(0,Math.ceil(standard.length/2)), ...extras, ...standard.slice(Math.ceil(standard.length/2))];
  const optional = sites.filter(node=>!standard.includes(node));
  const proxy = (node, suffix) => ({...node, id:node.id+suffix, templateId:node.id});
  let normalSeen = 0;
  const finalBossSite = bosses.at(-1);
  return {
    standard,
    detour:insert(optional.length?optional:[a,b]),
    bossHeavy:standard.map((node,i)=>i===0||bosses.includes(node)||++normalSeen%2===0 ? node
      : bosses.reduce((prev,boss)=>Math.abs(boss.level-node.level)<Math.abs(prev.level-node.level)?boss:prev)),
    addedNormal:insert([proxy(a,':new-a')]),
    addedTwoNormal:insert([proxy(a,':new-a'),proxy(b,':new-b')]),
    addedMixed:insert([proxy(a,':new-a'),proxy(finalBossSite,':new-boss-a')]),
    addedTwoBosses:insert([proxy(finalBossSite,':new-boss-a'),proxy(finalBossSite,':new-boss-b')]),
  };
}

function encounterSampler(star, node) {
  const templateId = node.templateId ?? node.id;
  const rows = floors.get(templateId);
  const rng = seededRng({rng:Math.imul(hash(node.id,173,31)+star*7919,0x9e3779b1)>>>0});
  const draw = (random, row, boss) => ({enemies:makeEncounter(data,templateId,row.floor,random,{rowOverride:row,boss,elites:false}), allies:[{statuses:{},debuffs:{}}]});
  if(star===1) return random=>rows.map(row=>draw(random,row,row.lastBattleIsBoss));
  const pool = Array.from({length:512},()=>rows.flatMap(row=>Array.from({length:row.battles},(_,i)=>draw(rng,row,row.lastBattleIsBoss&&i===row.battles-1))));
  return random=>pool[Math.floor(random()*pool.length)];
}

function replay(star, path, seed, samplers, working) {
  const game = structuredClone(base);
  const member = game.party[0];
  const target = star*10;
  member.lv = Math.max(1,target-10);
  const random = seededRng({rng:Math.imul(seed,0x9e3779b1)>>>0});
  const generators = new Map(path.map(node=>[node.id,seededRng({rng:Math.imul(seed^hash(node.id,13,37),0x9e3779b1)>>>0})]));
  const openings=star===1?new Map(stageOne.map(node=>[node.id,Array.from({length:3},()=>samplers.get(node.id)(random))])):null;
  const limit = star===1?66:220;
  let win=0, first=0, lv2=0;
  while(win<limit&&!first) for(const node of path) {
    const battles = openings ? openings.get(node.id).shift() : samplers.get(node.id)(generators.get(node.id));
    for(const battle of battles) {
      const xp=battleRewards(working,game,battle,{dungeonId:node.id,campaignXpBalance:mode==='tuned'}).xp[0];
      recordExpeditionBossXpWins(working,game,node.id,battle.enemies);
      if(xp>0)gainXp(working,member,xp);
      win++;
      if(member.lv>=2&&!lv2)lv2=win;
      if(member.lv>=target){first=win;break;}
      if(win>=limit)break;
    }
    if(first||win>=limit)break;
  }
  return {first:first||limit+1,lv2:star===1?lv2:undefined,hit:Boolean(first)};
}

const percentiles = rows => {
  const ordered=rows.slice().sort((a,b)=>a-b);
  return [.1,.5,.9].map(q=>ordered[Math.round(q*(ordered.length-1))]);
};
for(const star of stars.length?stars:[1,2,3,4,5,6]) {
  const routes=scenario(star);
  const unique=new Map(Object.values(routes).flat().map(node=>[node.id,node]));
  const aliases=[...unique.values()].filter(node=>node.templateId);
  const working={...data,dungeons:new Map(data.dungeons),worldRoutes:{...data.worldRoutes,nodes:[...data.worldRoutes.nodes,...aliases]}};
  for(const node of aliases) working.dungeons.set(node.id,{...data.dungeons.get(node.templateId),id:node.id});
  const samplers=new Map([...unique.values()].map(node=>[node.id,encounterSampler(star,node)]));
  const results=Object.fromEntries(Object.entries(routes).map(([name,path])=>{
    const runs=Array.from({length:samples},(_,i)=>replay(star,path,firstSeed+i,samplers,working));
    return [name,{hits:runs.filter(r=>r.hit).length,through130:runs.filter(r=>r.hit&&r.first<=130).length,
      winPercentiles:percentiles(runs.map(r=>r.first)),...(star===1?{lv2:percentiles(runs.map(r=>r.lv2))}:{})}];
  }));
  console.log(JSON.stringify({star,samples,firstSeed,mode,results}));
}
