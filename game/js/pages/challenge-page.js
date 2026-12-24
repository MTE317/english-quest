import {activeEnemyConceptRevision,applyEnemyConcepts} from '../enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../enemy-action-order.js';
import {horizonAllowance} from '../horizon-skill-refresh.js?v=retired-runtime-1';
import {assertExpeditionWeight} from '../equipment-weight.js?v=gear12-1';
import {activeOnHitStacking} from '../on-hit-status.js?v=status-after-mnd-1';
import {recoverTownParty} from '../town-recovery.js?v=retired-runtime-1';
import {loadGameData} from '../gamedata.js?v=retired-runtime-1';
import {loadJson} from '../data.js?v=skill-growth-2';
import {loadLearningCatalog} from '../learning-catalog.js?v=battle-vocabulary-examples-2';
import {Scheduler} from '../srs.js?v=adventure-learning-1';
import {LearningStore} from '../storage.js?v=adventure-learning-1';
import {GameSession} from '../save.js?v=current-cleanup-1';
import {normalizeSessionGame} from '../game-state.js?v=retired-runtime-1';
import {createBattle,makeEnemy,finishBattle} from '../battle.js?v=retired-runtime-1';
import {partyCanAct} from '../character.js?v=retired-runtime-1';
import {arenaReviewWords} from '../study.js?v=retired-runtime-1';
import {createBattleView} from '../ui/battle-view.js?v=retired-runtime-1';
import {el,render} from '../dom.js?v=skill-growth-2';
import {setSceneMusic} from '../battle-music.js?v=total-test-1';
import {installGameShell} from '../ui/game-shell.js?v=study-journal-1';
import {recordMonsterDefeats} from '../monster-knowledge.js?v=battle-affinity-preview-1';
import {JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,JOB_ARENA_TIERS,arenaBossRunAction,arenaCanChallenge,arenaCleared,arenaTier,grantArenaJobs} from '../arena-jobs.js?v=job-arena-2';

import {enableArenaFlee,settleArenaFlee} from '../arena-retreat.js';

const view=document.getElementById('view');
const session=new GameSession();
installGameShell('challenge',session);
const store=new LearningStore();
let data,lex,scheduler,message;
const button=(label,fn,disabled=false)=>el('button',{disabled,onclick:()=>{
  try{fn();}catch(error){message=error.message;draw();}
}},label);
function shuffle(values){
  const out=[...values];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
function start(tier){
  if(!arenaCanChallenge(session.game,tier.id))throw Error('先に前の階級をクリアしてください。');
  const pool=arenaReviewWords(lex,store).map(w=>w.id);
  if(!pool.length)throw Error('教材を学習してから挑戦してください。');
  assertExpeditionWeight(data,session.game,session.run);
  recoverTownParty(data,session.game);
  if(!partyCanAct(session.game))throw Error('出発できる仲間がいません。');
  const horizonMpBudget=horizonAllowance(data,session.game);
  session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:tier.id,label:tier.name,
    questionPool:shuffle(pool),stoneId:lex.wordsById.get(pool[0]).stoneId,
    onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})}, run=>{
    pinEnemyActionCounts(data,run);
    run.enemyConceptRevision=activeEnemyConceptRevision(data);
  });
  startBattle();
}
function startBattle(){
  const run=session.run,tier=arenaTier(run.arenaTier);
  if(!tier||run.jobArenaBossVersion!==JOB_ARENA_BOSS_VERSION||run.battlesDone!==0||run.battle)throw Error('挑戦データを確認してください。');
  const enemies=[makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(run,enemies);
  session.setBattle(createBattle(data,session.game,{enemies,canFlee:true,
    healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,
    horizonMpBudget:run.horizonMpBudget??null}));
  draw();
}
function completeArena(){
  const run=session.run;
  if(run.jobArenaVersion!==JOB_ARENA_VERSION||run.battlesDone!==1||run.battle)throw Error('勝利記録がありません。');
  let unlocked=[];
  session.leaveDungeon(game=>{
    unlocked=grantArenaJobs(data,game,run.arenaTier);
    recoverTownParty(data,game);
  });
  message=unlocked.length?'勝利！ '+unlocked.map(id=>data.jobsById.get(id).name).join('・')+'を解放しました。':'勝利！ この階級のジョブは解放済みです。';
  draw();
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
    message='逃亡しました。挑戦前の状態に戻りました。';
    draw();return;
  }
  if(result!=='win'){draw();return;}
  if(session.run.battle?.result!=='win')throw Error('戦闘はまだ終わっていません。');
  session.endBattle((game,run)=>{
    finishBattle(data,game,run.battle);
    recordMonsterDefeats(game,run.battle.enemies);
    // 通常遠征の経験値・AP・ドロップ精算は呼ばない。
  });
  try{completeArena();}catch(error){message=error.message;render(view,el('p',{role:'alert'},message),button('精算を再試行',draw));}
}
function draw(){
  if(session.game&&!session.readOnly&&!session.inDungeon){normalizeSessionGame(data,session);session.save();}
  const game=session.game,run=session.run;
  if(!game?.party||(run&&!run.challenge)){
    render(view,el('p',{},game?.party?'町に戻ってから挑戦できます。':'先にパーティーを作ってください。'),
      el('a',{href:game?.party?'dungeon.html':'party.html',class:'btn'},game?.party?'ダンジョンへ':'パーティーを作る'));return;
  }
  if(run?.battle){createBattleView({view,data,lex,store,scheduler,session,onDefeat:settleDefeat,onEnd:endBattle}).start();return;}
  setSceneMusic(run?'dungeon':'facility');
  const banner=message?el('p',{role:'status'},message):null;
  if(run){
    if(run.battlesDone===1){try{completeArena();}catch(error){render(view,el('p',{role:'alert'},error.message),button('精算を再試行',draw));}return;}
    render(view,banner,el('h2',{},run.label),button('戦闘開始',startBattle),
      button('挑戦を中止',()=>{session.rollbackRun(game=>recoverTownParty(data,game));message='挑戦を中止しました。';draw();}));return;
  }
  render(view,banner,el('p',{class:'muted small'},'初回勝利で新しいジョブを解放します。敗北・逃亡しても所持品は失いません。'),
    JOB_ARENA_TIERS.map(tier=>{
      const cleared=arenaCleared(game,tier.id),locked=!arenaCanChallenge(game,tier.id);
      return el('section',{class:'panel'},el('h2',{},tier.name),
        el('p',{class:'small muted'},'推奨Lv '+tier.recommendedLevel+'　'+(cleared?'クリア済み':locked?'前階級のクリアが必要':'挑戦可能')),
        el('p',{},cleared?'初回報酬獲得済み':'初回報酬：'+tier.jobs.length+'職の解放'),
        el('details',{},el('summary',{},'解放されるジョブ'),el('p',{},tier.jobs.map(id=>data.jobsById.get(id).name).join('・'))),
        button(cleared?'再挑戦':'挑戦する',()=>start(tier),locked||session.readOnly||!partyCanAct(game)));
    }));
}
(async()=>{
  const [gd,learning,srs]=await Promise.all([loadGameData(),loadLearningCatalog(),loadJson('srs.json')]);
  data=gd;lex=learning.lexicon;scheduler=new Scheduler(srs.data);
  if(session.game&&!session.readOnly){
    const migration=arenaBossRunAction(session.run);
    if(migration==='rollback'){
      session.rollbackRun(game=>recoverTownParty(data,game));message='闘技場のリニューアルに伴い、挑戦前の状態に戻りました。';
    }else if(migration==='settle-battle'){
      // 保存済みの旧ボス勝利は破棄しない。新ボス図鑑とは別の旧IDで記録し、通常どおり解放を精算する。
      session.endBattle((game,run)=>{
        finishBattle(data,game,run.battle);
        recordMonsterDefeats(game,run.battle.enemies);
      });
    }
    enableArenaFlee(session.run);
    normalizeSessionGame(data,session);session.save();
  }
  draw();
})().catch(error=>render(view,el('p',{class:'error'},error.message)));
