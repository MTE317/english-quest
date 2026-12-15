// 闘技場の解放順と精算。敵の詳細は表示用の階級データから分離する。
import { installMonsterSkills } from './monster-skills.js?v=enemy-skills-1';

export const JOB_ARENA_VERSION = 1;
const groups = [
  ['paladin','berserker','samurai','gladiator','warrior_monk','elementalist','shrine_maiden','dancer','apothecary'],
  ['dark_knight','ninja','assassin','dragoon','gunner','spellblade','witch','strategist','cook'],
  ['executioner','bounty_hunter','pirate','ascetic','hexer','onmyoji','summoner','beastmaster','merchant'],
  ['necromancer','druid','astrologer','puppeteer','jester','gambler','alchemist','machinist','archaeologist'],
  ['hero','demon_lord','sword_saint','sage','saint','overlord'],
];
export const JOB_ARENA_TIERS = Object.freeze(groups.map((jobs,i)=>Object.freeze({
  id: 'job_arena_'+(i+1), rank:i+1, name:'★'+(i+1)+'級',
  recommendedLevel:5+10*i, jobs:Object.freeze(jobs), enemyId:'job_trial_'+(i+1),
})));
export function arenaJobsActive(data) { return data.arenaJobProgression === true; }
export function arenaTier(id) { return JOB_ARENA_TIERS.find(t=>t.id===id); }
export function arenaCleared(game,id) { return game.jobArenaClears?.[id]>0; }
export function arenaCanChallenge(game,id) {
  const tier=arenaTier(id);
  return Boolean(tier&&(tier.rank===1||arenaCleared(game,JOB_ARENA_TIERS[tier.rank-2].id)));
}
export function grantArenaJobs(data,game,id) {
  const tier=arenaTier(id);
  if(!arenaJobsActive(data)||!tier||!arenaCanChallenge(game,id))throw Error('この階級には挑戦できません。');
  if(arenaCleared(game,id))return [];
  if(tier.jobs.some(j=>!data.jobsById.has(j)||data.jobsById.get(j).skillsReady===false))throw Error('ジョブ報酬の設定が不正です。');
  const opened=new Set(game.unlockedJobs??[]);
  const newly=tier.jobs.filter(j=>!opened.has(j));
  game.unlockedJobs=[...new Set([...opened,...tier.jobs])];
  (game.jobArenaClears??={})[id]=1;
  return newly;
}
export function migrateArenaJobs(data,game) {
  if(!arenaJobsActive(data))return;
  // 旧版で購入・転職済みの権利は奪わない。旧連戦クリアは新闘技場の討伐とみなさない。
  const opened=new Set(game.unlockedJobs??[]);
  for(const member of game.party??[])for(const id of [member.job,...(member.visitedJobs??[])])
    if(data.jobsById.has(id)&&data.jobsById.get(id).tier!=='base')opened.add(id);
  for(const tier of JOB_ARENA_TIERS)if(arenaCleared(game,tier.id))for(const id of tier.jobs)opened.add(id);
  game.unlockedJobs=[...opened].filter(id=>data.jobsById.has(id));
  game.jobArenaClears??={};
}
export function installArenaJobs(data, config) {
  const ids=JOB_ARENA_TIERS.flatMap(t=>t.jobs);
  const additional=data.jobs.filter(j=>j.tier!=='base'&&j.skillsReady!==false).map(j=>j.id);
  if(ids.length!==42||new Set(ids).size!==42||additional.length!==42||additional.some(id=>!ids.includes(id)))
    throw Error('闘技場ジョブ報酬の登録数が不正です。');
  if(config?.version!==JOB_ARENA_VERSION||config.bosses?.length!==5)throw Error('闘技場の敵設定が不正です。');
  const profiles={};
  for(const tier of JOB_ARENA_TIERS){
    const row=config.bosses.find(x=>x.id===tier.enemyId);
    if(!row||data.monsters.has(row.id)||!row.name||row.stats.level!==tier.recommendedLevel||
      ['hp','mp','str','mag','def','res','spd'].some(k=>!Number.isFinite(row.stats[k])||row.stats[k]<=0))
      throw Error('闘技場のボス設定が不正です。');
    data.monsters.set(row.id,{id:row.id,name:row.name,icon:'⚔',rank:tier.rank,dungeons:[],types:row.types,
      weak:row.weak,resist:row.resist,strongWeak:[],immune:[],statusAffinity:row.statusAffinity,
      tactics:null,hpMul:1,atkMul:1,defMul:1,resMul:1,spdMul:1,magicRate:0,status:null,statusRate:0,
      attackElement:row.attackElement,season:'',replaces:null,isBoss:true,role:'boss',arenaOnly:true,
      fixedStats:{...row.stats},baseExp:0,baseAp:0,eliteEligible:false});
    profiles[row.id]={...row.profile,level:row.stats.level,role:'boss'};
  }
  const original=data.monsterSkills;
  installMonsterSkills(data,{monsters:profiles});
  data.monsterSkills=original;
  data.arenaJobProgression=true;
  return data;
}
