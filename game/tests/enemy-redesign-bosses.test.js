import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseCsv} from '../js/csv.js';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEnemy} from '../js/battle.js';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../js/encounter.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {applySpecialPlacement,specialActionChoice,initEnemySpecial} from '../js/enemy-redesign-special.js';
import {bossPlacements,individualPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyBossRedesign,applyIndividualRedesign,bossPlacementFor,bossChoicePolicy,recordBossChoice,recordRedesignEnemyHit} from '../js/enemy-redesign-bosses.js';
const d=await loadPublicGameData();
const prepare=(site,floor,priorRoute=false)=>{
  const n=d.worldRoutes.nodes.find(n=>n.id===site);
  const run={...activeWorldEnemyCombatRules(d),dungeonId:site,floor,worldVersion:2,enemyBehaviorRevision:1};
  pinEnemyStatPreview(d,run);if(priorRoute)delete run.star13RouteBalanceRevision;pinEnemyStatsForSite(d,run,n);pinEnemyActionCounts(d,run);
  return {n,run,data:enemyActionDataForRun(encounterStatsForRun(d,run),run)};
};
function authored(e,run){
  applyEnemyTacticsForRun(run,e);applyScopedBossBasicAttacks(run,e);return e;
}
function livePlacement(id,floor,priorRoute=false){
  const p=bossPlacements[id],{n,run,data}=prepare(p.site,floor,priorRoute);
  const enemies=authored(p.bounty?makeWorldBountyOffer(data,p.site,floorRow(data,p.site,floor),n.bounties.find(x=>x.id===p.actors[0]),'all',()=>.123).enemies
    :makeEncounter(data,p.site,floor,()=>.123),run);
  return {run,enemies};
}

test('145設計配置が公開出現先・145配置延べ154主役に対応し、既存能力・相性・行動数を維持',()=>{
  let count=0,missing=[];
  for(const [id,p] of Object.entries(bossPlacements))for(const floor of p.floors){
    const {run,enemies}=livePlacement(id,floor);
    assert.equal(bossPlacementFor(run,enemies),id);
    const before=enemies.map(e=>['maxHp','hp','maxMp','mp','str','mag','def','res','spd','actionCount','weak','resist','statusAffinity'].map(k=>structuredClone(e[k])));
    assert.equal(applyBossRedesign(run,enemies),id);
    assert.deepEqual(enemies.map(e=>['maxHp','hp','maxMp','mp','str','mag','def','res','spd','actionCount','weak','resist','statusAffinity'].map(k=>e[k])),before);
    for(const [i,mid] of p.actors.entries()){
      const e=enemies.find(x=>x.monsterId===mid);
      assert.equal(e.redesignBossPlacement,id);
      assert.equal(e.redesignBossActor,i);
      assert.equal(e.skillProfile.version,2);
      assert.equal(e.skillProfile.skills.filter(s=>s.basic).length,1,id);
      assert.equal(new Set(e.skillProfile.skills.map(s=>s.id)).size,e.skillProfile.skills.length,id);
      for(const s of e.skillProfile.skills){
        assert.ok(!s.element||d.elements.has(s.element),id+' '+s.name);
        assert.ok(s.mp>=0,id+' '+s.name);
      }
      if(e.redesignBossMissingOpening.length)missing.push([id,e.redesignBossMissingOpening]);
    }
    count++;
  }
  assert.equal(Object.keys(bossPlacements).length,145);
  assert.equal(Object.values(bossPlacements).reduce((a,p)=>a+p.actors.length,0),154);
  assert.ok(count>145);
  // These two opening actions are authored by the special module, not by the
  // pre-special skill roster inspected above. Unexpected omissions fail.
  for(const [id,names] of missing){
    assert.ok(['E097','E127'].includes(id),id+':'+names.join(','));
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);
    applyBossRedesign(run,enemies);const e=enemies.find(x=>x.redesignBossPlacement===id);applySpecialPlacement(e,id);
    if(id==='E097')assert.ok(e.skillProfile.skills.some(s=>s.name==='水圧の腕'));
    else {const b={round:1,enemies,queue:[]};initEnemySpecial(b);assert.equal(specialActionChoice(b,enemies.indexOf(e))?.name,'開門');}
  }
});

test('全1,078設計編成・配置ID照合は位置順と敵IDを共有する',async()=>{
  const {rows,errors}=parseCsv(await readFile(new URL('../../docs/design/enemy-redesign-20261230/boss-formations.csv',import.meta.url),'utf8'));
  assert.deepEqual(errors,[]);
  assert.equal(rows.length,1078);
  for(const row of rows){
    const p=bossPlacements[row.配置],ids=row.初期敵ID.split('|');
    const enemies=ids.map(monsterId=>({monsterId,bounty:p.bounty&&p.actors.includes(monsterId)}));
    assert.equal(bossPlacementFor({dungeonId:p.site,floor:+row.階},enemies),row.配置);
  }
});
test('個別62種71枠に公開ID・出現★で対応し、相性値・行動枠を変更しない',()=>{
  for(const [k,p] of Object.entries(individualPlacements)){
    const [mid,star]=k.split('@');
    const n=d.worldRoutes.nodes.find(n=>n.rank===+star&&n.habitat.some(h=>h.id===mid));
    assert.ok(n,k);
    const {run,data}=prepare(n.id,1);
    const enemies=authored([makeEnemy(data,mid,{dungeonId:n.id})],run);
    const before=enemies.map(e=>[e.actionCount,e.hp,e.weak,e.statusAffinity]);
    applyIndividualRedesign(run,enemies,+star);
    assert.equal(enemies[0].redesignIndividual,p.id,k);
    assert.deepEqual(enemies.map(e=>[e.actionCount,e.hp,e.weak,e.statusAffinity]),before);
  }
  assert.equal(Object.keys(individualPlacements).length,71);
});
test('E001 開幕順と身構え戦闘1回、強撃後の通常、行動枠は増えない',()=>{
  const {run,enemies}=livePlacement('E001',2);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:1,enemies,allies:[]};
  const options=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0]}));
  for(const name of ['角で突く','身構え','鋭角突き']){
    const picked=bossChoicePolicy(b,0,options());assert.equal(picked[0].skill.name,name);
    recordBossChoice(b,0,picked[0].skill);
  }
  assert.equal(e.skillProfile.skills.find(s=>s.name==='身構え').maxUses,1);
  b.round=2;
  assert.equal(bossChoicePolicy(b,0,options())[0].skill.name,'角で突く');
  assert.equal(e.actionCount,3);
});
test('E002 既存の充電2択を同じ戦闘で共有し、回数・R休止を管理する',()=>{
  const {run,enemies}=livePlacement('E002',3);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:2,enemies,allies:[]};
  const options=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  const first=bossChoicePolicy(b,0,options());assert.equal(first[0].skill.name,'井戸底の一撃');
  recordBossChoice(b,0,first[0].skill);
  b.round=3;recordBossChoice(b,0,first[0].skill,{charge:true});
  b.round=5;assert.ok(bossChoicePolicy(b,0,options()).every(x=>x.skill.kind!=='charge'));
});
test('追撃には直前の実命中が必要で空振り時に発火しない',()=>{
  const {run,enemies}=livePlacement('E049',2);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:1,enemies,allies:[]};
  const options=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  const basic=e.skillProfile.skills.find(s=>s.basic);
  recordBossChoice(b,0,basic);recordRedesignEnemyHit(b,0,basic,1,{landed:true,damage:10});
  const follow=bossChoicePolicy(b,0,options())[0];assert.equal(follow.skill.name,'歯輪の大切断');assert.deepEqual(follow.targets,[1]);
  recordBossChoice(b,0,follow.skill);
  b.round=2;recordBossChoice(b,0,basic);recordRedesignEnemyHit(b,0,basic,1,{landed:false});
  assert.ok(bossChoicePolicy(b,0,options()).every(x=>x.skill.name!=='歯輪の大切断'));
});

test('公開候補: E004 はHP・横薙ぎ履歴・解決後の通常技で予約を制限する',()=>{
  const {run,enemies}=livePlacement('E004',3);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:2,enemies,allies:[]}, all=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  e.hp=Math.floor(e.maxHp*.65);
  assert.ok(bossChoicePolicy(b,0,all()).every(o=>o.skill.kind!=='charge'));
  const sweep=e.skillProfile.skills.find(s=>s.name==='横薙ぎ');
  recordBossChoice(b,0,sweep);
  b.round=3;
  const picked=bossChoicePolicy(b,0,all())[0];
  assert.equal(picked.skill.name,'門砕き');
  recordBossChoice(b,0,picked.skill);
  b.round=4;recordBossChoice(b,0,picked.skill,{charge:true});
  const after=bossChoicePolicy(b,0,all());
  assert.ok(after.every(o=>o.skill.basic));
});
test('公開候補: E005/E006 は3体同行時の初Rと回復後の通常技、回復1回を維持',()=>{
  for(const id of ['E005','E006']){
    const {run,enemies}=livePlacement(id,bossPlacements[id].floors[0]);
    applyBossRedesign(run,enemies);const e=enemies[0];
    // The three-escort branch has six slots in the actual encounter.
    const roster=[e,...Array.from({length:3},()=>({hp:100,actionCount:1}))];
    const b={round:1,enemies:roster,allies:[]},all=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    assert.ok(bossChoicePolicy(b,0,all()).every(o=>o.skill.name==='花風'));
    roster[1].hp=0;b.round=2;
    const heal=e.skillProfile.skills.find(s=>s.kind==='heal');
    assert.equal(heal.maxUses,1);recordBossChoice(b,0,heal);
    assert.ok(bossChoicePolicy(b,0,all()).every(o=>o.skill.basic));
  }
});
test('公開候補: 前兆の2回制限・解除後の代替・同R範囲制約',()=>{
  for(const [id,setup,follow,fallback] of [
    ['E012','墓灯刈り・前兆','墓灯刈り','骨灯の一撃'],
    ['E023','血潮の追牙・前兆','血潮の追牙','潮牙の連撃'],
    ['E027','血潮の追牙・前兆','血潮の追牙','潮牙の連撃'],
    ['E053','侵蝕の断罪・前兆','侵蝕の断罪','牽制の斬撃'],
    ['E057','侵蝕の断罪・前兆','侵蝕の断罪','牽制の斬撃'],
  ]){
    const {run,enemies}=livePlacement(id,bossPlacements[id].floors[0]);applyBossRedesign(run,enemies);
    const e=enemies[0],b={round:2,enemies,allies:[]};
    const prep=e.skillProfile.skills.find(s=>s.name===setup);
    if(['E012','E023','E027'].includes(id))assert.equal(prep.maxUses,2);
    recordBossChoice(b,0,prep);
    const opts=e.skillProfile.skills.filter(s=>s.name!==follow).map(skill=>({skill,targets:[0,1]}));
    // Initial R restrictions and actual unavailable target conditions are handled
    // before this phase. A cleared ailment may never force the unavailable follow.
    const result=bossChoicePolicy(b,0,opts);
    if(prep.targets>1)b.round++;
    if(result.some(o=>o.skill.name===fallback))assert.ok(result.every(o=>o.skill.name===fallback));
    assert.ok(result.every(o=>o.skill.name!==follow));
  }
});
test('公開候補: E030/E032 は翌Rの初枠だけ氷葬、次の基本技と同R索引',()=>{
  for(const id of ['E030','E032']){
    const {run,enemies}=livePlacement(id,bossPlacements[id].floors[0]);applyBossRedesign(run,enemies);
    const e=enemies[0],b={round:1,enemies,allies:[]},all=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const sweep=e.skillProfile.skills.find(s=>s.name==='闇弾の拡散');
    recordBossChoice(b,0,sweep);
    b.round=2;
    const ice=bossChoicePolicy(b,0,all())[0].skill;
    assert.equal(ice.name,'沈鐘の氷葬');assert.equal(ice.power,1.15);
    recordBossChoice(b,0,ice);
    assert.ok(bossChoicePolicy(b,0,all()).every(o=>o.skill.name==='闇弾'));
    b.round=3;
    assert.ok(bossChoicePolicy(b,0,all()).every(o=>o.skill.name!=='沈鐘の氷葬'));
  }
});
test('公開候補: 個別の支援・付随異常・自己対象制限をデータと選択肢で確認',()=>{
  const get=id=>{
    const [key,p]=Object.entries(individualPlacements).find(([_,p])=>p.id===id);
    const [mid,star]=key.split('@');
    const n=d.worldRoutes.nodes.find(n=>n.rank===+star&&n.habitat.some(h=>h.id===mid));
    const {run,data}=prepare(n.id,1),enemies=authored([makeEnemy(data,mid,{dungeonId:n.id})],run);
    applyIndividualRedesign(run,enemies,+star);
    return enemies[0].skillProfile.skills;
  };
  for(const [id,name,expect] of [
    ['S01','月獣の加護',s=>s.when.targetAttackType==='magic'],
    ['S03','深海の追牙',s=>s.oncePerRound&&s.effect.powerIfHitTargetHasAny.multiplier===1.2],
    ['S04','深淵の瘴触手・残滓',s=>s.ailments.every(a=>a.id==='blind')&&s.when.targetHas==='poison'],
    ['S06','雲上の癒光',s=>s.maxUses===1&&s.when.targetHpAtMost===50],
    ['S07','星角の狙撃',s=>s.oncePerRound&&s.when.excludeSelfHitRound],
    ['S10','天獣の祝福',s=>s.when.targetAttackType==='physical'&&s.selector==='highestPhysical'],
    ['S16','侵蝕パルス・残滓',s=>s.when.targetHas==='weaken'&&s.ailments.every(a=>a.id==='poison')],
    ['S25','隔膜の守り',s=>s.maxUses===1&&s.when.excludeGuardReflect],
    ['S41','聖樹の庇護',s=>s.maxUses===1&&s.when.targetHpAtMost===60],
    ['S43','金角の守り',s=>s.maxUses===1&&s.when.excludeGuardReflect&&s.when.targetAttackType==='magic'],
    ['S45','命の湧水',s=>s.maxUses===1&&s.targets==='otherEnemy'&&s.when.targetHpAtMost===50],
    ['S47','霜王の結界',s=>s.maxUses===1&&s.when.targetHpBelow===100],
    ['S59','恐怖の瞬き',s=>s.targets===1&&s.oncePerRound&&s.when.targetLacks==='fear'],
  ])assert.ok(expect(get(id).find(s=>s.name===name)),id+' '+name);
});

test('追加候補: E010/E013/E021 の溜めは準備・護衛・決戦の条件に従い、現行MPと行動数を維持',()=>{
  for(const id of ['E010','E013','E021']){
    const {run,enemies}=livePlacement(id,bossPlacements[id].floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:2,enemies,allies:[]}, opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const expected={E010:'骨鐘の重槌',E013:'重刃の一撃',E021:'森王の震撃'}[id];
    if(id==='E013'){
      e.redesignCover={target:1,expiresRound:2};assert.ok(bossChoicePolicy(b,i,opts()).every(o=>o.skill.kind!=='charge'));
      delete e.redesignCover;recordBossChoice(b,i,e.skillProfile.skills.find(s=>s.name==='剣の一閃'));
    }
    const selected=bossChoicePolicy(b,i,opts())[0].skill;
    assert.equal(selected.name,expected);assert.equal(selected.kind,'charge');assert.equal(selected.maxUses,1);
    recordBossChoice(b,i,selected);b.round=3;recordBossChoice(b,i,selected,{charge:true});
    if(id==='E010')assert.ok(bossChoicePolicy(b,i,opts()).every(o=>o.skill.basic));
  }
});
test('追加候補: E017/E031 予約前履歴と解決後単体、技能倍率と回数は設計に従う',()=>{
  for(const [id,basicName,chargeName,count] of [['E017','渦潮の頭突き','底渦大波',1],['E031','光弾','月潮の天雷',2]]){
    const {run,enemies}=livePlacement(id,bossPlacements[id].floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:1,enemies,allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    for(let k=0;k<count;k++)recordBossChoice(b,i,e.skillProfile.skills.find(s=>s.name===basicName));
    b.round=2;const charge=bossChoicePolicy(b,i,opts())[0].skill;
    assert.equal(charge.name,chargeName);assert.equal(charge.kind,'charge');
    recordBossChoice(b,i,charge);b.round=3;recordBossChoice(b,i,charge,{charge:true});
    if(id==='E017')b.round=4;
    assert.ok(bossChoicePolicy(b,i,opts()).every(o=>o.skill.basic&&o.skill.targets===1));
  }
});
test('追加候補: E018 はR1とR3最終枠、次R初枠以外の溜めを認めない',()=>{
  for(const priorRoute of [false,true]){
  const {run,enemies}=livePlacement('E018',4,priorRoute);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:1,enemies,allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  const basic=e.skillProfile.skills.find(s=>s.basic),wind=e.skillProfile.skills.find(s=>s.name==='追い風');
  assert.equal(e.actionCount,priorRoute?3:2);
  for(let slot=1;slot<e.actionCount;slot++){
    assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name!=='追い風'));
    recordBossChoice(b,0,basic);
  }
  assert.equal(bossChoicePolicy(b,0,opts())[0].skill.name,'追い風');
  recordBossChoice(b,0,wind);e.buffs.spd=[.2,2];b.round=2;
  const charge=bossChoicePolicy(b,0,opts())[0].skill;
  assert.equal(charge.name,'嵐の翼');assert.equal(charge.kind,'charge');
  recordBossChoice(b,0,basic);
  assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name!=='嵐の翼'));
  }
});
test('追加候補: E079 石化はR2の初枠1回のみ、同Rに大地の咆哮なし',()=>{
  const {run,enemies}=livePlacement('E079',bossPlacements.E079.floors[0]);applyBossRedesign(run,enemies);
  const e=enemies[0],b={round:2,enemies,allies:[{statuses:{}}]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0]}));
  const first=bossChoicePolicy(b,0,opts())[0].skill;
  assert.equal(first.name,'石化の眼差し');assert.equal(first.maxUses,1);
  recordBossChoice(b,0,first);
  assert.ok(bossChoicePolicy(b,0,opts()).every(o=>!['石化の眼差し','大地の咆哮'].includes(o.skill.name)));
  b.round=3;b.allies[0].statuses.petrify={};
  assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name==='石の牙'));
});

test('追加候補: 既存予約の開始条件・1回上限・解決後の候補制限',()=>{
  for(const [id,pre,chargeName] of [
    ['E022','雷羽','轟雷の翼'],
    ['E033','潮門の槍突き','潮門三叉槍'],
    ['E065','白嶽の大拳','白嶽の地鳴り'],
    ['E094','水槍','怒涛の逆流'],
    ['E102','太古の構え','峡谷崩し'],
    ['E129','獣王の鉄槌','原初の大瀑布'],
    ['E140','巨刃','山割り'],
    ['E141','戦王の鉄拳','永劫の大震撃'],
  ]){
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:1,enemies,allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const previous=e.skillProfile.skills.find(s=>s.name===pre);assert.ok(previous,id);
    recordBossChoice(b,i,previous);
    if(id==='E102')e.buffs.def=[.16,2];
    b.round=2;
    const choice=bossChoicePolicy(b,i,opts())[0].skill;assert.equal(choice.name,chargeName,id);
    assert.equal(choice.kind,'charge',id);assert.equal(choice.maxUses,1,id);
    recordBossChoice(b,i,choice);
    if(id==='E102')assert.equal(e.buffs.def,undefined);
    b.round=3;recordBossChoice(b,i,choice,{charge:true});
    const result=bossChoicePolicy(b,i,opts());
    assert.ok(result.every(o=>o.skill.kind!=='charge'),id);
    if(['E022','E094','E140','E141'].includes(id))assert.ok(result.every(o=>o.skill.basic),id);
  }
});
test('物防露出は命中した物理直撃1行動にのみ適用し、多段中に消さない',async()=>{
  const {finishBossChoice,bossIncomingDefenseRate,bossRecordDirectPlayerHit,finishBossPlayerAction}=await import('../js/enemy-redesign-bosses.js');
  for(const [id,name,rate] of [['E014','晶殻落とし',.2],['E016','晶殻落とし',.2],['E024','珊瑚槌崩し',.2],['E037','黒晶の重撃',.2],['E040','黒晶の重撃',.2],['E068','砕氷の震天撃',.25]]){
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),skill=e.skillProfile.skills.find(s=>s.name===name);
    const b={round:2,enemies,allies:[]};
    finishBossChoice(b,i,skill,{performed:false,charge:skill.kind==='charge'});assert.equal(bossIncomingDefenseRate(e,false),1,id);
    finishBossChoice(b,i,skill,{performed:true,charge:skill.kind==='charge'});
    assert.equal(bossIncomingDefenseRate(e,true),1,id);assert.equal(bossIncomingDefenseRate(e,false),1-rate,id);
    bossRecordDirectPlayerHit(b,i,{element:'fire',magic:true,landed:true,damage:1});finishBossPlayerAction(b);
    assert.equal(bossIncomingDefenseRate(e,false),1-rate,id);
    bossRecordDirectPlayerHit(b,i,{element:'slash',magic:false,landed:false,damage:0});finishBossPlayerAction(b);
    assert.equal(bossIncomingDefenseRate(e,false),1-rate,id);
    for(let h=0;h<3;h++){bossRecordDirectPlayerHit(b,i,{element:'slash',magic:false,landed:true,damage:1});assert.equal(bossIncomingDefenseRate(e,false),1-rate,id);}
    finishBossPlayerAction(b);assert.equal(bossIncomingDefenseRate(e,false),1,id);
  }
});

test('追撃の実命中・直後枠・回避/行動不能による失効、対象固定を候補で確認',async()=>{
  const {invalidateBossOpportunity}=await import('../js/enemy-redesign-bosses.js');
  for(const [id,setupName,followName] of [
    ['E019','裂風の爪突き','裂風の急降下'],['E049','歯輪の切刃','歯輪の大切断'],['E054','歯輪の切刃','歯輪の大切断'],
    ['E091','幻鏡斬','千刃の剣舞'],['E104','秒針の狙撃','電撃銃'],['E143','狙い突き','刺針'],
  ]){
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:2,enemies,allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const prep=e.skillProfile.skills.find(s=>s.name===setupName);
    recordBossChoice(b,i,prep);recordRedesignEnemyHit(b,i,prep,1,{landed:true,damage:1});
    const follow=bossChoicePolicy(b,i,opts())[0];assert.equal(follow.skill.name,followName,id);assert.deepEqual(follow.targets,[1],id);
    invalidateBossOpportunity(b,i);
    const after=bossChoicePolicy(b,i,opts());
    assert.ok(after.every(o=>!o.skill.redesignFollowup),id);
    b.round++;recordBossChoice(b,i,prep);recordRedesignEnemyHit(b,i,prep,1,{landed:false});
    assert.ok(bossChoicePolicy(b,i,opts()).every(o=>!o.skill.redesignFollowup),id);
  }
});
test('E039/E043 初回命中による追跡が翌Rの最初の枠まで維持、拘束・同行者退場・枠消費で失効',async()=>{
  const {invalidateBossOpportunity}=await import('../js/enemy-redesign-bosses.js');
  for(const id of ['E039','E043']){
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:1,enemies:[e,{hp:100}],allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const prep=e.skillProfile.skills.find(s=>s.name==='星爪');
    recordBossChoice(b,0,prep);recordRedesignEnemyHit(b,0,prep,1,{landed:true,damage:1});
    b.round=2;
    const follow=bossChoicePolicy(b,0,opts())[0];
    assert.equal(follow.skill.name,'星爪の光陣');assert.equal(follow.targets[0],1);assert.equal(follow.skill.showTarget,false);
    e.statuses.bind={};
    assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name==='星爪'));
    delete e.statuses.bind;b.enemies[1].hp=0;
    assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name==='星爪'));
    invalidateBossOpportunity(b,0);b.enemies[1].hp=100;
    assert.ok(bossChoicePolicy(b,0,opts()).every(o=>o.skill.name!=='星爪の光陣'));
  }
});
test('E082 予告対象の出血解除が実際の解決倍率を通常へ戻す',async()=>{
  const {bossChargeResolutionSkill}=await import('../js/enemy-redesign-bosses.js');
  const p=bossPlacements.E082,{run,enemies}=livePlacement('E082',p.floors[0]);applyBossRedesign(run,enemies);
  const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:3,enemies,allies:[{statuses:{bleed:{}}}]};
  const charge=e.skillProfile.skills.find(s=>s.name==='荒波一刀');
  assert.equal(bossChargeResolutionSkill(b,i,charge,[0]),charge);
  delete b.allies[0].statuses.bleed;
  assert.equal(bossChargeResolutionSkill(b,i,charge,[0]).power,e.skillProfile.skills.find(s=>s.basic).power);
});
test('E020/E044/E058 防御の現行数値・属性による破壊・次R限定の強弱化を区別',async()=>{
  const {bossRecordDirectPlayerHit}=await import('../js/enemy-redesign-bosses.js');
  for(const [id,guard,attack,element] of [
    ['E020','樹皮の鎧','樹皮の鎧・大技','blunt'],
    ['E044','星門の障壁','星門の障壁・大技','blunt'],
    ['E058','城核障壁','城核障壁・大技','thunder'],
  ]){
    const p=bossPlacements[id],{run,enemies}=livePlacement(id,p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:2,enemies,allies:[]},opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
    const g=e.skillProfile.skills.find(s=>s.name===guard);assert.ok(g,id);
    recordBossChoice(b,i,g);e.buffs.def=[g.rate,3];b.round=3;
    const healthy=bossChoicePolicy(b,i,opts())[0];assert.equal(healthy.skill.name,attack,id);assert.equal(healthy.skill.targets,1,id);
    if(id==='E044'){
      bossRecordDirectPlayerHit(b,i,{elements:['fire','thunder'],magic:true,damage:1});
      assert.equal(bossChoicePolicy(b,i,opts())[0].skill.power,.9375);
    }
    bossRecordDirectPlayerHit(b,i,{elements:['water',element],magic:true,damage:1});
    assert.equal(e.buffs.def,undefined,id);
    const broken=bossChoicePolicy(b,i,opts())[0];
    if(id==='E044')assert.equal(broken.skill.power,.75);
    else assert.ok(broken.skill.basic,id);
  }
});

test('E029 沈都の鎮魂の命中相手と呪いの継続確認、解除なら通常の闇弾',()=>{
  const p=bossPlacements.E029,{run,enemies}=livePlacement('E029',p.floors[0]);applyBossRedesign(run,enemies);
  const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:2,enemies,allies:[{statuses:{}},{statuses:{curse:{}}}]};
  const prep=e.skillProfile.skills.find(s=>s.name==='沈都の鎮魂');
  recordBossChoice(b,i,prep);recordRedesignEnemyHit(b,i,prep,1,{landed:true,damage:1});
  const opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  const empowered=bossChoicePolicy(b,i,opts())[0];
  assert.equal(empowered.skill.name,'闇弾');assert.equal(empowered.skill.targets,1);assert.equal(empowered.targets[0],1);
  assert.equal(empowered.skill.conditionalAfterStatus.multiplier,1.20);
  delete b.allies[1].statuses.curse;
  const normal=bossChoicePolicy(b,i,opts())[0];
  assert.equal(normal.skill.name,'闇弾');assert.equal(normal.skill.conditionalAfterStatus,undefined);
});
test('E081 潮甲の構えを次枠大潮崩しで消費、先に解除された時は潮撃',()=>{
  const p=bossPlacements.E081,{run,enemies}=livePlacement('E081',p.floors[0]);applyBossRedesign(run,enemies);
  const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:2,enemies,allies:[]};
  const guard=e.skillProfile.skills.find(s=>s.name==='潮甲の構え'),opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1]}));
  recordBossChoice(b,i,guard);
  assert.equal(bossChoicePolicy(b,i,opts())[0].skill.name,'潮撃');
  e.buffs.barrier=[20,2];
  const hit=bossChoicePolicy(b,i,opts())[0].skill;assert.equal(hit.name,'大潮崩し');
  recordBossChoice(b,i,hit);assert.equal(e.buffs.barrier,undefined);
});

test('E109 双刃の目標記録、予告後実回復/暗闇/先頭退場、1件のマーク破棄',async()=>{
  const {bossActiveOrvasMark,bossRecordEnemyTargets,bossRecordAllyRecovery,bossChargeResolutionSkill,bossChargeResolutionTargets,finishBossChoice}=await import('../js/enemy-redesign-bosses.js');
  for(const scenario of ['normal','heal','blind','lost','cancel']){
    const p=bossPlacements.E109,{run,enemies}=livePlacement('E109',p.floors[0]);applyBossRedesign(run,enemies);
    const e=enemies.find(x=>x.redesignBossPlacement),i=enemies.indexOf(e),b={round:1,enemies,allies:[{statuses:{}},{statuses:{}},{statuses:{}}]};
    const prep=e.skillProfile.skills.find(s=>s.name==='狩人の双刃'),opts=()=>e.skillProfile.skills.map(skill=>({skill,targets:[0,1,2]}));
    recordBossChoice(b,i,prep);bossRecordEnemyTargets(b,i,prep,[1]);
    assert.equal(bossActiveOrvasMark(b),1,scenario);
    bossRecordAllyRecovery(b,1,100); // recovery prior to actual warning cannot shrink it
    b.round=2;
    const choice=bossChoicePolicy(b,i,opts())[0];
    assert.equal(choice.skill.name,'時空断ち');assert.equal(choice.targets[0],1);assert.equal(choice.skill.targets,2);
    recordBossChoice(b,i,choice.skill);bossRecordEnemyTargets(b,i,choice.skill,[1,0]);
    bossRecordAllyRecovery(b,1,0);bossRecordAllyRecovery(b,1,5,'MP');
    b.round=3;
    if(scenario==='heal')bossRecordAllyRecovery(b,1,1);
    if(scenario==='blind')e.statuses.blind={};
    const surviving=scenario==='lost'?[0]:[1,0];
    const resolved=bossChargeResolutionTargets(b,i,choice.skill,surviving);
    assert.deepEqual(resolved,scenario==='lost'?[0]:['heal','blind'].includes(scenario)?[1]:[1,0],scenario);
    assert.equal(bossChargeResolutionSkill(b,i,choice.skill,[1,0],surviving).targets,resolved.length);
    recordBossChoice(b,i,choice.skill,{charge:true});finishBossChoice(b,i,choice.skill,{performed:scenario!=='cancel',charge:true});
    assert.equal(bossActiveOrvasMark(b),null,scenario);
    bossRecordEnemyTargets(b,i,prep,[2]);
    assert.equal(bossActiveOrvasMark(b),null,scenario);
  }
});
