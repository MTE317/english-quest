import { carryPreparation } from '../ui/item-carry-view.js?v=level-relative-playtest-5-star1-1';
import { initializeItemCarry, validateCarrySelection } from '../item-carry.js?v=item-carry-2';
import { showBlockedSave } from '../ui/save-access.js?v=final-step7-1';
import { materialIcon } from '../ui/item-icons.js?v=unique-crystals-extra-1';
import { safeStorage } from '../storage.js?v=learning-variety-1';
import {activeEnemyConceptRevision} from '../enemy-concepts.js';
import {pinEnemyActionCounts} from '../enemy-action-order.js';
import {pinArenaPlaytestBalance,makeArenaEnemies} from '../arena-playtest-enemies.js?v=level-relative-playtest-5-star1-1';
import {horizonAllowance} from '../horizon-skill-refresh.js?v=collection-xp-d-1';
import {assertExpeditionWeight} from '../equipment-weight.js?v=gear12-1';
import {activeOnHitStacking} from '../on-hit-status.js?v=status-after-mnd-1';
import {recoverTownParty} from '../town-recovery.js?v=collection-xp-d-1';
import {loadGameData} from '../gamedata.js?v=collection-xp-d-1';
import {loadJson} from '../data.js?v=skill-growth-2';
import {loadWordCatalog} from '../learning-catalog.js?v=step7-word-only-1';
import {Scheduler} from '../srs.js?v=learning-variety-1';
import {LearningStore} from '../storage.js?v=learning-variety-1';
import {GameSession} from '../save.js?v=collection-xp-d-1';
import {normalizeSessionGame} from '../game-state.js?v=collection-xp-d-1';
import {createBattle,finishBattle} from '../battle.js?v=collection-xp-d-1';
import {partyCanAct} from '../character.js?v=collection-xp-d-1';
import {arenaReviewWords} from '../study.js?v=retired-runtime-1';
import {createBattleView} from '../ui/battle-view.js?v=level-relative-playtest-5-star1-1';
import {el,render} from '../dom.js?v=step9-debug-cleanup-1';
import {setSceneMusic,finishBattleMusic} from '../battle-music.js?v=final-bgm-1';
import {installGameShell} from '../ui/game-shell.js?v=step9-debug-cleanup-1';
import {recordMonsterDefeats} from '../monster-knowledge.js?v=enemy-redesign-runtime-1';
import {JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,JOB_ARENA_NAME,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,settleJobArenaVictory,newlyAvailableArenaTiers} from '../arena-jobs.js?v=inheritance-gates-2';

import {CHAMPION_ARENA_VERSION,championTier,championCanChallenge,settleChampionVictory,activeArenaTier} from '../arena-champions.js?v=collection-xp-d-1';
import {arenaMenu} from '../ui/arena-menu.js?v=collection-xp-d-1';
import {settleArenaFlee} from '../arena-retreat.js';

const view=document.getElementById('view');
const session=new GameSession({storage:safeStorage()});
installGameShell('challenge',session);
const store=new LearningStore();
let data,lex,scheduler,message,activeTab='jobs';
const button=(label,fn,disabled=false)=>el('button',{disabled,onclick:()=>{
  try{fn();}catch(error){message=error.message;draw();}
}},label);
function shuffle(values){
  const out=[...values];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
function start(tier,carry){
  const champion=Boolean(championTier(tier.id));
  if(champion?!championCanChallenge(data,session.game,tier.id):!inheritanceCanChallenge(session.game,tier.id))throw Error(champion?'該当★の地域ボスを討伐してください。':'対象地点のいずれかの最終ボス討伐'+(tier.rank>1?'と前階級の制覇':'')+'が必要です。');
  if(session.readOnly||session.run)throw Error('町で挑戦してください。');
  const pool=arenaReviewWords(lex,store).map(w=>w.id);
  if(!pool.length)throw Error('教材を学習してから挑戦してください。');
  assertExpeditionWeight(data,session.game,session.run);
  validateCarrySelection(data,session.game.items,carry.selection,'arena');
  recoverTownParty(data,session.game);
  if(!partyCanAct(session.game))throw Error('出発できる仲間がいません。');
  const horizonMpBudget=horizonAllowance(data,session.game);
  session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,...(champion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION}),arenaTier:tier.id,label:champion?tier.name:JOB_ARENA_NAME+' '+tier.name,
    questionPool:shuffle(pool),stoneId:lex.wordsById.get(pool[0]).stoneId,
    onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})}, (run,game)=>{
    if(game.fixedEquipmentSchema)run.fixedEquipmentSchema=game.fixedEquipmentSchema;
    if(game.craftingNoQualityV1===true)run.craftingNoQualityV1=true;
    pinEnemyActionCounts(data,run);
    pinArenaPlaytestBalance(data,run);
    run.enemyConceptRevision=activeEnemyConceptRevision(data);
    initializeItemCarry(data,game,run,carry.selection,'arena');
  });
  carry.remember();
  startBattle();
}
function startBattle(){
  const run=session.run,tier=activeArenaTier(run);
  if(!tier||run.battlesDone!==0||run.battle)throw Error('挑戦データを確認してください。');
  const enemies=makeArenaEnemies(data,run,tier);
  session.setBattle(createBattle(data,session.game,{enemies,canFlee:true,
    healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,
    horizonMpBudget:run.horizonMpBudget??null,expeditionStoneSnapshot:run.expeditionStoneSnapshot??null}));
  draw({freshBattle:true});
}
function completeArena(){
  const run=session.run;
  if(run.jobArenaVersion!==JOB_ARENA_VERSION||run.battlesDone!==1||run.battle)throw Error('勝利記録がありません。');
  const champion=run.championArenaVersion===CHAMPION_ARENA_VERSION;
  if(champion&&!activeArenaTier(run))throw Error('挑戦データを確認してください。');
  let unlocked=[],reward=null,newTiers=[];
  if(champion)reward=settleChampionVictory(data,session);
  else session.leaveDungeon((game,settledRun)=>{
    const before=structuredClone(game);
    unlocked=settleJobArenaVictory(data,game,settledRun);
    newTiers=newlyAvailableArenaTiers(game,before);
    recoverTownParty(data,game);
  });
  activeTab=champion?'champion':'jobs';
  message=champion?(reward?['制覇！ 初回報酬：'+reward.gold.toLocaleString('ja-JP')+' G',...Object.entries(reward.materials).map(([id,n])=>el('span',{},'・',materialIcon(data.materials.get(id),id),data.materials.get(id).name+' ×'+n))]:'勝利！ 初回報酬は獲得済みです。'):unlocked.length?'勝利！ '+unlocked.map(id=>data.jobsById.get(id).name).join('・')+'を解放しました。':'勝利！ この階級のジョブは解放済みです。';
  if(newTiers.length)message+=' '+JOB_ARENA_NAME+' '+newTiers.map(t=>t.name).join('・')+'に挑戦できるようになりました。';
  finishBattleMusic('win',data,run,{finalVictory:true});
  draw({keepBattleMusic:true});
}
function settleDefeat(){
  session.rollbackRun(game=>recoverTownParty(data,game));
  message='敗退。挑戦前の状態に戻りました。';
}
function endBattle(result){
  if(result==='fled'){
    try{
      settleArenaFlee(session,game=>recoverTownParty(data,game));
    }catch(error){
      render(view,el('p',{role:'alert'},error.message),button('帰還を再試行',()=>endBattle('fled')));
      return;
    }
    finishBattleMusic('fled',data);
    message='逃亡しました。挑戦前の状態に戻りました。';
    draw({keepBattleMusic:true});return;
  }
  if(result!=='win'){finishBattleMusic(result,data);draw();return;}
  if(session.run.battle?.result!=='win')throw Error('戦闘はまだ終わっていません。');
  session.endBattle((game,run)=>{
    finishBattle(data,game,run.battle);
    recordMonsterDefeats(game,run.battle.enemies,{won:true});
    // 通常遠征の経験値・AP・ドロップ精算は呼ばない。
  });
  try{completeArena();}catch(error){message=error.message;render(view,el('p',{role:'alert'},message),button('精算を再試行',()=>draw()));}
}
function draw({keepBattleMusic=false,freshBattle=false}={}){
  if(session.game&&!session.readOnly&&!session.inDungeon){normalizeSessionGame(data,session);session.save();}
  const game=session.game,run=session.run;
  if(run?.championArenaVersion===CHAMPION_ARENA_VERSION)activeTab='champion';
  if(!game?.party||(run&&!run.challenge)){
    render(view,el('p',{},game?.party?'町に戻ってから挑戦できます。':'先にパーティーを作ってください。'),
      el('a',{href:game?.party?'dungeon.html':'party.html',class:'btn'},game?.party?'ダンジョンへ':'パーティーを作る'));return;
  }
  if(run?.battle){createBattleView({view,data,lex,store,scheduler,session,freshBattle,onDefeat:settleDefeat,onEnd:endBattle}).start();return;}
  if(!keepBattleMusic&&run?.battlesDone!==1)setSceneMusic(run?'dungeon':'facility');
  const banner=message?el('p',{role:'status'},message):null;
  if(run){
    if(run.battlesDone===1){try{completeArena();}catch(error){render(view,el('p',{role:'alert'},error.message),button('精算を再試行',()=>draw()));}return;}
    render(view,banner,el('h2',{},run.label),button('戦闘開始',startBattle),
      button('挑戦を中止',()=>{session.rollbackRun(game=>recoverTownParty(data,game));message='挑戦を中止しました。';draw();}));return;
  }
  const carry=carryPreparation(data,session,'arena',()=>draw());
  render(view,banner,carry.panel,arenaMenu({data,game,active:activeTab,disabled:session.readOnly||!partyCanAct(game),
    onSelect:tab=>{activeTab=tab;draw();document.getElementById('arena-tab-'+tab)?.focus();},onStart:tier=>{
      try{start(tier,carry);}catch(error){message=error.message;draw();}
    }}));
}
(async()=>{
  if(showBlockedSave(view,session))return;
  if(!session.game&&!session.run){draw();return;}
  const [gd,learning,srs]=await Promise.all([loadGameData({fixedEquipmentPublicRelease:true}),loadWordCatalog(),loadJson('srs.json')]);
  data=gd;lex=learning.lexicon;scheduler=new Scheduler(srs.data);
  if(session.game&&!session.readOnly){
    normalizeSessionGame(data,session);session.save();
  }
  draw();
})().catch(error=>render(view,el('p',{class:'error'},error.message),session.loadStatus==='unsupported'?el('a',{class:'btn',href:'save.html'},'セーブ管理へ'):null));
