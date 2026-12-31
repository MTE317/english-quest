// 闘技場の解放順と精算。敵の詳細は表示用の階級データから分離する。
// 保存・報酬のプロトコルとは独立した敵データの改訂番号。
export const JOB_ARENA_VERSION = 1;
export const JOB_ARENA_BOSS_VERSION = 2;
export const JOB_ARENA_NAME = '継承の試練';
export const INHERITANCE_GATE_VERSION = 1;
const gates = [
  [['map1_well','map1_well_keeper'],['map1_old_road','map1_old_road_knight']],
  [['map2_stoneguard_pass','map2_pass_grondel'],['map2_old_catacombs','map2_catacombs_nox']],
  [['map2_forest_king_gate','map2_gate_sylvan'],['map2_windward_trail','map2_trail_valstorm'],['map3_coral_shoals','map3_coral_shelka']],
  [['map3_ocean_palace','map3_palace_neptos'],['map3_drowned_quarter','map3_city_neris'],['map3_moontide_altar','map3_altar_selene'],['map8_salt_crypt','map8_salvan'],['map9_tidal_canal','map9_ecrio']],
  [['map1_castle','map1_castle_lord'],['map4_thundercrest','map4_ridge_zaig'],['map4_starfall_spring','map4_spring_aster'],['map5_abandoned_foundry','map5_foundry_bastion'],['map7_wind_glade','map7_tirne']],
];
const groups = [
  ['paladin','berserker','samurai','gladiator','warrior_monk','elementalist','shrine_maiden','dancer','apothecary'],
  ['dark_knight','ninja','assassin','dragoon','gunner','spellblade','witch','strategist','cook'],
  ['executioner','bounty_hunter','pirate','ascetic','hexer','onmyoji','summoner','beastmaster','merchant'],
  ['necromancer','druid','astrologer','puppeteer','jester','gambler','alchemist','machinist','archaeologist'],
  ['hero','demon_lord','sword_saint','sage','saint','overlord'],
];
export const JOB_ARENA_TIERS = Object.freeze(groups.map((jobs,i)=>Object.freeze({
  id: 'job_arena_'+(i+1), rank:i+1, name:'★'+(i+1)+'級',
  recommendedLevel:5+10*i, jobs:Object.freeze(jobs), enemyId:'job_trial_v2_'+(i+1),
  // 従来の指定地点は比較検証用にも維持し、新規挑戦は全候補のいずれかを使う。
  gateSiteId:gates[i][0][0],gateBossId:gates[i][0][1],
  gateSites:Object.freeze(gates[i].map(([siteId,bossId])=>Object.freeze({siteId,bossId}))),
})));
export function arenaJobsActive(data) { return data.arenaJobProgression === true; }
export function arenaTier(id) { return JOB_ARENA_TIERS.find(t=>t.id===id); }
export function arenaCleared(game,id) { return game.jobArenaClears?.[id]>0; }
export function arenaGateStatus(game,id) {
  const tier=arenaTier(id);
  if(!tier)return null;
  const cleared=arenaCleared(game,id);
  const bossDefeated=tier.gateSites.some(({siteId})=>Number(game.cleared?.[siteId]??0)>0);
  const previousCleared=tier.rank===1||arenaCleared(game,JOB_ARENA_TIERS[tier.rank-2].id);
  return {cleared,bossDefeated,previousCleared,available:cleared||(bossDefeated&&previousCleared)};
}
// Historical controlled comparisons use the original sequence-only predicate.
export function arenaCanChallenge(game,id) {
  const state=arenaGateStatus(game,id);
  return Boolean(state&&(state.cleared||state.previousCleared));
}
// Player-facing admission additionally requires the designated adventure clear.
export function inheritanceCanChallenge(game,id) {
  return arenaGateStatus(game,id)?.available===true;
}
// 同一遠征の確定勝利に限り、条件追加前に開始済みの挑戦もそのまま精算する。
function settledJobArenaRun(run,id) {
  return run?.challenge==='arena'&&run.jobArenaVersion===JOB_ARENA_VERSION&&run.championArenaVersion==null
    &&run.arenaTier===id&&run.battlesDone===1&&!run.battle&&['keep','settle'].includes(arenaBossRunAction(run));
}
// Reward primitive retained for historic controlled fixtures. Live play only
// invokes it through settleJobArenaVictory after validated admission and victory.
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
export function settleJobArenaVictory(data,game,run) {
  const id=run?.arenaTier;
  if(!arenaTier(id)||!settledJobArenaRun(run,id))throw Error('勝利記録がありません。');
  if(run.inheritanceGateVersion!=null&&(run.inheritanceGateVersion!==INHERITANCE_GATE_VERSION||
    !run.snapshot||!inheritanceCanChallenge(run.snapshot,id)))throw Error('この階級には挑戦できません。');
  return grantArenaJobs(data,game,id);
}
// 帰還確定時の差分だけを通知対象とする。既存セーブの読込で通知を大量に出さない。
export function newlyAvailableArenaTiers(game,before) {
  if(!before)return [];
  return JOB_ARENA_TIERS.filter(t=>!arenaCleared(game,t.id)&&inheritanceCanChallenge(game,t.id)&&!inheritanceCanChallenge(before,t.id));
}
export function queueArenaUnlockNotice(data,game,before) {
  if(!arenaJobsActive(data))return;
  const added=newlyAvailableArenaTiers(game,before).map(t=>t.id);
  if(added.length)game.pendingArenaUnlocks=[...new Set([...(Array.isArray(game.pendingArenaUnlocks)?game.pendingArenaUnlocks:[]),...added])];
}
export function pendingArenaUnlockTiers(game) {
  const pending=Array.isArray(game?.pendingArenaUnlocks)?game.pendingArenaUnlocks:[];
  return JOB_ARENA_TIERS.filter(t=>pending.includes(t.id)&&!arenaCleared(game,t.id)&&inheritanceCanChallenge(game,t.id));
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
// 旧ボスの途中戦闘は通常の中止精算へ。すでに確定した勝利・解放権利は維持する。
export function arenaBossRunAction(run) {
  if(!run?.challenge)return 'keep';
  if(run.challenge!=='arena'||run.jobArenaVersion!==JOB_ARENA_VERSION)return 'rollback';
  if(run.jobArenaBossVersion===JOB_ARENA_BOSS_VERSION)return 'keep';
  if(run.jobArenaBossVersion!=null&&run.jobArenaBossVersion!==1)return 'rollback';
  const tier=arenaTier(run.arenaTier);
  if(!tier)return 'rollback';
  if(run.battlesDone===1&&!run.battle)return 'settle';
  if(run.battlesDone===0&&run.battle?.result==='win'&&run.battle.enemies?.length===1
    &&run.battle.enemies[0].monsterId==='job_trial_'+tier.rank&&run.battle.enemies[0].hp<=0)return 'settle-battle';
  return 'rollback';
}

const int=(n,min=0,max=Infinity)=>Number.isInteger(n)&&n>=min&&n<=max;
const num=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const knownList=(values,master)=>Array.isArray(values)&&new Set(values).size===values.length&&values.every(id=>master.has(id));
const statNames=new Set(['str','mag','def','res','spd']);
const conditionKeys=new Set(['fromRound','minPhase','maxPhase','selfHpAtMost','targetHpAtMost','unbuffedStat','targetHasAny','afterPlayerCommandSinceAilment']);
function validateArenaSkill(data,skill,phases,enemyId,champion=false){
  const fail=()=>{throw Error('闘技場のボス行動設定が不正です。');};
  if(!skill||typeof skill.id!=='string'||!skill.id.startsWith(enemyId+'_')||!skill.name||
    !['attack','charge','buff','heal','barrier'].includes(skill.kind)||
    !['physical','magic'].includes(skill.type)||skill.magic!==(skill.type==='magic')||
    !num(skill.weight,0.001,100)||!int(skill.mp)||!int(skill.cooldown)||skill.showTarget!==false||
    (skill.maxUses!=null&&!int(skill.maxUses,1))||(skill.priority!=null&&!int(skill.priority,1)))fail();
  const when=skill.when??{};
  // 覇者だけが既存の選択・条件機能を追加で使用。継承の試練の検証契約は維持する。
  if(champion&&(skill.selector!=null&&(!['attack','charge'].includes(skill.kind)||!['highestAttack','lowestHpRatio','highestHpRatio'].includes(skill.selector))
    ||when.targetLacks!=null&&(!['attack','charge'].includes(skill.kind)||!data.statusEffects.has(when.targetLacks))))fail();
  if(Object.keys(when).some(key=>!conditionKeys.has(key)&&!(champion&&key==='targetLacks'))
    ||(when.fromRound!=null&&!int(when.fromRound,1))
    ||(when.minPhase!=null&&!int(when.minPhase,0,phases))
    ||(when.maxPhase!=null&&!int(when.maxPhase,0,phases))
    ||(when.minPhase??0)>(when.maxPhase??phases)
    ||['selfHpAtMost','targetHpAtMost'].some(key=>when[key]!=null&&!num(when[key],0,100))
    ||(when.unbuffedStat!=null&&!statNames.has(when.unbuffedStat)&&when.unbuffedStat!=='barrier')
    ||(when.targetHasAny!=null&&(!knownList(when.targetHasAny,data.statusEffects)||!when.targetHasAny.length))
    ||(when.afterPlayerCommandSinceAilment!=null&&(when.afterPlayerCommandSinceAilment!==true||!when.targetHasAny?.length)))fail();
  if(['attack','charge'].includes(skill.kind)){
    if(!data.elements.has(skill.element)||!num(skill.power,.01,2)
      ||!(skill.targets==='all'||int(skill.targets,1,6))
      ||(skill.ailments!=null&&(!Array.isArray(skill.ailments)||skill.ailments.length>3
        ||new Set(skill.ailments.map(x=>x.id)).size!==skill.ailments.length
        ||skill.ailments.some(x=>!data.statusEffects.has(x.id)||!num(x.rate,0,1)))))fail();
    if(skill.kind==='charge'&&(skill.release!=='endOfNextRound'||skill.chargeGroup!=='charge'||skill.cooldown<1))fail();
    if(skill.effect!=null){
      const effect=skill.effect.powerIfHitTargetHasAny;
      if(!effect||Object.keys(skill.effect).length!==1||!knownList(effect.ailments,data.statusEffects)||!effect.ailments.length
        ||!num(effect.multiplier,1,2))fail();
    }
  }else{
    if(skill.targets!=='self'||!num(skill.rate,.01,.5))fail();
    if(skill.kind==='buff'&&(!statNames.has(skill.stat)||!int(skill.turns,1,10)
      ||(skill.excludeBuff!=null&&(!statNames.has(skill.excludeBuff)||skill.excludeBuff===skill.stat))))fail();
    if(skill.kind==='barrier'&&!int(skill.turns,1,10))fail();
    if(['heal','barrier'].includes(skill.kind)&&!int(skill.maxUses,1,10))fail();
  }
  if(skill.basic&&(skill.kind!=='attack'||skill.magic||skill.mp!==0||skill.cooldown!==0||skill.targets!==1
      ||skill.maxUses!=null||Object.keys(when).length||skill.priority!=null))fail();
}
export function validateArenaBoss(data,row,tier,{champion=false}={}){
  const fail=()=>{throw Error('闘技場のボス設定が不正です。');};
  if(!row||data.monsters.has(row.id)||!row.name||row.stats?.level!==tier.recommendedLevel
    ||['hp','mp','str','mag','def','res','spd'].some(k=>!int(row.stats[k],1))
    ||!knownList(row.types,data.monsterTypes)||row.types.length!==1||!data.elements.has(row.attackElement))fail();
  const affinities=['weak','resist','strongWeak','immune'];
  if(affinities.some(key=>!knownList(row[key],data.elements))||row.weak.length+row.strongWeak.length<1||row.weak.length+row.strongWeak.length>2
    ||affinities.some(key=>row[key].includes('none'))||row.strongWeak.length>1
    ||new Set(affinities.flatMap(key=>row[key])).size!==affinities.reduce((n,key)=>n+row[key].length,0))fail();
  const statuses=row.statusAffinity;
  if(!statuses||Object.keys(statuses).length!==data.statusEffects.size
    ||[...data.statusEffects.keys()].some(id=>!['〇','◎','★','×'].includes(statuses[id])))fail();
  const usable=Object.values(statuses).filter(x=>x!=='×').length;
  if(usable<3||usable>5||(data.balance.battle_formulas?.boss_status_immune??['petrify','doom']).some(id=>statuses[id]!=='×'))fail();
  const profile=row.profile,thresholds=profile?.redesignPhaseThresholds??[];
  if(profile?.version!==2||profile.level!==row.stats.level||profile.role!=='boss'
    ||!Array.isArray(thresholds)||thresholds.some((n,i)=>!num(n,1,99)||(i>0&&n>=thresholds[i-1]))
    ||!Array.isArray(profile.skills)||profile.skills.length<4||profile.skills.length>6
    ||profile.skills.filter(s=>s.basic===true).length!==1
    ||new Set(profile.skills.map(s=>s.id)).size!==profile.skills.length)fail();
  for(const skill of profile.skills)validateArenaSkill(data,skill,thresholds.length,row.id,champion);
}

export function installArenaJobs(data, config) {
  for(const tier of JOB_ARENA_TIERS){
    if(new Set(tier.gateSites.map(g=>g.siteId)).size!==tier.gateSites.length)
      throw Error('闘技場の指定地点が重複しています：'+tier.id);
    for(const {siteId,bossId} of tier.gateSites){
      const site=data.worldRoutes?.nodes.find(n=>n.id===siteId);
      // 旧比較・試遊用の部分ワールドでは追加対象が未公開の場合がある。
      // 公開版では全17地点を必ず検証し、従来5地点は全プロファイルで必須とする。
      if(!data.currentBattleOnly&&siteId!==tier.gateSiteId&&(!site||site.pending))continue;
      if(!site||site.pending||site.rank!==tier.rank||site.bossId!==bossId||
        site.fixedBattles?.[site.battles]?.boss!==bossId||!data.monsters.has(bossId))
        throw Error('闘技場の指定ボス解放条件が不正です：'+tier.id+' '+siteId);
    }
  }
  const ids=JOB_ARENA_TIERS.flatMap(t=>t.jobs);
  const additional=data.jobs.filter(j=>j.tier!=='base'&&j.skillsReady!==false).map(j=>j.id);
  if(ids.length!==42||new Set(ids).size!==42||additional.length!==42||additional.some(id=>!ids.includes(id)))
    throw Error('闘技場ジョブ報酬の登録数が不正です。');
  if(config?.version!==JOB_ARENA_BOSS_VERSION||!Array.isArray(config.bosses)||config.bosses.length!==5
    ||new Set(config.bosses.map(x=>x.id)).size!==5)throw Error('闘技場の敵設定が不正です。');
  const rows=JOB_ARENA_TIERS.map(tier=>config.bosses.find(x=>x.id===tier.enemyId));
  for(const [i,row] of rows.entries())validateArenaBoss(data,row,JOB_ARENA_TIERS[i]);
  if(new Set(rows.flatMap(row=>row.types)).size!==5)throw Error('闘技場のボス種族が重複しています。');
  for(const [i,row] of rows.entries())registerArenaBoss(data,row,JOB_ARENA_TIERS[i]);
  data.arenaJobProgression=true;
  data.arenaBossVersion=JOB_ARENA_BOSS_VERSION;
  return data;
}

// 共通の戦闘用マスター登録。呼び出し側で全件検証してから登録する。
export function registerArenaBoss(data,row,tier,arenaKind='jobs') {
  data.monsters.set(row.id,{id:row.id,name:row.name,icon:'⚔',rank:tier.rank,dungeons:[],types:[...row.types],
    weak:[...row.weak],resist:[...row.resist],strongWeak:[...row.strongWeak],immune:[...row.immune],statusAffinity:{...row.statusAffinity},
    tactics:null,hpMul:1,atkMul:1,defMul:1,resMul:1,spdMul:1,magicRate:0,status:null,statusRate:0,
    attackElement:row.attackElement,season:'',replaces:null,isBoss:true,role:'boss',arenaOnly:true,arenaKind,
    fixedStats:{...row.stats},skillProfile:structuredClone(row.profile),baseExp:0,baseAp:0});
}
