import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,teach,act,enemyActs,opportunity} from './shield-skill-fixtures.js';
import {effectiveSkill,skillMaxLevel,skillWeaponBlock,learnAndEquipSkill,learnBlock,isJobMastered,jobSkills,changeJob,equipSkill,unequipSkill} from '../js/growth.js';
import {equippedShieldType,skillEquipmentBlock} from '../js/skill-equipment.js';
import {makeGear,equipFromStorage,equipRecommended,computeStats,unequip} from '../js/character.js';
import {actionOptions,battleStats,enemyStatusChance,setPending,resolvePending} from '../js/battle.js';
import {masterBuff,masterCutBonus,passiveRules} from '../js/job-combat.js';
import {normalizeGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
const TYPES=[null,'small_shield','shield','great_shield'];
const NEW={thief_P07:[3,15,2,0],warrior_A10:[5,15,2,5],gladiator_A10:[3,18,2,6],knight_P06:[3,18,2,0],knight_A10:[3,25,3,8],paladin_P06:[3,18,2,0]};
const near=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
for(const type of TYPES)test(`装備条件・追加強化を共有：${type??'盾なし'}`,()=>{
 const c=fixture(type),{data,m}=c;
 for(const id of [...Object.keys(NEW),'knight_A03']) {
  teach(c,id);const s=effectiveSkill(data,m,data.skills.get(id));
  const allowed=s.effect.offhand_types.includes(type);
  assert.equal(!skillWeaponBlock(data,m,s),allowed,id);
  if(s.kind==='passive')assert.equal(passiveRules(data,m).some(p=>p.skill.id===id),allowed,id);
  else assert.equal(!actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id).reason,allowed,id);
 }
 for(const id of ['knight_A01','paladin_A07','spellblade_A06','hero_A02','overlord_A04']) {
  teach(c,id);let s=effectiveSkill(data,m,data.skills.get(id));assert.equal(skillWeaponBlock(data,m,s),'');
  const again=effectiveSkill(data,m,s);assert.deepEqual(again.effect,s.effect,'二重加算なし');
 }
 near(effectiveSkill(data,m,data.skills.get('knight_A01')).effect.rules.cover.cut,type==='great_shield'?.30:type==='shield'?.25:.20);
 for(const subset of [[],['small_shield'],['shield'],['great_shield'],['small_shield','shield'],['shield','great_shield'],TYPES.slice(1)]) {
  const s={effect:{offhand_types:subset,weapons:['sword']}};
  assert.equal(!skillEquipmentBlock(data,m,s),!subset.length||subset.includes(type));
  m.equip.weapon=makeGear(c.game,'dagger_t1');assert.ok(skillEquipmentBlock(data,m,s));m.equip.weapon=makeGear(c.game,'sword_t1');
 }
});
for(const [id,[max,ap,cost,mp]] of Object.entries(NEW))for(let L=1;L<=max;L++)test(`${id} Lv${L}：習得仕様と実行効果`,()=>{
 const c=fixture(),{data,m,b}=c,s=data.skills.get(id);m.equip.offhand=makeGear(c.game,s.effect.offhand_types[0]+'_t1');
 assert.deepEqual([skillMaxLevel(s),s.apToLearn,s.cost,s.mp],[max,ap,cost,mp]);
 assert.deepEqual(s.effect.levels.map(x=>x.ap),[12,20,30,45].slice(0,max-1));
 teach(c,id,L);
 if(id==='thief_P07') {
  const baseline=computeStats(data,{...m,loadout:{...m.loadout,passives:[]}}).evasion;near(battleStats(data,c.game,b,0).evasion,baseline+[.05,.07,.10][L-1]);
  b.allies[0].buffs.eva=[1,3];near(battleStats(data,c.game,b,0).evasion,.6);
 } else if(['knight_P06','paladin_P06'].includes(id)) {
  const magic=id==='paladin_P06';near(masterCutBonus(data,c.game,b,0,magic),[.08,.10,.12][L-1]);near(masterCutBonus(data,c.game,b,0,!magic),0);
  const raw=fixture(s.effect.offhand_types[0]), reduced=enemyActs(c,{magic})[0], normal=enemyActs(raw,{magic})[0];near(reduced/normal,1-[.08,.10,.12][L-1],.01);
 } else {
  const before=c.enemy.hp;act(c,id);
  if(id==='warrior_A10'){assert.ok(c.enemy.hp<before);near(masterBuff(data,c.game,b,0,'cut'),.15);assert.equal(b.allies[0].masterEffects[id].expire,'start');}
  if(id==='gladiator_A10'){near(b.allies[0].masterCounter.m,[.65,.80,.95][L-1]);near(b.allies[0].masterCounter.cut,.4);assert.equal(b.allies[0].masterCounter.target,undefined);}
  if(id==='knight_A10')for(let t=0;t<6;t++)near(masterBuff(data,c.game,b,t,'pcut'),[.15,.20,.25][L-1]);
 }
});
for(let L=1;L<=5;L++)test(`盾打ちLv${L}：DEFのみ、単発打撃、MP・成長・スタン`,()=>{
 const a=fixture(),z=fixture();for(const c of [a,z])teach(c,'knight_A03',L);
 z.m.equip.weapon=makeGear(z.game,'gun_t12',{enh:10});
 z.ally.buffs.str=[1,3];z.ally.buffs.mag=[1,3];
 act(a,'knight_A03');act(z,'knight_A03');assert.equal(a.enemy.hp,z.enemy.hp,'主武器とSTR/MAGの影響なし');
 const e=effectiveSkill(a.data,a.m,a.data.skills.get('knight_A03')).effect;
 near(e.m,.75+.1*(L-1));near(e.st[1],.25+.05*(L-1));
 const expected=Math.round(battleStats(a.data,a.game,a.b,0).def*e.m*100/140);
 assert.equal(1e7-a.enemy.hp,expected);assert.deepEqual(e.hits,[1]);assert.equal(e.element,'blunt');assert.equal(e.base,'def');
 assert.equal(enemyStatusChance(a.data,{statusAffinity:{stun:'×'}},1,'stun',e.st[1],true),0);
 near(enemyStatusChance(a.data,{boss:true},1,'stun',e.st[1],true),e.st[1]*.45);
 const boosted=fixture();teach(boosted,'knight_A03',L);boosted.ally.buffs.def=[1,3];act(boosted,'knight_A03');assert.ok(boosted.enemy.hp<a.enemy.hp);
});
for(const type of TYPES)for(let L=1;L<=3;L++)test(`既存支援4種 Lv${L} ${type??'なし'}：基礎・盾強化`,()=>{
 const c=fixture(type);
 for(const id of ['hero_A02','overlord_A04']){teach(c,id,L);act(c,id,1);near(c.ally.masterCover.cut,[.10,.15,.20][L-1]+(['shield','great_shield'].includes(type)?.05:0));}
 teach(c,'spellblade_A06',L);c.ally.weaponEnchant={element:'fire',remaining:3};act(c,'spellblade_A06');near(c.ally.masterEffects.spellblade_A06.enchantGuard.rate,[.10,.15,.20][L-1]+(type?.05:0));
 c.ally.weaponEnchant.element='water';assert.equal(c.ally.masterEffects.spellblade_A06.enchantGuard.element,'fire');
 teach(c,'paladin_A07',L);c.ally.masterEffects.blessing={blessing:true,source:0,shield:100,remaining:3};act(c,'paladin_A07');
 near(masterBuff(c.data,c.game,c.b,1,'cut'),type?.20:.15);assert.equal(c.b.allies[1].masterEffects.paladin_A07.remaining,L);assert.equal(c.ally.masterEffects.blessing,undefined);
});
test('護衛の盾強化と万軍の守護の共有回数枠',()=>{
 const c=fixture('great_shield');teach(c,'knight_A01');teach(c,'knight_U01');c.m.ultimateGauge=100;act(c,'knight_U01');act(c,'knight_A01',1);
 const hp=c.game.party[1].hp;enemyActs(c,{target:1});assert.equal(c.game.party[1].hp,hp);near(c.ally.masterCover.cut,.3);
 enemyActs(c,{target:1});assert.equal(c.game.party[1].hp,hp);
 enemyActs(c,{target:1});assert.ok(c.game.party[1].hp<hp);
});
test('攻守一体：ミスでも付与、魔法1行動で消費、回避時保持、開始失効、不正解補正',()=>{
 const c=fixture();teach(c,'warrior_A10');c.enemy.evasion=1;act(c,'warrior_A10');assert.equal(c.enemy.hp,1e7);near(masterBuff(c.data,c.game,c.b,0,'cut'),.15);
 const raw=fixture(), normal=enemyActs(raw,{magic:true})[0];const received=enemyActs(c,{magic:true})[0];near(received/normal,.85,.01);assert.equal(c.ally.masterEffects.warrior_A10,undefined);
 act(c,'warrior_A10');opportunity(c);assert.equal(c.ally.masterEffects.warrior_A10,undefined);
 const w=fixture();teach(w,'warrior_A10');const {cm}=act(w,'warrior_A10',0,0,false);near(masterBuff(w.data,w.game,w.b,0,'cut'),.15*cm);
});
test('盾返し：攻撃1行動の軽減・反撃1回・魔法無反応・準備上書き・開始失効',()=>{
 const c=fixture(),raw=fixture();teach(c,'gladiator_A10',3);act(c,'gladiator_A10');
 const normal=enemyActs(raw,{})[0],received=enemyActs(c,{})[0];near(received/normal,.6,.01);assert.equal(c.ally.counterCount,1);assert.equal(c.ally.masterCounter,undefined);assert.ok(c.enemy.hp<1e7);
 act(c,'gladiator_A10');enemyActs(c,{magic:true});assert.ok(c.ally.masterCounter);assert.equal(c.ally.counterCount,1);
 teach(c,'knight_A04');act(c,'knight_A04');assert.equal(c.ally.masterCounter.skillId,'knight_A04');act(c,'gladiator_A10');assert.equal(c.ally.masterCounter.skillId,'gladiator_A10');opportunity(c);assert.equal(c.ally.masterCounter,undefined);
});
for(const status of ['sleep','stun','freeze','petrify','paralysis','confusion','charm'])test(`盾返しは${status}で反撃しない`,()=>{
 const c=fixture();teach(c,'gladiator_A10');act(c,'gladiator_A10');c.ally.statuses[status]={turns:3,n:1};enemyActs(c);assert.equal(c.enemy.hp,1e7);
});
test('城塞：全体物理・対象別失効・重複不可・弱い上書き不可・万軍との70%上限',()=>{
 const c=fixture('great_shield'),raw=fixture('great_shield');teach(c,'knight_A10',3);act(c,'knight_A10');
 c.game.party[1].equip.weapon=makeGear(c.game,'sword_t1');c.game.party[1].equip.offhand=makeGear(c.game,'great_shield_t1');teach(c,'knight_A10',1,1);act(c,'knight_A10',0,1);near(masterBuff(c.data,c.game,c.b,2,'pcut'),.25);
 raw.game.party[1].equip=structuredClone(c.game.party[1].equip);
 const reduced=enemyActs(c,{sweep:true}),normal=enemyActs(raw,{sweep:true});for(let t=0;t<5;t++)near(reduced[t]/normal[t],t===1?1:.75,.03);
 // Target 5 took its next opportunity, but expiration occurs at its end, not start.
 near(masterBuff(c.data,c.game,c.b,5,'pcut'),.25);act(c,null,0,5);near(masterBuff(c.data,c.game,c.b,5,'pcut'),0);near(masterBuff(c.data,c.game,c.b,2,'pcut'),.25);
 const cap=fixture('great_shield'),base=fixture('great_shield');teach(cap,'knight_A10',3);teach(cap,'knight_P06',3);teach(cap,'knight_U01');cap.m.ultimateGauge=100;act(cap,'knight_U01');act(cap,'knight_A10');cap.ally.buffs.cut=[1,3];
 near(enemyActs(cap)[0]/enemyActs(base)[0],.3,.01);
});
test('盾なしの無効操作は出題前に拒否、回答経路でもMP・資源・行動を消費しない',()=>{
 const c=fixture(null);teach(c,'warrior_A10');const option=actionOptions(c.data,c.game,c.b,0).skills[0];assert.match(option.reason,/盾/);
 c.b.turn={side:'ally',i:0,bleedProcessed:false};setPending(c.b,{type:'skill',skillId:'warrior_A10',target:0},{});
 const before=structuredClone(c);const result=resolvePending(c.data,c.game,c.b,false);assert.match(result.blocked,/盾/);
 assert.deepEqual(c.m,before.m);assert.deepEqual(c.ally,before.ally);assert.deepEqual(c.b.turn,before.b.turn);assert.equal(c.b.rng,before.b.rng);assert.equal(c.b.actionClock,before.b.actionClock);
});
test('習得・自動セット・容量不足・転職・解除・装備変更・ロードで保持し再有効化',()=>{
 const c=fixture(null,'warrior'),{data,game,m}=c;m.ap=999;m.visitedJobs.push('knight');
 assert.match(learnAndEquipSkill(data,m,'warrior_A10'),/自動でセット/);assert.ok(m.loadout.actions.includes('warrior_A10'));
 m.loadout.actions=['warrior_A01','warrior_A02','warrior_A03','warrior_A04','warrior_A05'];m.learned.push(...m.loadout.actions);
 assert.match(learnAndEquipSkill(data,m,'knight_A10'),/自動セットできません/);assert.ok(m.learned.includes('knight_A10'));
 m.loadout.actions=['warrior_A10'];changeJob(data,game,0,'knight');assert.ok(m.loadout.actions.includes('warrior_A10'));
 m.equip.offhand=makeGear(game,'shield_t1');assert.equal(skillWeaponBlock(data,m,data.skills.get('warrior_A10')),'');
 const gear=makeGear(game,'greatsword_t1');game.storage.gear.push(gear);equipFromStorage(data,game,m,'weapon',gear.uid);assert.equal(m.equip.offhand,null);assert.ok(m.loadout.actions.includes('warrior_A10'));
 normalizeGame(data,game);const session=new GameSession(new MemoryStorage());session.startNew(game);const restored=JSON.parse(JSON.stringify(game));normalizeGame(data,restored);assert.ok(restored.party[0].loadout.actions.includes('warrior_A10'));
 m.equip.weapon=makeGear(game,'sword_t1');m.equip.offhand=makeGear(game,'shield_t1');assert.equal(skillWeaponBlock(data,m,data.skills.get('warrior_A10')),'');
 unequipSkill(data,game,m,'warrior_A10');assert.ok(!m.loadout.actions.includes('warrior_A10'));equipSkill(data,m,'warrior_A10');
});
test('既存マスターと奥義条件を変えず、追加盾技能の習得で基準を短縮しない',()=>{
 const c=fixture(),{data,m}=c;
 for(const job of ['warrior','thief','knight','paladin','gladiator']){m.learned=jobSkills(data,job).filter(s=>!s.effect.optional_mastery).map(s=>s.id);assert.ok(isJobMastered(data,m,job));}
 const old=jobSkills(data,'warrior').filter(s=>!s.isFinal&&!s.effect.optional_mastery);m.learned=old.slice(0,9).map(s=>s.id);m.learned.push('warrior_A10');m.visitedJobs.push('warrior');m.ap=999;
 assert.match(learnBlock(data,m,data.skills.get('warrior_U01')),/9\/10/);
 m.learned.push(old[9].id);assert.equal(learnBlock(data,m,data.skills.get('warrior_U01')),'');
});
test('おすすめは有効な盾必須・パッシブを維持し、固定枠と二刀流を尊重する',()=>{
 for(const [type,id] of [['small_shield','thief_P07'],['shield','warrior_A10'],['great_shield','knight_P06']]){
 const c=fixture(type);teach(c,id);teach(c,'sword_saint_P06');for(const id of ['greatsword_t12','sword_t12','small_shield_t12','shield_t12','great_shield_t12'])c.game.storage.gear.push(makeGear(c.game,id));
 const uid=c.m.equip.offhand.uid;c.m.equipmentLocks={offhand:true};equipRecommended(c.data,c.game,c.m);assert.equal(c.m.equip.offhand.uid,uid);assert.equal(skillWeaponBlock(c.data,c.m,c.data.skills.get(id)),'');
 c.m.equipmentLocks={};equipRecommended(c.data,c.game,c.m);assert.equal(equippedShieldType(c.data,c.m),type);
 }
});

test('防御効果は魔法/物理の別・DOT・HP支払いを区別し、戦闘不能なら反撃しない',()=>{
 const a=fixture('great_shield'),z=fixture('great_shield');teach(a,'knight_P06',3);teach(a,'paladin_P06',3);teach(a,'knight_A10',3);act(a,'knight_A10');
 for(const c of [a,z]){c.ally.statuses.poison={turns:3,n:1};c.m.hp=1000;}
 opportunity(a);opportunity(z);assert.equal(a.m.hp,z.m.hp,'毒は盾軽減の対象外');
 for(const c of [a,z]){teach(c,'dark_knight_A01');c.m.mp=999;c.enemy.hp=1e7;}
 const ha=a.m.hp,hz=z.m.hp;act(a,'dark_knight_A01');act(z,'dark_knight_A01');assert.equal(ha-a.m.hp,hz-z.m.hp,'HP支払いも対象外');
 const dead=fixture();teach(dead,'gladiator_A10');act(dead,'gladiator_A10');dead.m.hp=1;enemyActs(dead,{power:999999});assert.equal(dead.m.hp,0);assert.equal(dead.enemy.hp,1e7);
 const mag=fixture('great_shield'),base=fixture('great_shield');teach(mag,'knight_A10',3);act(mag,'knight_A10');assert.equal(enemyActs(mag,{magic:true})[0],enemyActs(base,{magic:true})[0]);
});
test('城塞は同Lv再使用でも1枠、他人の弱い効果では期間延長しない',()=>{
 const c=fixture('great_shield');for(let i=0;i<3;i++){const m=c.game.party[i];m.equip.weapon=makeGear(c.game,'sword_t1');m.equip.offhand=makeGear(c.game,'great_shield_t1');teach(c,'knight_A10',i===2?1:3,i);}
 act(c,'knight_A10');act(c,'knight_A10',0,1);const old=structuredClone(c.b.allies[3].masterEffects.knight_A10);act(c,'knight_A10',0,2);
 assert.deepEqual(c.b.allies[3].masterEffects.knight_A10,old);near(masterBuff(c.data,c.game,c.b,3,'pcut'),.25);
});
