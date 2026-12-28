import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['puppeteer','machinist'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
const jobWeapon={puppeteer:'instrument',machinist:'hammer'};
const N=48;
function fixture(job,{lv=32,star=6,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,weapon,dual=false,exactHp=false}={}){
  const specs=defaultPartySpecs(data);specs[0].job=recipient??job;
  const game=createNewGame(data,specs);const member=game.party[0];
  member.lv=Math.max(lv,(star-1)*10); // Set up legal gear before restoring the measured combat Lv.
  const elig=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind===(weapon??jobWeapon[job])&&!x.unique&&x.star===star);
  const item=elig.find(x=>canEquip(data,member,'weapon',makeGear(game,x.id)).ok);
  if(!item)return null;
  member.equip.weapon=makeGear(game,item.id,{enh:enhance});
  const weaponIds=[item.id];
  if(dual){
    for(const [skill,visited]of [[job==='gladiator'?'gladiator_P06':'thief_P06','thief']]){
      member.visitedJobs=[...new Set([...(member.visitedJobs??[]),visited])];teach(member,skill,1);
    }
    const other=makeGear(game,item.id);if(!canEquip(data,member,'offhand',other).ok)return null;
    member.equip.offhand=other;weaponIds.push(item.id);
  }
  if(shield){
    const possible=[...data.equipment.values()].filter(x=>x.slot==='shield'&&x.star===star&&!x.unique);
    const cover=possible.find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(cover){member.equip.offhand=makeGear(game,cover.id);weaponIds.push(cover.id);}
    else return null;
  }
  for(const m of game.party){m.lv=lv;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  if(lowOwn)member.hp=Math.floor(member.hp*.29);
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv}),{
    hp:low?45:1e6,maxHp:low?350:1e6,def:highDef?300:lv===32?104:135,res:lv===32?100:130,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?[job==='puppeteer'?'none':'blunt']:[],strongWeak:[],immune:[],statusAffinity:{},
  }));
  if(dragon)enemies.forEach(e=>{e.types=['dragon'];});
  if(enemyId)for(let i=0;i<enemies.length;i++){
    const authentic=makeEnemy(data,enemyId,{lv});
    enemies[i]=exactHp?authentic:{...authentic,hp:1e6,maxHp:1e6};
  }
  const battle=createBattle(data,game,{enemies,seed:7,ruleSnapshot:legacy?{combatRulesGeneration:0}:undefined});
  if(legacy)battle.combatRulesGeneration=0;
  battle.round=1;
  return {game,battle,member,weaponIds};
}
function teach(m,id,lv){
  if(!m.learned.includes(id))m.learned.push(id);
  (m.skillLevels??={})[id]=lv;
  const skill=data.skills.get(id);
  if(skill.isFinal)m.loadout.ultimate=id;
  else{const slot=skill.kind==='passive'?'passives':'actions';if(!m.loadout[slot].includes(id))m.loadout[slot].push(id);}
}
function use(c,id,{seed=7,target=0,correct=true,actor=0,element='slash',extra={}}={}){
  c.battle.turn={side:'ally',i:actor,bleedProcessed:true};
  c.battle.queue=[{side:'ally',i:(actor+1)%6}];
  c.battle.rng=seed;
  const skill=id&&effectiveSkill(data,c.game.party[actor],data.skills.get(id));
  const act=skill?{type:'skill',skillId:id,target,element,...extra}:{type:'attack',target};
  setPending(c.battle,act,{wordId:'probe'});
  return resolvePending(data,c.game,c.battle,correct);
}
function measure(job,id,rank,config,prep){
  const sums={damage:0,kills:0,spread:0,mpDelta:0,legal:0,hpDelta:0,status:0};let gear;
  const template=fixture(job,config);
  if(!template)return null;
  gear=template.weaponIds;
  if(id)teach(template.member,id,rank);
  if(data.skills.get(id)?.isFinal)template.member.ultimateGauge=100;
  prep?.(template);
  template.member.mp=Math.floor(maxMp(data,template.member)*.75);
  for(let i=1;i<=N;i++){
    const c=structuredClone(template),mp=c.member.mp,ownhp=c.member.hp,hp=c.battle.enemies.map(e=>e.hp);
    const choice=id&&(data.skills.get(id).isFinal?actionOptions(data,c.game,c.battle,0).ultimate:actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id));
    if(id&&(!choice||choice.reason))continue;
    sums.legal++;
    use(c,id,{seed:(Math.imul(i,0x9e3779b1)>>>0)||1});
    for(const [j,e]of c.battle.enemies.entries()){sums.damage+=hp[j]-e.hp;sums.spread+=Number(e.hp<hp[j]);sums.kills+=Number(e.hp===0);sums.status+=Number(!!(e.statuses?.seal||e.statuses?.bleed||e.statuses?.bind||Object.keys(e.debuffs??{}).length));}
    sums.mpDelta+=c.member.mp-mp;sums.hpDelta+=c.member.hp-ownhp;
  }
  return {gear,...Object.fromEntries(Object.entries(sums).map(([k,v])=>[k,k==='legal'?v:Math.round(v/N*100)/100]))};
}
function costs(id,level=1,needed=new Map()){
  needed.set(id,Math.max(level,needed.get(id)??0));
  for(const x of data.skills.get(id).effect.prerequisites??[])costs(x.id,x.level,needed);
  return needed;
}
function apTotal(needed){return [...needed].reduce((n,[id,l])=>{const s=data.skills.get(id);return n+s.apToLearn+(s.effect.levels??[]).slice(0,l-1).reduce((a,v)=>a+v.ap,0);},0);}
function apUltimate(job){
  const us=jobSkills(data,job).find(x=>x.isFinal);
  const list=jobSkills(data,job).filter(x=>!x.isFinal&&!x.effect.optional_mastery);
  let min=Infinity,answer;
  for(let bits=0;bits<2**list.length;bits++){
    let picked=0,need=new Map();
    for(let i=0;i<list.length;i++)if(bits&(1<<i)){picked++;costs(list[i].id,1,need);}
    if(picked!==10)continue;
    const total=apTotal(need)+us.apToLearn;
    if(total<min){min=total;answer=need;}
  }
  const m=fixture(job).member;m.ap=min;
  const buy=(id,l)=>{
    if(!m.learned.includes(id)){for(const p of data.skills.get(id).effect.prerequisites??[])buy(p.id,p.level);learnSkill(data,m,id);}
    for(let i=m.skillLevels?.[id]??1;i<l;i++)upgradeSkill(data,m,id);
  };
  for(const [id,l] of answer)buy(id,l);
  buy(us.id,1);
  return {minimum:min,remaining:m.ap,prerequisites:[...answer]};
}

export {data,fixture,teach,use,measure,N,apTotal,costs,apUltimate,skillMaxLevel,ids};


import {test} from 'node:test';
import assert from 'node:assert/strict';
const get=(c,id)=>actionOptions(data,c.game,c.battle,0).skills.find(s=>s.skill.id===id);
function buy(c,id,rank=1){
 for(const p of data.skills.get(id).effect.prerequisites??[])buy(c,p.id,p.level);
 if(!c.member.learned.includes(id)) learnSkill(data,c.member,id);
 while((c.member.skillLevels?.[id]??1)<rank)upgradeSkill(data,c.member,id);
 if(!c.member.loadout.actions.includes(id)&&!c.member.loadout.passives.includes(id))equipSkill(data,c.member,id);
}
function deploy(job,which,level=1,legacy=false){
 const c=fixture(job,{count:3,legacy});c.member.ap=500;
 const id=job+'_A01';
 buy(c,id,level);buy(c,which);
 use(c,id);
 return c;
}
function blocked(c,id,re,extra={}){
 const original=[c.member.mp,c.member.ultimateGauge,structuredClone(c.battle.allies[0].puppet??c.battle.allies[0].machine)];
 assert.match(use(c,id,extra).blocked,re);
 assert.deepEqual([c.member.mp,c.member.ultimateGauge,c.battle.allies[0].puppet??c.battle.allies[0].machine],original);
 assert.equal(c.battle.turn?.i,0);
 assert.equal(c.battle.pending,null);
}
test('人形修理の無駄打ちを拒否し、壊れた人形だけを直す',()=>{
 const id='puppeteer_A05',c=deploy('puppeteer',id,3);const a=c.battle.allies[0];
 assert.match(get(c,id).reason,/満タン/);blocked(c,id,/満タン/);assert.ok(!a.puppetRepairs);
 a.puppet.hp-=40;assert.equal(get(c,id).reason,'');use(c,id);assert.ok(a.puppet.hp===a.puppet.maxHp);assert.equal(a.puppetRepairs,1);
 a.puppet.hp-=20;a.puppet.remaining=1;blocked(c,id,/消える/);assert.equal(a.puppetRepairs,1);
});
test('防御型への空換装・人形の消滅直前の構え変更と護衛を拒否するが、即時の防護幕は使える',()=>{
 for(const id of ['puppeteer_A03','puppeteer_A04','puppeteer_A09']){
  const c=deploy('puppeteer',id,3);const a=c.battle.allies[0];
  a.puppet.stance=id==='puppeteer_A04'?'guard':'attack';a.puppet.remaining=1;
  blocked(c,id,/消える/,{target:1,element:'guard'});
 }
 const id='puppeteer_A08',c=deploy('puppeteer',id,3);const a=c.battle.allies[0];
 a.puppet.stance='guard';a.puppet.remaining=1;
 assert.equal(get(c,id).reason,'');
 use(c,id);assert.ok(c.battle.allies[1].masterEffects[id].shield>0);
 assert.equal(a.puppet,undefined);
 const same=deploy('puppeteer','puppeteer_A03',3);same.battle.allies[0].puppet.stance='guard';
 blocked(same,'puppeteer_A03',/防御型/);
});
test('糸絡みの死んだ保存先は手番を浪費しない',()=>{
 const id='puppeteer_A07',c=deploy('puppeteer',id,3);
 c.battle.enemies[1].hp=0;
 assert.match(get(c,id).targetReasons[1],/敵/);
 assert.equal(get(c,id).targetReasons[2],'');
 blocked(c,id,/敵/,{target:1});
});
test('消滅直前の護衛・改造・整備・過負荷を拒否し、燃料1からの過負荷は可能',()=>{
 for(const id of ['machinist_A03','machinist_A04','machinist_A07','machinist_A08']){
  const c=deploy('machinist',id,5);const a=c.battle.allies[0];
  a.machine.remaining=1;a.machine.fuel=1;
  assert.match(get(c,id).reason,/消える/);
  blocked(c,id,/消える/,{target:1,element:'guard'});
 }
 const id='machinist_A08',c=deploy('machinist',id,5);const a=c.battle.allies[0];
 buy(c,'machinist_A05');buy(c,'machinist_A02');a.machine.fuel=1;
 assert.equal(get(c,id).reason,'');
 use(c,id);assert.equal(a.machine.fuel,0);assert.ok(a.machine.overdrive);
 use(c,'machinist_A05');assert.equal(a.machine.fuel,1);assert.ok(a.machine.overdrive);
 use(c,'machinist_A02');assert.equal(a.machine.overdrive,undefined);
});
test('改造は未改造攻撃型・別の型を選べ、同一効果の再適用と未定義モードだけを拒否する',()=>{
 const id='machinist_A04',c=deploy('machinist',id,5);const a=c.battle.allies[0];
 assert.ok(get(c,id).elements.includes('attack'));
 blocked(c,id,/改造/,{element:'ice'});
 use(c,id,{element:'attack'});assert.equal(a.machine.modeBonus,.08);
 assert.ok(!get(c,id).elements.includes('attack'));
 blocked(c,id,/改造/,{element:'attack'});
 assert.ok(get(c,id).elements.includes('guard'));
 use(c,id,{element:'guard'});assert.equal(a.machine.modeBonus,.10);
});
test('護衛のLv別MPと整備打撃の属性は現行だけ変更する',()=>{
 const id='machinist_A03',alt='machinist_A05';
 for(const legacy of [false,true]){
  for(const rank of [1,2,3]){
   const c=deploy('machinist',id,5,legacy);
   while((c.member.skillLevels?.[id]??1)<rank)upgradeSkill(data,c.member,id);
   const mp=skillMp(data,c.member,data.skills.get(id),{battle:c.battle,actor:0});
   assert.equal(mp,legacy?9:[9,8,6][rank-1]);
  }
  const c=fixture('machinist',{recipient:'warrior',weapon:'sword',legacy,count:2});
  teach(c.member,alt,1);
  c.battle.enemies[0].immune=['slash'];c.battle.enemies[1].immune=['blunt'];
  const hp=c.battle.enemies.map(e=>e.hp);
  use(c,alt,{target:0});use(c,alt,{target:1});
  assert.equal(c.battle.enemies[0].hp<hp[0],!legacy);
  assert.equal(c.battle.enemies[1].hp<hp[1],legacy);
 }
});
test('省燃費は既存の一回消費を引き継ぎ、再読込で返還上限を超えない',()=>{
 for(const legacy of [false,true])for(const rank of [1,2,3]){
  const id='machinist_A06',c=deploy('machinist',id,5,legacy);
  buy(c,'machinist_P03',rank);
  c.battle.allies[0].machineFuelRefunded=true;
  for(let j=0;j<3;j++){
   c.battle=JSON.parse(JSON.stringify(c.battle));
   const a=c.battle.allies[0];
   a.machine.remaining=3;a.machine.fuel=2;c.member.mp=maxMp(data,c.member);
   assert.equal(use(c,id).blocked,undefined);
   const expected=!legacy&&j<rank-1;
   assert.equal(a.machine.fuel,expected?1:0);
   if(!legacy&&rank>1)assert.equal(a.machineFuelRefundCount,Math.min(rank,j+2));
   if(legacy||rank===1)assert.equal(a.machineFuelRefundCount,undefined);
  }
 }
});
