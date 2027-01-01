import { magicStarImprints } from './magic-stone-economy.js?v=magic-stone-economy-2';
import { materialAActive } from './material-economy-a.js?v=magic-stone-economy-2';
import { stoneV3Active, luckStone } from './adventure-stones-v3.js';
import { affixV4Active } from './affix-design-v4.js';
import { starLuckRewardV4 } from './adventure-rewards-v4.js?v=collection-xp-d-1';
import { JOB_ARENA_VERSION, JOB_ARENA_BOSS_VERSION, arenaBossRunAction, arenaTier, validateArenaBoss, registerArenaBoss } from './arena-jobs.js?v=inheritance-gates-2';
import { recoverTownParty } from './town-recovery.js?v=collection-xp-d-1';
import { RARITY_CRYSTAL_IDS } from './rarity-items.js?v=affix-transfer-1';

// 保存・報酬契約とは独立した敵マスター世代。既存戦闘は保存済み行動・能力を維持する。
export const CHAMPION_ARENA_VERSION = 1;
export const CHAMPION_COMBAT_VERSION = 2;
export const CHAMPION_TIERS = Object.freeze(Array.from({length:12},(_,i)=>Object.freeze({
  id:'champion_arena_'+(i+1),rank:i+1,name:'★'+(i+1)+'級',recommendedLevel:10*(i+1),enemyId:'champion_trial_v1_'+(i+1),
})));
export const championTier = id => CHAMPION_TIERS.find(t=>t.id===id);
export const championCleared = (game,id) => game.championArenaClears?.[id]===1;
const championLuckReward = tier => ({[luckStone(tier.rank<=4?0:tier.rank<=9?1:2)]:tier.rank===12?6:3});
const finalBoss = node => Boolean(node.fixedBattles ? node.fixedBattles[node.battles]?.boss : node.bossId);
export function championCanChallenge(data,game,id) {
  const tier=championTier(id);
  return Boolean(data.championArenaVersion===CHAMPION_ARENA_VERSION&&tier&&(
    championCleared(game,id)||data.worldRoutes?.nodes.some(node=>!node.pending&&node.rank===tier.rank&&
      finalBoss(node)&&(game.cleared?.[node.id]??0)>0)));
}

// 表示用データには報酬や敵の詳細を載せない。確定報酬は勝利帰還時にのみ参照。
export function installChampionArena(data,config) {
  if(config?.version!==CHAMPION_COMBAT_VERSION||!Array.isArray(config.bosses)||config.bosses.length!==CHAMPION_TIERS.length||
    new Set(config.bosses.map(b=>b.id)).size!==CHAMPION_TIERS.length)throw Error('覇者への挑戦の設定が不正です。');
  const rows=CHAMPION_TIERS.map(t=>config.bosses.find(b=>b.id===t.enemyId));
  const rewards=new Map();
  for(const [i,row] of rows.entries()){
    const tier=CHAMPION_TIERS[i];
    validateArenaBoss(data,row,tier,{champion:true});
    if(!Number.isInteger(row.actionCount)||row.actionCount<1||row.actionCount>4||
      !Number.isSafeInteger(row.reward?.gold)||row.reward.gold<=0||
      !row.reward.materials||Object.keys(row.reward.materials).length===0||
      Object.entries(row.reward.materials).some(([id,count])=>!RARITY_CRYSTAL_IDS.includes(id)||
        (!affixV4Active(data)&&!data.materials.has(id))||!Number.isSafeInteger(count)||count<=0))throw Error('覇者への挑戦の報酬・行動設定が不正です。');
    const reward=materialAActive(data)?{gold:row.reward.gold,materials:data.magicStoneRecipesV1?Object.fromEntries(magicStarImprints(data,tier.rank).slice(0,tier.rank===12?6:3).map(id=>[id,1])):championLuckReward(tier)}:structuredClone(row.reward);
    if(materialAActive(data)&&Object.keys(reward.materials).some(id=>!data.materials.has(id)))
      throw Error('現行覇者報酬の素材がありません。');
    rewards.set(tier.id,reward);
  }
  // 全階級の検証後にのみマスターを変更する。
  data.balance.enemy_action_counts={...data.balance.enemy_action_counts};
  for(const [i,row] of rows.entries()){
    registerArenaBoss(data,row,CHAMPION_TIERS[i],'champion');
    data.balance.enemy_action_counts[row.id]=row.actionCount;
  }
  data.championArenaVersion=CHAMPION_ARENA_VERSION;
  data.championCombatVersion=CHAMPION_COMBAT_VERSION;
  data.championArenaRewards=rewards;
  return data;
}
export function grantChampionVictory(data,game,id){
  if(!championCanChallenge(data,game,id))throw Error('この階級には挑戦できません。');
  if(championCleared(game,id))return null;
  const original=data.championArenaRewards.get(id);
  if(!original)throw Error('初回報酬の設定が不正です。');
  const tier=championTier(id);
  const reward=!materialAActive(data)&&affixV4Active(data)?{...original,materials:stoneV3Active(data)?championLuckReward(tier):starLuckRewardV4(tier.rank,tier.rank===12?6:3)}:original;
  const stock=game.storage?.materials??{};
  const nextGold=game.gold+reward.gold;
  if(!Number.isSafeInteger(game.gold)||game.gold<0||!Number.isSafeInteger(reward.gold)||reward.gold<=0||!Number.isSafeInteger(nextGold))
    throw Error('覇者報酬の所持金が不正です。');
  const additions=Object.entries(reward.materials).map(([id,count])=>{
    const before=stock[id]??0;
    if(!data.materials.has(id)||!Number.isSafeInteger(count)||count<=0||!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+count))
      throw Error('覇者報酬の素材または所持数が不正です。');
    return [id,before+count];
  });
  // 全報酬の検証後にだけ初回勝利・資産を確定する。
  (game.championArenaClears??={})[id]=1;
  game.gold=nextGold;
  (game.storage??={gear:[],materials:{}}).materials??=stock;
  const discovered=game.discoveredMaterials??={};
  for(const [material,count] of additions){
    stock[material]=count;
    discovered[material]=true;
  }
  return structuredClone(reward);
}

// jobArenaVersion は既存の闘技場のトランザクション契約として共用する。
// 敵マスターの世代と階級IDは種別ごとに独立させる。
export function activeArenaTier(run){
  if(run?.challenge!=='arena'||run.jobArenaVersion!==JOB_ARENA_VERSION)return null;
  if(run.championArenaVersion===CHAMPION_ARENA_VERSION)return championTier(run.arenaTier);
  if(run.championArenaVersion!=null||run.jobArenaBossVersion!==JOB_ARENA_BOSS_VERSION)return null;
  return arenaTier(run.arenaTier);
}
export function arenaRunAction(run){
  if(run?.championArenaVersion!=null)return activeArenaTier(run)?'keep':'rollback';
  return arenaBossRunAction(run);
}

export function settleChampionVictory(data,session){
  const run=session.run;
  if(run?.championArenaVersion!==CHAMPION_ARENA_VERSION||!activeArenaTier(run)||run.battlesDone!==1||run.battle)
    throw Error('勝利記録がありません。');
  let reward=null;
  session.leaveDungeon(game=>{
    reward=grantChampionVictory(data,game,run.arenaTier);
    recoverTownParty(data,game);
  });
  return reward;
}
