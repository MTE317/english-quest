import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,setPending,resolvePending,skillMp,enemyStatusChance} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION} from '../js/arena-jobs.js';
import {activeOnHitStacking} from '../js/on-hit-status.js';
import {activeEnemyConceptRevision} from '../js/enemy-concepts.js';
import {pinEnemyActionCounts} from '../js/enemy-action-order.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';
import {magicStoneGuard} from '../js/magic-stone-skill-guards.js';
import {stoneProcAttempt,stoneComponentBonus,takeMatchingProcRate,combineStoneStatusRate} from '../js/magic-stone-combat.js';

const d=await loadLiveData({includeFixedEquipmentCatalog:true});
const spell='V2-white_mage-A01',song='V2-bard-A01';
function fixture(actor,items=[],seed=200,progress=1,count=1) {
  const game=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),member=game.party[actor];
  if(progress>1){const n=d.worldRoutes.nodes.find(n=>n.rank===progress&&d.worldDiscovery.kindByKey[n.key]==='main');game.worldJourney.seen.push(n.key);const stone=d.worldRoutes.stones.find(x=>(x.region??1)===(n.region??1));if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);}
  member.lv=25; member.hp=maxHp(d,member);member.mp=maxMp(d,member);
  game.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,
    instances:items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:member.id,slotIndex:i}))};
  const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:100000,maxHp:100000,def:0,res:0,evasion:0,statusAffinity:{}});
  const b=createBattle(d,game,{enemies:Array.from({length:count},()=>structuredClone(enemy)),seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
  assert.equal(Boolean(b.magicStoneLoadouts),Boolean(items.length));
  return {game,member,b,actor};
}
function act(f,skill,target,correct=true) {
  if(skill){f.member.learned=[skill];f.member.loadout={actions:[skill],passives:[],ultimate:[]};}
  f.b.round=1;f.b.turn={side:'ally',i:f.actor,bleedProcessed:true};
  setPending(f.b,skill?{type:'skill',skillId:skill,target}:{type:'attack',target},{});
  const result=resolvePending(d,f.game,f.b,correct);
  assert.ok(!result.blocked,result.blocked);
  assert.equal(f.b.magicStoneRoot,undefined);
}
test('normal proc-only loadout attaches poison via actual battle; incorrect answer and immune targets never apply',()=>{
  let hits=0;
  for(let seed=1;seed<=30;seed++){
    const f=fixture(0,['gem_blade_proc_poison_low'],seed);
    f.b.enemies[0].statusAffinity.poison='◎';
    act(f,null,0); if(f.b.enemies[0].statuses.poison)hits++;
    assert.ok((f.b.enemies[0].statusHits.poison??0)<=1);
    assert.deepEqual(JSON.parse(JSON.stringify(f.b)).enemies[0].statuses,f.b.enemies[0].statuses);
    const wrong=fixture(0,['gem_blade_proc_poison_low'],seed);act(wrong,null,0,false);
    assert.equal(wrong.b.enemies[0].statuses.poison,undefined);
    const immune=fixture(0,['gem_blade_proc_poison_low'],seed);
    immune.b.enemies[0].statusAffinity.poison='×';act(immune,null,0);
    assert.equal(immune.b.enemies[0].statuses.poison,undefined);
  }
  assert.ok(hits>0);
});
test('positive HP proc gating, no repeated or replaced intrinsic roll; pursuit uses action-start state',()=>{
  const e={magicStoneTargetId:'e',hp:10,statuses:{}}, e2={magicStoneTargetId:'e2',hp:10,statuses:{}};
  const root={originSkillId:'NORMAL',cm:1,ultimate:false,primaryTargetId:'e',stonesSnapshot:[{itemId:'gem_blade_proc_poison_low'}],
    positiveDirectHits:[{targetStableId:'e',damage:3}],intrinsicRolls:[],startStatusesByTarget:{e:[],e2:[]},procAttempted:false};
  const b={magicStoneRoot:root,enemies:[e,e2]};
  assert.equal(stoneProcAttempt(b,null).target,0);
  assert.equal(stoneProcAttempt(b,null),null);
  root.procAttempted=false;root.intrinsicRolls=[{targetStableId:'e',statusId:'poison'}];assert.equal(stoneProcAttempt(b,null),null);
  root.procAttempted=false;root.intrinsicRolls=[];e.hp=0;root.positiveDirectHits.push({targetStableId:'e2',damage:2});assert.equal(stoneProcAttempt(b,null),null);
  const r={originSkillId:'NORMAL',stones:[magicStoneCatalog.item('gem_all_pursuit_dot_low')],startStatusesByTarget:{e:['poison'],e2:[]}};
  const opts={el:'slash',enemyTypes:[],weak:false,base:'weapon',kind:'phys',selectedNormal:true};
  assert.equal(stoneComponentBonus(r,{}, {...opts,targetStableId:'e'}),.15);
  assert.equal(stoneComponentBonus(r,{}, {...opts,targetStableId:'e2'}),0);
});
test('native heal and MP quote/settlement use same loadout; native buff amplitude only',()=>{
  const a=fixture(3),b=fixture(3,['gem_all_support_heal_low','gem_all_support_mp_low']);
  a.game.party[0].lv=25;b.game.party[0].lv=25;a.game.party[0].hp=1;b.game.party[0].hp=1;
  const skill=d.skills.get(spell);
  const old=skillMp(d,a.member,skill,{battle:a.b,actor:3}),quoted=skillMp(d,b.member,skill,{battle:b.b,actor:3});
  const before=b.member.mp;
  assert.ok(quoted<=old);assert.ok(quoted>0);
  act(a,spell,0);act(b,spell,0);
  assert.ok(b.game.party[0].hp>a.game.party[0].hp,[a.game.party[0].hp,b.game.party[0].hp]);
  assert.equal(before-b.member.mp,quoted);
  const c=fixture(4),e=fixture(4,['gem_all_support_buff_low']);
  act(c,song,0);act(e,song,0);
  const cb=c.b.allies[0].masterEffects[song],eb=e.b.allies[0].masterEffects[song];
  assert.ok(cb&&eb);
  assert.ok(Object.keys(cb.values).some(k=>eb.values[k]>cb.values[k]),JSON.stringify({cb,eb}));
  assert.equal(eb.remaining,cb.remaining);
});

test('native intrinsic burn applies snapped DOT potency and intrinsic rate without changing unrelated passive effects',()=>{
  let landed=0;
  for(let seed=1;seed<=16;seed++){
    const a=fixture(5,[],seed,3),b=fixture(5,['gem_all_dot_power_low','gem_all_status_rate_low'],seed,3);
    act(a,'V2-black_mage-A04',0);act(b,'V2-black_mage-A04',0);
    const old=a.b.enemies[0].statuses.burn,next=b.b.enemies[0].statuses.burn;
    if(old&&next){landed++;assert.ok(next.potency>old.potency);assert.equal(next.stoneDot.bonus,.07);}
    if(next)assert.equal(next.actor,5);
  }
  assert.ok(landed>0);
});
test('native authored shield gets stronger without exceeding shared max HP',()=>{
  function run(items){
    const f=fixture(1,items);f.member.job='paladin';f.member.visitedJobs.push('paladin');
    f.game.party[0].lv=25;f.game.party[0].hp=maxHp(d,f.game.party[0]);
    act(f,'V2-paladin-A02',0);
    return [f.b.allies[0].masterEffects.blessing?.shield??0,maxHp(d,f.game.party[0])];
  }
  const [old]=run([]),[value,hp]=run(['gem_all_support_shield_low']);
  assert.ok(old>0);assert.ok(value>old);assert.ok(value<=hp*.5);
});

test('fixed gear arena departure stone snapshot survives native save/reopen',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  const g=fixture(0,['gem_all_support_mp_low']).game;
  assert.ok(session.startNew(g));
  session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,
    inheritanceGateVersion:INHERITANCE_GATE_VERSION,arenaTier:'job_arena_1',questionPool:['dummy'],stoneId:'00',
    onHitStackingGeneration:activeOnHitStacking(d)},(run,game)=>{
      run.fixedEquipmentSchema=game.fixedEquipmentSchema;
      pinEnemyActionCounts(d,run);run.enemyConceptRevision=activeEnemyConceptRevision(d);
    });
  const run=session.run,b=createBattle(d,session.game,{enemies:[makeEnemy(d,'job_trial_v2_1',{lv:5,boss:true})],
    seed:1080,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,
    expeditionStoneSnapshot:run.expeditionStoneSnapshot??null});
  assert.ok(b.magicStoneLoadouts);session.setBattle(b);
  const restored=new GameSession({storage});normalizeSessionGame(d,restored);
  assert.deepEqual(restored.run.battle.magicStoneLoadouts,b.magicStoneLoadouts);
  assert.deepEqual(restored.run.expeditionStoneSnapshot,run.expeditionStoneSnapshot);
});
test('all 19 proc families across ranks obey one-shot and intrinsic-roll suppression',()=>{
  const defs=magicStoneCatalog.listItems().filter(x=>x.group==='blade'&&x.exclusive==='proc');
  assert.equal(defs.length,57);
  for(const def of defs){
    const root={originSkillId:'NORMAL',cm:1,ultimate:false,primaryTargetId:'e',stonesSnapshot:[{itemId:def.itemId}],
      positiveDirectHits:[{targetStableId:'e',damage:1}],intrinsicRolls:[],startStatusesByTarget:{e:[]}};
    const b={magicStoneRoot:root,enemies:[{magicStoneTargetId:'e',hp:1,statuses:{}}]};
    assert.deepEqual(stoneProcAttempt(b,null),{target:0,id:def.target,rate:def.value/100});
    assert.equal(stoneProcAttempt(b,null),null);
    root.procAttempted=false;root.intrinsicRolls=[{targetStableId:'e',statusId:def.target}];
    assert.equal(stoneProcAttempt(b,null),null);
  }
});

test('attack stones apply taunt to the attacker, curse and doom to the enemy, with boss doom immunity',()=>{
  for(const [key,star] of [['taunt',1],['curse',4],['doom',5]]){
    let seen=false;
    for(let seed=1;seed<=60;seed++){
      const f=fixture(0,['gem_blade_proc_'+key+'_low'],seed,star);
      const e=f.b.enemies[0];
      e.statusAffinity[key]='★';
      act(f,null,0);
      if(e.statuses[key]){
        assert.equal(e.statuses[key].actor,0);
        assert.equal(e.statuses[key].turns,d.statusEffects.get(key).turns);
        seen=true;
        break;
      }
    }
    assert.ok(seen,key);
  }
  for(let seed=1;seed<=12;seed++){
    const f=fixture(0,['gem_blade_proc_doom_low'],seed,5);
    f.b.enemies[0].boss=true;
    f.b.enemies[0].statusAffinity.doom='★';
    act(f,null,0);
    assert.equal(f.b.enemies[0].statuses.doom,undefined);
  }
});

test('all 19 proc rates against neutral enemies, boss multipliers, caps and lockout',()=>{
  const rates={
    poison:[35,60,90],burn:[30,55,80],bleed:[35,60,90],toxic:[20,40,65],
    bind:[40,65,90],weaken:[40,65,90],curse:[35,60,85],blind:[25,45,70],
    silence:[25,45,70],seal:[25,45,70],fear:[15,30,50],sleep:[20,35,55],
    freeze:[20,35,55],stun:[20,35,50],paralysis:[12,25,40],confusion:[15,30,50],
    charm:[10,20,35],doom:[10,20,35],taunt:[35,60,90]
  };
  const items=magicStoneCatalog.listItems().filter(def=>def.exclusive==='proc');
  assert.equal(items.length,19*3*5);
  for(const def of items){
    const id=def.target,p=rates[id][def.cost-1]/100;
    const control=['sleep','freeze','stun','paralysis','confusion','charm'].includes(id);
    assert.equal(def.value/100,p);
    const enemy={statusAffinity:{[id]:'〇'}};
    assert.equal(enemyStatusChance(d,enemy,1,id,p,control),p);
    enemy.statusAffinity[id]='×';
    assert.equal(enemyStatusChance(d,enemy,1,id,p,control),0);
    enemy.statusAffinity[id]='〇';enemy.boss=true;
    const expected=id==='doom'?0:id==='taunt'?p*.9:control?p*.45:Math.min(id==='fear'?.35:.95,p*.75);
    assert.equal(enemyStatusChance(d,enemy,1,id,p,control),expected);
    if(control){
      enemy.statusHits={[id]:1};enemy.controlGuardUntil=2;
      assert.equal(enemyStatusChance(d,enemy,2,id,p,true),0);
      assert.equal(enemyStatusChance(d,enemy,3,id,p,true),expected/2);
    }
  }
});

test('照準 turns misses into hits in the real selected normal attack path',()=>{
  let recovered=0;
  for(let seed=1;seed<=40;seed++){
    const plain=fixture(0,[],seed),aim=fixture(0,['gem_all_atk_hit_mid'],seed);
    for(const f of [plain,aim]){ f.b.enemies[0].evasion=.11;act(f,null,0); }
    if(plain.b.enemies[0].hp===100000)recovered++;
    assert.ok(aim.b.enemies[0].hp<100000);
  }
  assert.ok(recovered>0);
});

test('封動 records successful skill or stone applications only, even when the caster has no stones',()=>{
  for(const useSkill of [false,true]){
    let successes=0;
    for(let seed=1;seed<=20;seed++){
      const f=fixture(0,useSkill?['gem_all_pursuit_lock_low']:['gem_blade_proc_sleep_low','gem_all_pursuit_lock_low'],seed);
      const target=f.b.enemies[0],key=useSkill?'freeze':'sleep';
      target.statusAffinity[key]=seed%2?'◎':'×';
      if(useSkill){f.actor=5;f.member=f.game.party[5];f.member.lv=25;f.member.mp=maxMp(d,f.member);}
      act(f,useSkill?'V2-black_mage-A05':null,0);
      if(target.statuses[key]){
        assert.equal(target.stoneLockUntil,2);
        successes++;
      }else assert.equal(target.stoneLockUntil,undefined);
    }
    assert.ok(successes>0);
  }
});

test('沈黙時の単体物理攻撃は対象の29体にのみ追加。通常時の基本技を維持',()=>{
  const ids=["map7_tirne",
    "map7_kromil",
    "map7_micolard",
    "map8_salvan",
    "map8_terragal",
    "map9_aqueris",
    "map10_glichet",
    "map10_negrad",
    "map10_noxiam",
    "map10_elphine",
    "map11_luvora",
    "map11_meltina",
    "map12_volnia",
    "map12_aerion",
    "map13_enros",
    "map13_valein",
    "map13_tonerio",
    "map14_lumiard",
    "map14_ignia",
    "map14_eldris",
    "map15_zorken",
    "map15_axion",
    "map15_ignelard",
    "map16_noctalis",
    "map17_arcelion",
    "map18_zalvan",
    "map18_elmuda",
    "map20_ornesia",
    "map20_elnagis"];
  const revised=[...d.monsters.values()].filter(m=>!m.skillProfile?.strongExpansion&&m.skillProfile?.skills[0]?.silenceFallback?.mp===0);
  assert.deepEqual(revised.map(m=>m.id).sort(),ids.sort());
  const f=fixture(0);
  for(const m of revised){
    const enemy=makeEnemy(d,m.id,{lv:1});
    assert.ok(enemy.boss);
    const basic=enemy.skillProfile.skills[0];
    assert.ok(basic.basic&&basic.magic);
    enemy.statuses={silence:{turns:1}};
    const choices=redesignChoices(d,f.game,{...f.b,enemies:[enemy],round:1},0,[0],maxHp);
    assert.equal(choices.length,1,m.id);
    const {skill}=choices[0];
    assert.deepEqual([skill.name,skill.magic,skill.targets,skill.power,skill.mp,skill.ailments,skill.status],
      ['体当たり',false,1,.75,0,undefined,undefined],m.id);
  }
});

function procBattle(skill,itemId){
  const enemies=['a','b'].map(magicStoneTargetId=>({magicStoneTargetId,hp:100,statuses:{}}));
  return {voluntaryActor:0,enemies,magicStoneRoot:{
    actor:0,originSkillId:skill.id,cm:1,ultimate:false,primaryTargetId:'b',
    stonesSnapshot:[{itemId}],positiveDirectHits:enemies.map(e=>({targetStableId:e.magicStoneTargetId,damage:1})),
    intrinsicRolls:[],startStatusesByTarget:{a:[],b:[]},procAttempted:false
  }};
}

test('技能固有の一致は主対象の初回のみ。全技能の対象と3等級を照合',()=>{
  let matching=0,mixed=0,both=0;
  for(const skill of d.skills.values()){
    const element=magicStoneGuard(skill.id,'elem_fire')==='C50';
    if(element)mixed++;
    const id=skill.effect.st?.[0];
    if(!id||!['T','T0'].includes(magicStoneGuard(skill.id,'proc_'+id)))continue;
    matching++;
    if(element)both++;
    for(const rank of ['low','mid','high']){
      const itemId='gem_blade_proc_'+id+'_'+rank,b=procBattle(skill,itemId);
      assert.equal(takeMatchingProcRate(b,0,skill,0,id),0);
      assert.equal(takeMatchingProcRate(b,0,skill,1,id),magicStoneCatalog.item(itemId).value/100,skill.id);
      assert.equal(takeMatchingProcRate(b,0,skill,1,id),0);
      assert.equal(stoneProcAttempt(b,skill),null);
    }
  }
  assert.deepEqual([mixed,matching,both],[38,31,5]);
});

test('一致判定は元の技能補正の後、敵の補正の前。対象外の追加付与を奪わない',()=>{
  const skill=d.skills.get('V2-black_mage-A04');
  const fresh=()=>procBattle(skill,'gem_focus_proc_burn_high');
  const apply=b=>takeMatchingProcRate(b,0,skill,1,'burn');
  for(const change of [
    b=>b.voluntaryActor=1,b=>b.magicStoneRoot.cm=.5,b=>b.magicStoneRoot.ultimate=true,
    b=>b.enemies[1].hp=0,b=>b.enemies[1].retired=true,b=>b.enemies[1].statuses.burn={},
    b=>b.magicStoneRoot.startStatusesByTarget.b.push('burn'),
    b=>b.magicStoneRoot.positiveDirectHits.pop(),
    b=>b.magicStoneRoot.intrinsicRolls.push({targetStableId:'b',statusId:'burn'})
  ]){const b=fresh();change(b);assert.equal(apply(b),0);}
  const other=procBattle(skill,'gem_focus_proc_freeze_high');
  assert.equal(apply(other),0);
  assert.equal(stoneProcAttempt(other,skill).id,'freeze');
  const beast=d.skills.get('V2-druid-A09');
  assert.equal(takeMatchingProcRate(procBattle(beast,'gem_blade_proc_fear_high'),0,beast,1,'fear'),0);
  const m=apply(fresh());
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
  close(combineStoneStatusRate(.4,m),.88);
  close(combineStoneStatusRate(.4*1.13,m),.8904);
  close(combineStoneStatusRate(.4*1.13*1.25,m),.913);
  close(combineStoneStatusRate(1.10,m),1.10);
  const enemy={statusAffinity:{freeze:'〇'},boss:true,statusHits:{}};
  const rate=combineStoneStatusRate(.25,.55);
  close(rate,.6625);
  close(enemyStatusChance(d,enemy,1,'freeze',rate,true),.6625*.45);
  enemy.statusHits.freeze=1;
  close(enemyStatusChance(d,enemy,1,'freeze',rate,true),.6625*.45*.5);
  enemy.controlGuardUntil=1;
  close(enemyStatusChance(d,enemy,1,'freeze',rate,true),0);
});

test('焔の渦＋火傷は主対象の成功率だけが上がり、乱数消費と副対象は不変',()=>{
  let improved=0;
  for(let seed=1;seed<=48;seed++){
    const plain=fixture(5,[],seed,3,2),matched=fixture(5,['gem_focus_proc_burn_mid'],seed,3,2);
    for(const f of [plain,matched])act(f,'V2-black_mage-A04',0);
    const burned=(f,i)=>Boolean(f.b.enemies[i].statuses.burn);
    assert.equal(plain.b.rng,matched.b.rng);
    assert.equal(burned(plain,1),burned(matched,1));
    if(burned(plain,0))assert.ok(burned(matched,0));
    else if(burned(matched,0))improved++;
    assert.ok((matched.b.enemies[0].statusHits.burn??0)<=1);
  }
  assert.ok(improved>0);
});
