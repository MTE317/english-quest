import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {settleEnemySpecials,specialOnHpLoss,specialRoundStart,classifyEnemyDamage} from '../js/enemy-redesign-special.js';
import {passiveTrackHit,passiveEndAction} from '../js/enemy-redesign-passives.js';
import {bossReleaseReady,bossChoicePolicy,bossRecordDirectPlayerHit,recordBossEnemyStatus,reconcileBossStatusEnds} from '../js/enemy-redesign-bosses.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';

const data=await loadPublicGameData();
function start(id,{old=false,unreleased=false}={}){
  const p=bossPlacements[id],storage=new MemoryStorage(),session=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  session.startNew(game);startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  assert.equal(session.run.enemyBossRevision,1);
  session.updateRun(run=>{
    if(old)delete run.enemyBossRevision;
    if(unreleased)run.enemyBossReleaseIds=run.enemyBossReleaseIds.filter(x=>x!==id);
    const node=data.worldRoutes.nodes.find(n=>n.id===p.site);
    const floor=p.floors[0];
    Object.assign(run,{dungeonId:p.site,route:structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
    delete run.bounty;delete run.bountyEncounter;delete run.battle;
    if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
  });
  const b=startNextBattle(data,session);
  if(p.bounty){
    assert.equal(b,null);
    assert.equal(session.run.state,'bounty_choice');
    chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
  }
  return {storage,session};
}

test('公開候補の全配置が通常の出発/固定戦/賞金首導線から開始でき、初R実行と再開を保持',()=>{
  for(const id of bossReleaseReady){
    const {storage,session}=start(id),p=bossPlacements[id],battle=session.run.battle;
    for(const monsterId of p.actors)assert.ok(battle.enemies.some(e=>e.monsterId===monsterId&&e.redesignBossPlacement===id),id);
    session.updateRun((run,g)=>{
      const b=run.battle,e=b.enemies.find(e=>e.redesignBossPlacement===id),i=b.enemies.indexOf(e);
      // Reduce attack only in a test battle so every normal opportunity is
      // observable without the high-star encounter wiping an initial party.
      e.str=e.mag=1;b.round=1;b.turn=null;
      b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
      const observed=[];
      nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
      assert.ok(observed.length>0,id);
      assert.ok(observed.length<=e.actionCount,id);
      if(['E001','E003'].includes(id))assert.deepEqual(observed,['角で突く','身構え','鋭角突き'],id);
      assert.ok(e.redesignBossState?.records,id);
    });
    const resumed=new GameSession({storage}),e=resumed.run.battle.enemies.find(e=>e.redesignBossPlacement===id);
    assert.ok(e?.redesignBossState?.records,id);
  }
});

test('未公開配置や出発済み旧版は新AIを適用せず、賞金首スナップショットも同じ版を維持',()=>{
  for(const id of ['E001','E003']){
    const {session}=start(id,{old:true});
    assert.ok(session.run.battle.enemies.every(e=>!e.redesignBossPlacement),id);
  }
  // Simulate an actual departure from the earlier partial release, even after
  // the last placement is published. No change to its pinned membership.
  const remaining=Object.keys(bossPlacements).find(id=>!bossReleaseReady.has(id))??'E139';
  const {session}=start(remaining,{unreleased:true});
  assert.ok(session.run.battle.enemies.every(e=>!e.redesignBossPlacement),remaining);
});

test('E109実行経路: 双刃の対象記録と翌R予告を保存できる',()=>{
  const {storage,session}=start('E109');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E109'),e=b.enemies[i];
    e.str=e.mag=1;b.round=1;b.turn=null;
    b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignBossState.orvasMark?.phase,'marked');
    const target=e.redesignBossState.orvasMark.target;
    b.round=2;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignBossState.orvasMark?.phase,'charging');
    assert.equal(e.redesignBossState.orvasMark.announcedTargets[0],target);
  });
  const resumed=new GameSession({storage}),e=resumed.run.battle.enemies.find(e=>e.redesignBossPlacement==='E109');
  assert.equal(e.redesignBossState.orvasMark.phase,'charging');
});

test('特殊機構12配置の実戦版: 既存枠で後段技能を選択、旧技を使わない',()=>{
  const cases={
    E086:['鏡膜打ち'],E072:['双槍','皇槍'],E067:['氷冠の急襲','氷冠鳥の嘴撃'],
    E112:['天光の咆哮','光竜の息吹'],E103:['竜巻の牙','風の息吹'],
    E120:['灼熱の羽音','炉殻突進'],E130:['凍土の爪','霜王の牙'],
    E132:['創生の根','根の鞭'],E137:['終焉の刻','虚無の剣'],
    E145:['無涯の星蝕','白竜の息'],E087:[],E073:[],
    E045:['天蓋の星嵐・決戦','光弾'],E047:['原鱗の牙'],E048:['打撃の重撃','炉喰いの頭突き'],
    E050:['炉心暴走・決戦','炉心の臂鎚'],E061:['魔弾'],E084:['深潮の奔流','水竜の息'],
    E096:['開花の奔流','培養液'],E097:['融合の業火','火炎の腕'],E121:['紅蓮の咆哮','炎竜の息吹'],
  };
  for(const [id,expected] of Object.entries(cases)){
    const {session}=start(id);
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
      assert.ok(e.redesignSpecial,id);
      e.str=e.mag=1;b.round=2;b.turn=null;b.queue=[];
      if(e.redesignSpecial.kind==='gauge'){
        e.hp=0;assert.equal(specialOnHpLoss(b,i,{actionId:100}).transition,true,id);
      }else{
        e.hp=Math.floor(e.maxHp*.35);passiveTrackHit(b,e,{actor:0,dealt:100,elements:['fire']});passiveEndAction(b,g);settleEnemySpecials(b);
      }
      b.round=3;
      if(!expected.length){
        const children=b.enemies.flatMap((u,i)=>u.redesignDerived==='split'?[i]:[]);
        assert.equal(children.length,2,id);
        b.queue=[...children.map(i=>({side:'enemy',i})),{side:'ally',i:0}];
        const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
        assert.equal(observed.length,2,id);
      }else{
        assert.equal(e.redesignSpecial.phase,2,id);
        b.queue=[...Array.from({length:id==='E097'?e.actionCount:1},()=>({side:'enemy',i})),{side:'ally',i:0}];
        const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
        if(e.redesignCharge?.skill?.name)observed.splice(0,1,e.redesignCharge.skill.name);
        assert.ok(observed.some(n=>expected.some(x=>n.includes(x))),id+':'+observed.join(','));
        assert.ok(observed.every(n=>expected.some(x=>n.includes(x))),id+':'+observed.join(','));
      }
    });
  }
});

test('召喚9配置の実戦新版: 閾値後の既存行動を召喚に使い、次Rの支援と再開を保持',()=>{
  const cases={E059:'rod',E070:'sleep',E075:'shield',E090:'bless',E114:'cover',E119:'battery',E131:'root',E133:'soldier',E144:'ring'};
  for(const [id,kind] of Object.entries(cases)){
    const {storage,session}=start(id);
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
      assert.ok(e?.redesignSpecial,id);e.str=e.mag=1;e.hp=Math.floor(e.maxHp*.55);
      b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
      const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
      if(id==='E133'&&b.enemySpecialState.initialCount!==1){assert.equal(e.redesignSpecial.summonCount??0,0,id);return;}
      assert.equal(e.redesignSpecial.summonCount,1,id+':'+observed.join(','));
      assert.ok(b.enemies.some(u=>u.redesignSummonEffect===kind&&u.redesignSummoner===i),id);
      const child=b.enemies.find(u=>u.redesignSummonEffect===kind&&u.redesignSummoner===i);
      assert.equal(child.redesignSpecialBornRound,2,id);
      e.redesignBossState.records??={};
      // One-use support is resolved in its own next-round slot, not by the summoner.
      if(['sleep','bless','shield'].includes(kind)){
        b.round=3;b.turn=null;b.queue=[{side:'enemy',i},{side:'enemy',i:b.enemies.indexOf(child)},{side:'ally',i:0}];
        const acted=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>acted.push(name)});
        assert.ok(child.redesignRetired,id+':'+acted.join(','));
        if(id==='E070')assert.equal(acted[0],'風の扇',id);
        if(id==='E090')assert.equal(acted[0],'王の光',id);
        if(id==='E075')assert.ok(!['猛毒の王冠','樹海の鳴動'].includes(acted[0]),id);
      }
    });
    const resumed=new GameSession({storage});assert.ok(resumed.run.battle.enemies.some(e=>e.redesignBossPlacement===id),id);
  }
});

test('捕食2配置の通常導線: 対象固定の予告、次R消費、それ以降の単体優先',()=>{
  for(const [id,names] of [['E095',['蜜の水弾','捕食の牙']],['E142',['異星の牙']]]){
    const {storage,session}=start(id);
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
      e.str=e.mag=1;
      function act(r){b.round=r;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});return obs;}
      if(b.enemySpecialState.initialCount===1)act(1);
      act(2);const target=e.redesignSpecialPending?.target;
      assert.ok(target>=0,id);
      const prey=b.enemies[target];act(3);
      assert.equal(prey.redesignRetirementReason,'predation',id);
      assert.equal(e.redesignSpecial.finished,true,id);
      assert.ok(act(3).some(n=>names.includes(n)),id);
    });
    const resumed=new GameSession({storage});
    assert.ok(resumed.run.battle.enemies.find(e=>e.redesignBossPlacement===id).redesignSpecial.finished,id);
  }
});

test('合体配置の通常導線: 2体の予約と解決で旧2体から3行動の新1体へ',()=>{
  const {storage,session}=start('E106');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignSpecial?.kind==='fusion'),e=b.enemies[i];
    assert.equal(b.enemies.filter(u=>u.redesignBossPlacement==='E106').length,2);
    e.str=e.mag=1;
    function act(r){b.round=r;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];nextTurn(worldDataForRun(data,run),g,b);}
    act(2);const j=e.redesignSpecialPending.target,p=b.enemies[j];
    const hp=e.hp+p.hp,mp=e.mp+p.mp;act(3);
    const child=b.enemies.find(u=>u.redesignDerived==='fusion');
    assert.ok(child);assert.equal(child.actionCount,3);assert.equal(child.hp,hp);assert.equal(child.mp,mp);
    assert.equal(e.redesignRetired,true);assert.equal(p.redesignRetired,true);
  });
  assert.ok(new GameSession({storage}).run.battle.enemies.find(u=>u.redesignDerived==='fusion'));
});

test('E123 次Rの初枠でのみ崩山を実行、準備中に障壁が割れれば中断',()=>{
  for(const broken of [false,true]){
    const {session,storage}=start('E123');
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E123'),e=b.enemies[i];
      e.str=e.mag=1;
      const act=(r,n)=>{b.round=r;b.turn=null;b.queue=[...Array.from({length:n},()=>({side:'enemy',i})),{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});return obs};
      assert.deepEqual(act(1,3).slice(0,2),['地殻打ち','地殻の障壁']);
      assert.ok(e.buffs.barrier?.[0]>0);
      act(2,1);
      assert.equal(e.redesignCharge?.skill?.name,'崩山の重圧',JSON.stringify(e.skillProfile.skills));
      if(broken)delete e.buffs.barrier;
      const next=act(3,2);
      assert.equal(e.redesignCharge,undefined);
      assert.equal(e.redesignBossState.lastResolvedRound,3);
      assert.equal(next.includes('崩山の重圧'),!broken,JSON.stringify(next));
      assert.ok(next.includes('衛兵の盾撃'),JSON.stringify(next));
    });
    const resumed=new GameSession({storage});assert.equal(resumed.run.battle.enemies.find(e=>e.redesignBossPlacement==='E123').redesignCharge,undefined);
  }
});

test('E124 装甲崩壊後の単体・2人技、解決Rに石段崩しを重ねない',()=>{
  const {session}=start('E124');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E124'),e=b.enemies[i];
    e.str=e.mag=1;
    const act=(r,n)=>{b.round=r;b.turn=null;b.queue=[...Array.from({length:n},()=>({side:'enemy',i})),{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});return obs};
    assert.deepEqual(act(1,3).slice(0,2),['巨鎚打ち','落鎚の衝撃']);
    e.hp=Math.floor(e.maxHp*.55);passiveTrackHit(b,e,{actor:0,dealt:100,elements:['ice']});passiveEndAction(b,g);
    assert.ok(e.redesignPassiveState.effects.D04);
    act(2,1);assert.equal(e.redesignCharge?.skill.name,'天墜の一撃');
    assert.equal(e.redesignCharge.skill.targets,2);
    b.queue=[];b.turn=null;b.round=3;nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignBossState.lastResolvedRound,3);
    const after=act(4,2);
    assert.ok(after.length>=1);
    assert.notEqual(e.redesignBossState.records['石段崩し']?.round,3);
  });
});

test('反射構え2配置の通常導線: R2・R4の開始枠と反射区分、翌R解除',()=>{
  for(const id of ['E088','E127']){
    const {session}=start(id);
    session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];e.str=e.mag=1;
      function act(r){b.round=r;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});return obs;}
      const first=act(1);
      if(id==='E127')assert.equal(first[0],'開門');
      const second=act(2);
      assert.equal(second[0],'反射の構え',id);
      assert.ok(second.slice(1).every(n=>n===(id==='E088'?'闇の火':'裏界の拳')),id+':'+second.join(','));
      const raw=[{element:'dark',magic:false,damage:10},{element:'fire',magic:true,damage:20}];
      assert.equal(classifyEnemyDamage(e,raw).reflected,10,id);
      b.round=3;specialRoundStart(b);assert.equal(e.redesignReflect,undefined,id);
      if(id==='E127'){
        const fourth=act(4);assert.equal(fourth[0],'反射の構え');
        assert.equal(classifyEnemyDamage(e,raw).reflected,20);
        b.round=5;specialRoundStart(b);assert.equal(e.redesignReflect,undefined);
      }
    });
  }
});

test('E092通常導線: 予告中だけ斬撃成分を無効にする',()=>{
  const {session}=start('E092');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E092'),e=b.enemies[i];e.str=e.mag=1;
    const raw=[{element:'slash',magic:false,damage:10},{element:'ice',magic:true,damage:20}];
    assert.equal(classifyEnemyDamage(e,raw).nullified,0);
    b.round=2;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    nextTurn(worldDataForRun(data,run),g,b);
    assert.equal(e.redesignCharge?.skill?.name,'天地裂鏡斬');
    const result=classifyEnemyDamage(e,raw);assert.equal(result.nullified,10);assert.equal(result.damage,20);assert.equal(result.reflected,0);
  });
});

test('E136通常導線: 準備後の単体強化、葬列に不適用、光直撃で消える',()=>{
  const {session}=start('E136');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E136'),e=b.enemies[i];e.str=e.mag=1;
    b.round=1;b.turn=null;b.queue=[{side:'enemy',i},{side:'enemy',i},{side:'ally',i:0},{side:'enemy',i}];
    const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
    assert.ok(observed.includes('消えゆく光'),observed.join(','));
    assert.equal(e.redesignBossState.fadingLight,true);
    b.round=3;
    const options=e.skillProfile.skills.filter(s=>s.kind==='attack'&&s.targets===1).map(skill=>({skill,targets:[0]}));
    const enhanced=bossChoicePolicy(b,i,options);
    const basic=enhanced.find(x=>x.skill.basic);
    if(basic)assert.equal(basic.skill.power,options.find(x=>x.skill.basic).skill.power*1.25);
    assert.ok(enhanced.filter(x=>x.skill.name==='灯火の葬列').every(x=>!x.skill.redesignFadingLight));
    bossRecordDirectPlayerHit(b,i,{elements:['light'],damage:1,magic:false});
    assert.equal(e.redesignBossState.fadingLight,undefined);
  });
});

test('E126通常導線: 闇2行動の角破壊と当R単体限定',()=>{
  const {session}=start('E126');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E126'),e=b.enemies[i];e.str=e.mag=1;
    b.round=3;b.turn=null;const incoming=[{element:'thunder',magic:false,damage:10}];
    assert.equal(classifyEnemyDamage(e,incoming).reflected,10);
    for(const actionId of [11,11])specialOnHpLoss(b,i,{elements:['dark'],actionId});
    settleEnemySpecials(b,{actionId:11});assert.equal(classifyEnemyDamage(e,incoming).reflected,10);
    specialOnHpLoss(b,i,{elements:['dark'],actionId:12});settleEnemySpecials(b,{actionId:12});
    assert.equal(classifyEnemyDamage(e,incoming).reflected,0);
    assert.equal(e.redesignSpecial.reflectionBrokenRound,3);
    b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
    assert.equal(observed.length,e.actionCount);assert.ok(observed.every(n=>n==='雷角撃'));
  });
});

test('E138通常導線: 一度だけ復活し、復活Rの残枠を失い翌Rの初手を固定',()=>{
  const {storage,session}=start('E138');
  session.updateRun((run,g)=>{
    const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E138'),e=b.enemies[i];e.str=e.mag=1;
    b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'enemy',i},{side:'ally',i:0}];
    e.hp=0;assert.equal(specialOnHpLoss(b,i,{actionId:92}).revived,true);
    assert.equal(e.redesignSpecial.revivedRound,2);
    assert.equal(e.hp,Math.floor(e.maxHp*.2));
    assert.ok(!b.queue.some(u=>u.side==='enemy'&&u.i===i));
    b.round=3;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
    const observed=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>observed.push(name)});
    assert.equal(observed[0],'不滅の刃');assert.ok(!observed.includes('陣崩し'));
  });
  const resumed=new GameSession({storage});assert.equal(resumed.run.battle.enemies.find(e=>e.redesignBossPlacement==='E138').redesignSpecial.revived,true);
});

test('連続技4配置の通常導線: 開幕→直後/次Rの設計技優先',()=>{
 const cases={
   E099:{first:['風牙','峡風の跳躍'],second:['風牙','渦巻く咆哮']},
   E100:{first:['稲妻','雷雲'],second:['天雷の裁き']},
   E101:{first:['雷爪','疾風の急降下','雷爪']},
   E116:{first:['皇角の一刺し','灼熱の大突進']},
 };
 for(const [id,c] of Object.entries(cases)){
   const {session}=start(id);
   session.updateRun((run,g)=>{
      const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];e.str=e.mag=1;
      function act(r){b.round=r;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});if(e.redesignCharge?.skill?.name){const j=obs.findIndex(n=>/ため|集め/.test(n));if(j>=0)obs[j]=e.redesignCharge.skill.name;}return obs;}
      const one=act(1);assert.deepEqual(one.slice(0,c.first.length),c.first,id+':'+one.join(','));
      if(c.second){const two=act(2);assert.deepEqual(two.slice(0,c.second.length),c.second,id+':'+two.join(','));}
   });
 }
});

test('E089通常導線: 護衛中の予約延期、孤立時の優先技',()=>{
 const {session}=start('E089');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E089'&&e.redesignBossActor===0),e=b.enemies[i],j=b.enemies.findIndex(e=>e.redesignBossPlacement==='E089'&&e.redesignBossActor===1);
   e.str=e.mag=1;b.round=1;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
   nextTurn(worldDataForRun(data,run),g,b);assert.ok(e.redesignCover);assert.equal(e.redesignCover.target,j);
   b.round=2;const options=e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));assert.ok(!bossChoicePolicy(b,i,options).some(o=>o.skill.name==='日輪の審判'));
   b.enemies[j].hp=0;delete e.redesignCover;b.round=5;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];const obs=[];nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});
   assert.equal(obs[0],'白日の光');
 });
});

test('E111通常導線: 障壁破壊直後は矢だけ、次Rに光の輪を解禁',()=>{
 const {session}=start('E111');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E111'),e=b.enemies[i];e.str=e.mag=1;
   b.round=1;b.turn=null;b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
   nextTurn(worldDataForRun(data,run),g,b);assert.ok(e.buffs.barrier);
   delete e.buffs.barrier;bossRecordDirectPlayerHit(b,i,{magic:false,damage:1,elements:['blunt']});
   const options=e.skillProfile.skills.filter(s=>s.kind==='attack').map(skill=>({skill,targets:[0,1]}));
   assert.deepEqual(bossChoicePolicy(b,i,options).map(o=>o.skill.name),['結界の矢']);
   b.round=2;assert.ok(bossChoicePolicy(b,i,options).some(o=>o.skill.name==='光の輪'));
 });
});

test('E107通常導線: 秒針の直後の予告、解決後に秒針を挟む',()=>{
 const {session}=start('E107');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E107'),e=b.enemies[i];e.str=e.mag=1;
   b.round=1;b.turn=null;b.queue=[{side:'enemy',i},{side:'enemy',i},{side:'ally',i:0},{side:'enemy',i}];
   nextTurn(worldDataForRun(data,run),g,b);assert.equal(e.redesignBossState.last,'氷の秒針');
   b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];nextTurn(worldDataForRun(data,run),g,b);assert.equal(e.redesignCharge?.skill?.name,'白銀の断時');
   b.round=3;b.turn=null;b.queue=[];nextTurn(worldDataForRun(data,run),g,b);
   assert.ok(e.redesignBossState.records['白銀の断時'].resolved);
 });
});

test('E117通常導線: 専用の槍だけを溜め中に選択可能、その他は通常技',()=>{
 const {session}=start('E117');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E117'),e=b.enemies[i];e.str=e.mag=1;
   const spear=e.skillProfile.skills.find(s=>s.name==='岩盤の槍');assert.ok(spear);spear.priority=1;
   const obs=[];
   function act(r){b.round=r;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];obs.length=0;nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,name)=>obs.push(name)});return obs[0];}
   assert.equal(act(2),'岩盤の槍');spear.priority=0;
   act(4);assert.equal(e.redesignCharge?.skill?.name,'大地の圧壊');
   assert.equal(act(5),'岩盤の槍');
   assert.equal(act(5),'炉土の弾');
 });
});

test('E118通常導線: 火傷付与元の実記録、同R1回の火種＋20%',()=>{
 const {session}=start('E118');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E118'),e=b.enemies[i];e.str=e.mag=1;e.sureHit=true;
   const sign=e.skillProfile.skills.find(s=>s.name==='灼印');assert.ok(sign);
   sign.ailments=[{id:'burn',rate:1}];
   b.round=1;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0},{side:'enemy',i},{side:'enemy',i}];nextTurn(worldDataForRun(data,run),g,b);
   const t=b.allies.findIndex(a=>a.statuses.burn&&a.redesignBossStatusOrigin?.burn===i);
   assert.ok(t>=0,'actual status source recorded');
   b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
   const raw=e.skillProfile.skills.find(s=>s.name==='焦蝕の火種');
   let opt=bossChoicePolicy(b,i,[{skill:raw,targets:[t]}]);assert.equal(opt[0].skill.power,raw.power*1.2);
   nextTurn(worldDataForRun(data,run),g,b);assert.equal(e.redesignBossState.burnBonusRound,2);
   opt=bossChoicePolicy(b,i,[{skill:raw,targets:[t]}]);assert.equal(opt[0].skill.power,raw.power);
 });
});

test('E064通常導線: 氷縛の実付与、解除対象だけ翌R末まで再凍結禁止',()=>{
 const {session}=start('E064');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E064'),e=b.enemies[i];e.str=e.mag=1;e.sureHit=true;
   const bind=e.skillProfile.skills.find(s=>s.name==='竜息の氷縛');assert.ok(bind);
   bind.ailments=[{id:'freeze',rate:1}];
   b.round=1;b.turn=null;b.queue=[{side:'enemy',i},{side:'enemy',i},...b.allies.map((_,i)=>({side:'ally',i})),{side:'enemy',i}];
   nextTurn(worldDataForRun(data,run),g,b);
   let t=b.allies.findIndex(a=>a.redesignBossStatusOrigin?.freeze===i);
   assert.ok(t>=0,'actual freeze recorded '+JSON.stringify([e.redesignBossState.records,b.allies.map(a=>a.statuses)]));
   delete b.allies[t].statuses.freeze;reconcileBossStatusEnds(b);assert.equal(e.redesignBossState.freezeTruceUntil[t],2);
   const options=[{skill:bind,targets:[t,(t+1)%b.allies.length]}];
   b.round=2;assert.ok(!bossChoicePolicy(b,i,options).some(x=>x.targets.includes(t)));
   b.round=3;assert.ok(bossChoicePolicy(b,i,options).some(x=>x.targets.includes(t)));
 });
});

test('E108通常導線: 実命中後に別人1人へ連鎖、同じ枠のMPのみ消費',()=>{
 const {session}=start('E108');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E108'),e=b.enemies[i];
   e.str=e.mag=1;e.sureHit=true;
   const howl=e.skillProfile.skills.find(s=>s.name==='雷竜の咆哮');assert.equal(howl.power,1.15);
   howl.priority=1;
   b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
   const hp=g.party.map(p=>p.hp),mp=e.mp,obs=[];
   nextTurn(worldDataForRun(data,run),g,b,{onEnemyAction:(_,n)=>obs.push(n)});
   assert.deepEqual(obs,['雷竜の咆哮']);assert.equal(e.mp,mp-howl.mp);
   const damaged=g.party.flatMap((p,t)=>p.hp<hp[t]?[t]:[]);
   assert.equal(damaged.length,2,'distinct actual two target damage');
   assert.equal(e.redesignBossState.records['雷竜の咆哮'].count,1);
   assert.ok(!bossChoicePolicy(b,i,e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}))).some(o=>o.skill.name==='連鎖雷'));
 });
});

test('E113通常導線: 3体の順序、氷章の護衛先と雷章の解決R休止',()=>{
 const {session}=start('E113');
 session.updateRun((run,g)=>{
   const b=run.battle,actors=b.enemies.map((e,i)=>({e,i})).filter(({e})=>e.redesignBossPlacement==='E113').sort((a,c)=>a.e.redesignBossActor-c.e.redesignBossActor);
   assert.equal(actors.length,3);
   for(const {e} of actors)e.str=e.mag=1;
   const [fire,ice,thunder]=actors;
   function act(actor,r){b.round=r;b.turn=null;b.queue=[...Array.from({length:actor.e.actionCount},()=>({side:'enemy',i:actor.i})),{side:'ally',i:0}];nextTurn(worldDataForRun(data,run),g,b);}
   act(ice,1);assert.equal(ice.e.redesignCover?.target,fire.i);
   act(fire,2);assert.equal(fire.e.redesignCharge?.skill?.name,'焔天の大書');
   b.round=3;
   const opts=thunder.e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));assert.ok(!bossChoicePolicy(b,thunder.i,opts).some(o=>o.skill.name==='雷章の狙撃'));
   // Resolve using the same normal engine, then verify second actor is allowed.
   b.turn=null;b.queue=[];nextTurn(worldDataForRun(data,run),g,b);
   act(ice,5);assert.equal(ice.e.redesignCharge?.skill?.name,'氷河の大書');
 });
});

test('E108最初の攻撃が完全吸収された時は連鎖しない',()=>{
 const {session}=start('E108');
 session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement==='E108'),e=b.enemies[i];
   e.str=e.mag=1;e.sureHit=true;
   const howl=e.skillProfile.skills.find(s=>s.name==='雷竜の咆哮');howl.priority=1;
   for(const a of b.allies)a.buffs.barrier=[9999,5];
   const hp=g.party.map(p=>p.hp),old=b.allies.map(a=>a.buffs.barrier[0]);
   b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
   nextTurn(worldDataForRun(data,run),g,b);
   assert.deepEqual(g.party.map(p=>p.hp),hp);
   assert.equal(b.allies.filter((a,i)=>a.buffs.barrier[0]<old[i]).length,1);
 });
});
