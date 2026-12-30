import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseCsv} from '../js/csv.js';
import {ordinaryEnemyDesign} from '../js/enemy-ordinary-v2-data.js';
import {applyOrdinaryProfile} from '../js/enemy-ordinary-v2.js';
import {redesignChoices,recordOrdinarySkill,conditionalPower,redesignCoverFor} from '../js/enemy-actions-v2.js';
import {spendEnemySkill} from '../js/monster-skills.js';

const table=async name=>(parseCsv(await readFile(new URL('../../docs/design/enemy-redesign-20261230/'+name+'.csv',import.meta.url),'utf8'))).rows;
const rows=await table('skills'), monsters=await table('ordinary');
const elements={斬撃:'slash',刺突:'pierce',打撃:'blunt',炎:'fire',氷:'ice',雷:'thunder',風:'wind',土:'earth',水:'water',光:'light',闇:'dark',無:'none'};
const profiles=(id,star)=>{const enemy={monsterId:id,hp:100,maxHp:100,str:15,mag:10,def:8,res:8,lv:star*10,mp:30,maxMp:30,buffs:{},statuses:{},actionCount:2};assert.ok(applyOrdinaryProfile(enemy,star),id+'@'+star);return enemy;};
function state(...enemies){
  const data={statusEffects:new Map([['curse',{kind:'noheal'}]])};
  const game={party:[{hp:70,maxHp:100},{hp:100,maxHp:100},{hp:20,maxHp:100}]};
  const b={round:2,enemies,allies:game.party.map(()=>({statuses:{}})),redesignPlayerActions:1};
  return {data,game,b};
}
function options(ctx,index=0,eligible=[0,1,2]){
  return redesignChoices(ctx.data,ctx.game,ctx.b,index,eligible,(_d,m)=>m.maxHp);
}
const byName=(options,name)=>options.find(o=>o.skill.name===name);
function spend(enemy,skill,round){recordOrdinarySkill(enemy,skill,round);spendEnemySkill(enemy,skill,round);}
test('全483種、1,312枠・配置★の倍率/MP/区分/冷却/上限を型付きのデータとして生成する',()=>{
  assert.equal(Object.keys(ordinaryEnemyDesign).length,483);
  assert.equal(rows.length,1312);
  assert.equal(Object.values(ordinaryEnemyDesign).reduce((n,p)=>n+p.skills.length,0),1312);
  assert.equal(monsters.filter(r=>r.区分==='通常').length,456);
  assert.equal(monsters.filter(r=>r.区分==='強敵').length,27);
  for(const r of rows)for(const star of r['出現★'].split('・')){
    const e=profiles(r.敵ID,+star),s=e.skillProfile.skills.find(s=>s.id===r.敵ID+'_'+r.技ID案);
    assert.ok(s,r.敵ID);
    assert.equal(s.name,r.技名);
    assert.equal(s.magic,r.物魔==='魔');
    assert.equal(s.element,elements[r.属性]);
    assert.equal(s.mp,+r.MP);
    assert.equal(s.cooldown,+r.再使用間隔値);
    // Bruk's explicit prose limits the forge buff once despite a blank numeric limit.
    assert.equal(s.maxUses,s.id==='map5_alloy_bruk_forge'?1:r.戦闘上限==='—'?undefined:+r.戦闘上限);
    assert.equal(s.weight,+r.抽選重み);
    if(r['倍率案（★別）']!=='—')assert.equal(s.power,+r['倍率案（★別）'].match(new RegExp('★'+star+' ([\\d.]+)(?: |$)'))[1],r.技名);
    assert.ok(!Object.hasOwn(s,'powerByStar'));
    assert.equal(e.actionCount,2);
    assert.equal(e.hp,100);
  }
});
test('対象外の敵・旧戦闘・別★を上書きしない。スナップショット独立',()=>{
  for(const e of [{monsterId:'goblin',boss:true},{monsterId:'goblin',bounty:true},{monsterId:'goblin',rare:true},{monsterId:'unknown'}]){
    e.skillProfile={sentinel:true};
    assert.equal(applyOrdinaryProfile(e,1),false);assert.deepEqual(e.skillProfile,{sentinel:true});
  }
  const e={monsterId:'goblin',skillProfile:{sentinel:true}};assert.equal(applyOrdinaryProfile(e,12),false);assert.deepEqual(e.skillProfile,{sentinel:true});
  const x=profiles('goblin',1),y=profiles('goblin',1);x.skillProfile.skills[0].power=0;
  assert.notEqual(y.skillProfile.skills[0].power,0);
});
test('範囲・強打の同一R排他・2R条件及び対象数を実際のAI候補に適用する',()=>{
  const enemy=profiles('map8_razek',2),ctx=state(enemy);
  ctx.b.round=1;
  assert.ok(!byName(options(ctx),'尾の針'));
  assert.ok(byName(options(ctx),'塩礫跳び'));
  ctx.b.round=2;
  assert.ok(!byName(options(ctx,0,[0]),'尾の針'));
  assert.ok(byName(options(ctx),'尾の針'));
  spend(enemy,byName(options(ctx),'塩礫跳び').skill,2);
  assert.ok(!byName(options(ctx),'尾の針'));
  ctx.b.round=3;
  assert.ok(byName(options(ctx),'尾の針'));
  spend(enemy,byName(options(ctx),'尾の針').skill,3);
  assert.ok(!byName(options(ctx),'塩礫跳び'));
});
test('状態異常を付けた直後は特効なし。味方の行動機会後のみ候補と倍率が成立',()=>{
  const ctx=state(profiles('m01_001',1));
  const ally=ctx.b.allies[2];ally.statuses.poison={};ally.redesignStatusClock={poison:1};
  assert.ok(!byName(options(ctx),'追毒の牙'));
  ctx.b.redesignPlayerActions=2;
  const selected=byName(options(ctx),'追毒の牙');
  assert.deepEqual(selected.targets,[2]);assert.equal(conditionalPower(selected.skill,ally,ctx.b,ctx.b.enemies[0]),1.4);
  delete ally.statuses.poison;assert.ok(!byName(options(ctx),'追毒の牙'));
});
test('仲間の異常連携は未成立でも通常威力、味方の行動後だけ強化',()=>{
  const ctx=state(profiles('map8_sarna',3));const enemy=ctx.b.enemies[0];
  const ally=ctx.b.allies[1],skill=byName(options(ctx),'虚ろな吐息').skill;
  assert.equal(conditionalPower(skill,ally,ctx.b,enemy),1);
  ally.statuses.blind={};ally.redesignStatusClock={blind:ctx.b.redesignPlayerActions};
  assert.equal(conditionalPower(skill,ally,ctx.b,enemy),1);
  ctx.b.redesignPlayerActions++;
  assert.equal(conditionalPower(skill,ally,ctx.b,enemy),1.2);
});
test('魔法基本の封印/沈黙、物理代替、交互技の回数と保存再開',()=>{
  const ctx=state(profiles('map16_greno',7));let enemy=ctx.b.enemies[0];
  const basic=()=>options(ctx).find(o=>o.skill.basic)?.skill;
  assert.equal(basic().magic,false);const first=basic();spend(enemy,first,2);
  assert.equal(basic().magic,true);assert.equal(basic().element,'earth');assert.equal(basic().power,1.564);
  // Selection/serialization itself does not consume the next basic.
  enemy=ctx.b.enemies[0]=JSON.parse(JSON.stringify(enemy));
  assert.equal(basic().magic,true);
  enemy.statuses.silence={};assert.equal(basic().magic,false);
  delete enemy.statuses.silence;spend(enemy,basic(),2);assert.equal(basic().magic,false);
  const magicCtx=state(profiles('map16_golna',8));magicCtx.b.enemies[0].statuses.silence={};assert.ok(!options(magicCtx).some(o=>o.skill.basic));
  const fallbackCtx=state(profiles('map6_serau',4));fallbackCtx.b.enemies[0].statuses.silence={};
  const fallback=options(fallbackCtx).find(o=>o.skill.basic).skill;assert.equal(fallback.magic,false);assert.equal(fallback.power,.75);assert.equal(fallback.element,'blunt');
  const goblin=state(profiles('goblin',1));goblin.b.enemies[0].statuses.seal={};
  assert.equal(options(goblin).length,1);assert.equal(options(goblin)[0].skill.basic,true);
});
test('回復は弱った生存者・回復可能者、障壁は既存障壁のない者だけを候補にする',()=>{
  const caster=profiles('cave_bat',1),friend=profiles('goblin',1),ctx=state(caster,friend);
  assert.ok(!options(ctx).some(o=>o.skill.kind==='heal'));
  friend.hp=20;assert.equal(options(ctx).find(o=>o.skill.kind==='heal').friend,1);
  friend.statuses.curse={};assert.ok(!options(ctx).some(o=>o.skill.kind==='heal'));
  const wall=profiles('map9_lapil',6),other=profiles('map9_elyua',6),wallCtx=state(wall,other);
  assert.ok(!options(wallCtx).some(o=>o.skill.kind==='barrier'));
  other.hp=90;assert.equal(options(wallCtx).find(o=>o.skill.kind==='barrier').friend,1);
  other.buffs.barrier=[10,2];assert.ok(!options(wallCtx).some(o=>o.skill.kind==='barrier'));
});
test('護衛は護衛役・反射役を除外し、使用済み1回の護衛を再発動させない',()=>{
  const e=profiles('map1_carabus',1),f=profiles('goblin',1),guard=profiles('map1_carabus',1),ctx=state(e,f,guard);
  f.hp=80;guard.hp=20;assert.equal(options(ctx).find(o=>o.skill.kind==='cover').friend,1);
  e.redesignCover={target:1,expiresRound:3,remaining:1};assert.equal(redesignCoverFor(ctx.b,1),0);assert.ok(!options(ctx).some(o=>o.skill.kind==='cover'));
  e.redesignCover.remaining=0;assert.equal(redesignCoverFor(ctx.b,1),-1);
});
test('溜め・貫通・2連撃・吸血は根拠を保った型付き条件として扱う',()=>{
  const charge=profiles('rock_troll',3),ctx=state(charge);ctx.b.round=1;
  assert.ok(!options(ctx).some(o=>o.skill.kind==='charge'));ctx.b.round=2;assert.ok(options(ctx).some(o=>o.skill.kind==='charge'));
  charge.redesignCharge={round:3};assert.ok(options(ctx).every(o=>o.skill.basic));
  assert.equal(profiles('map12_torg',6).skillProfile.skills.find(s=>s.penetration).penetration,.15);
  assert.equal(profiles('map19_rovan',12).skillProfile.skills.find(s=>s.displayHits).displayHits,2);
  const drain=profiles('map10_noble',7).skillProfile.skills.find(s=>s.drain).drain;assert.deepEqual(drain,{rate:.15,maxHpRate:.05,maxUses:2});
});

test('公開遠征から新しい通常技を選択して実行し、保存・再開と旧版に影響しない',async()=>{
  const {loadPublicGameData}=await import('../verification/difficulty-design/live-data.mjs');
  const {GameSession}=await import('../js/save.js');
  const {MemoryStorage}=await import('./helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../js/game-state.js');
  const {startRun,startNextBattle}=await import('../js/dungeon.js');
  const {nextTurn}=await import('../js/battle.js');
  const data=await loadPublicGameData();
  function start(old=false){
    const storage=new MemoryStorage(),s=new GameSession({storage});
    s.startNew(createNewGame(data,defaultPartySpecs(data)));
    startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
    assert.equal(s.run.enemyBehaviorRevision,1);
    if(old)s.updateRun(r=>{delete r.enemyBehaviorRevision;});
    const b=startNextBattle(data,s);
    return {s,storage,b};
  }
  const {s,storage,b}=start(), prior=start(true);
  assert.ok(b.enemies.every(e=>e.skillProfile?.redesignOrdinary===true));
  assert.ok(prior.b.enemies.every(e=>e.skillProfile?.redesignOrdinary!==true));
  const i=0,basic=b.enemies[i].skillProfile.skills.find(s=>s.basic);
  const names=[];
  // Mutate the same transaction snapshot used by the actual save path.
  s.updateRun((run,game)=>{
    const b=run.battle,enemy=b.enemies[i];enemy.mp=0;enemy.str=1;enemy.mag=1;
    b.round=2;b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];
    nextTurn(data,game,b,{onEnemyAction:(_,name)=>names.push(name)});
  });
  const enemy=s.run.battle.enemies[i];
  assert.ok(names.includes(basic.name),names.join('|'));
  assert.equal(enemy.ordinaryBasicCount,1);
  const resumed=new GameSession({storage});
  const restored=resumed.run.battle.enemies[i];
  assert.deepEqual(restored.skillProfile,enemy.skillProfile);
  assert.equal(restored.ordinaryBasicCount,1);
});
