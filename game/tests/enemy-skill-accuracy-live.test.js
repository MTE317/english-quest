import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createBattle,makeEnemy,nextTurn} from '../js/battle.js';
import {catalogEnemyProfiles,catalogAction} from '../js/monster-catalog-details.js';
import {observedMonsterActions} from '../js/monster-knowledge.js';
import {ENEMY_SKILL_HIT_POINTS,fixedEnemySkillHitPoints} from '../js/enemy-skill-accuracy.js';

const data=await loadPublicGameData();

test('公開MAPの実際の技構成に35件の対象が存在し、補正が適用される',()=>{
  const missing=[];
  for(const [key,points] of Object.entries(ENEMY_SKILL_HIT_POINTS)){
    const [id,name]=key.split('|'),monster=data.monsters.get(id);
    if(!monster){missing.push(key+' (enemy missing)');continue;}
    const sites=data.worldRoutes.nodes.filter(n=>!n.pending&&n.habitat?.some(h=>h.id===id));
    const profiles=sites.flatMap(n=>catalogEnemyProfiles(data,monster,{id:n.id,star:n.rank,
      floors:Array.from({length:n.battles},(_,i)=>i+1)}));
    // Shape-changing bosses keep the latter-half skill list in the real
    // phase2Profile until the battle switches forms (e.g. E048 Kaized).
    const found=profiles.flatMap(p=>[...p.skills,...(p.enemy.redesignSpecial?.phase2Profile?.skills??[])]
      .map(skill=>({skill,enemy:p.enemy}))).filter(({skill})=>
      (skill.name===name||key==='map4_bounty_obsidurn|打撃の重撃'&&skill.name==='黒晶の重撃')&&
      !skill.basic&&!skill.magic&&['attack','charge'].includes(skill.kind));
    if(!found.length)missing.push(key+' (actual: '+profiles.flatMap(p=>[...p.skills,...(p.enemy.redesignSpecial?.phase2Profile?.skills??[])]).map(s=>s.name).join(', ')+')');
    for(const {skill,enemy} of found)assert.equal(fixedEnemySkillHitPoints(enemy,skill),points,key);
  }
  assert.deepEqual(missing,[]);
});

function boundAttack(seed, name, basic=false){
  const game=createNewGame(data,defaultPartySpecs(data));
  for(const member of game.party.slice(1))member.hp=0;
  const e=makeEnemy(data,'goblin',{dungeonId:'map1_grassland'});
  e.str=1;e.mp=99;
  // Inject the obsolete saved property to ensure it cannot affect the new rule.
  e.physicalHit=.50;
  e.skillProfile={version:2,skills:[{id:'accuracy_fixture',name,kind:'attack',type:'physical',
    basic,magic:false,targets:1,element:'blunt',power:1,weight:10,mp:0,cooldown:0}]};
  const b=createBattle(data,game,{enemies:[e],seed});
  b.allies[0].statuses.bind={turns:2,n:1};
  b.round=2;b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const names=[];
  nextTurn(data,game,b,{onEnemyAction:(_,n)=>names.push(n)});
  assert.ok(names.includes(name));
  return {game,b,e};
}

test('実戦：回避不能な相手にも大振りは空振りし、通常攻撃は空振りしない',()=>{
  let misses=0;
  for(let i=0;i<64;i++){
    const seed=10007+i*73471;
    const {game,b,e}=boundAttack(seed,'力まかせの一撃');
    if(b.log.some(s=>s.includes('攻撃ははずれた')))misses++;
    assert.ok(!b.log.some(s=>s.includes('ひらりとかわした')||s.includes('回避反撃！')));
    const action=observedMonsterActions(game,e).find(a=>a.name==='力まかせの一撃');
    assert.equal(catalogAction(data,action).effect,'命中補正−10pt');
    const normal=boundAttack(seed,'通常攻撃',true);
    assert.ok(!normal.b.log.some(s=>s.includes('攻撃ははずれた')||s.includes('ひらりとかわした')));
    const ordinary=observedMonsterActions(normal.game,normal.e).find(a=>a.name==='通常攻撃');
    assert.equal(catalogAction(data,ordinary).effect,'');
  }
  assert.ok(misses>0&&misses<64,`misses=${misses}`);
});
