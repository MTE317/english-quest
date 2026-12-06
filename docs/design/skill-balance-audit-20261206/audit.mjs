// Read-only audit: all writes are isolated to this design directory.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {loadData} from '../../../sim/balance.mjs';
import {GAME_FILES} from '../../../game/js/gamedata.js';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {makeGear,maxHp,maxMp} from '../../../game/js/character.js';
import {effectiveSkill,skillMaxLevel,equipBlock} from '../../../game/js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending,actionOptions,targetKind,skillMp,battleStats,enemyStatusChance} from '../../../game/js/battle.js';
import {masterBuff,masterCutBonus} from '../../../game/js/job-combat.js';

const here=fileURLToPath(new URL('.',import.meta.url)),root=resolve(here,'../../..'),out=resolve(here,'results');
mkdirSync(out,{recursive:true});
const data=loadData({worldLayout:'map5'});
const proposal=JSON.parse(readFileSync(resolve(here,'../dex-job-rebalance/proposal.json'),'utf8'));
const csv=(name,rs)=>{assert(rs.length);const keys=Object.keys(rs[0]),cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';writeFileSync(resolve(out,name),[keys,...rs.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(',')).join('\n')+'\n');};
const json=(name,x)=>writeFileSync(resolve(out,name),JSON.stringify(x,null,2)+'\n');
const round=x=>Math.round(x*1e4)/1e4;
function walk(dir){return readdirSync(resolve(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+'/'+e.name):[dir+'/'+e.name]);}
const paths=[...new Set([...Object.values(GAME_FILES).map(f=>'data/'+f),...walk('game/js').filter(f=>f.endsWith('.js')),'sim/balance.mjs','sim/party-fixtures.mjs','sim/build-catalog.json','docs/design/dex-job-rebalance/skill-review.md','docs/design/dex-job-rebalance/proposal.json','docs/design/equipment-balance-20261206/proposal.json'])].sort();
const manifest=Object.fromEntries(paths.map(f=>[f,createHash('sha256').update(readFileSync(resolve(root,f))).digest('hex')]));
const manifestPath=resolve(here,'source-manifest.json');
if(process.argv.includes('--record-sources'))writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
else assert.deepEqual(manifest,JSON.parse(readFileSync(manifestPath,'utf8')),'Reviewed source baseline changed');

function setup({job='sage',lv=50,kind='tome',star=Math.min(10,Math.ceil(lv/10)),count=1,def=100,shield=null,enh=0,rarity='common',seed=11}={}){
 const d=structuredClone(data);d.balance.battle_formulas={...d.balance.battle_formulas,ally_rand:[1,1],enemy_rand:[1,1],crit_cap:0};
 const specs=defaultPartySpecs(d);specs[0].job=job;const game=createNewGame(d,specs);
 for(const m of game.party){m.lv=lv;m.loadout={actions:[],passives:[],ultimate:null};m.learned=[];m.skillLevels={};m.common=[];m.mastery={};m.ultimateGauge=100;
  for(const slot of Object.keys(m.equip))m.equip[slot]=null;
  m.equip.weapon=makeGear(game,kind+'_t'+star,{enh,rarity});
  for(const slot of ['head','body','arm']){const e=[...d.equipment.values()].find(e=>e.slot===slot&&e.star===star&&e.armorWeight===d.jobsById.get(m.job).startArmorWeight&&!e.recipeId&&!e.unique);assert(e);m.equip[slot]=makeGear(game,e.id,{enh,rarity});}
  if(shield)m.equip.offhand=makeGear(game,shield+'_t'+star,{enh,rarity});
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }
 const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(d,'goblin'),{hp:1e8,maxHp:1e8,def,res:def,spd:1,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],skillProfile:null,tactics:null,statusAffinity:{}}));
 const b=createBattle(d,game,{enemies,seed});b.round=1;
 return {data:d,game,b,m:game.party[0]};
}
function teach(c,id,actor=0,level=null){
 const m=c.game.party[actor],s=c.data.skills.get(id);assert(s,id);
 m.learned=[...new Set([...m.learned,id])];m.skillLevels[id]=level??skillMaxLevel(s);
 if(s.isFinal)m.loadout.ultimate=null;
 if(![...m.loadout.actions,...m.loadout.passives].includes(id)){assert.equal(equipBlock(c.data,m,s),'',id+' legal capacity');if(s.isFinal)m.loadout.ultimate=id;else m.loadout[s.kind==='passive'?'passives':'actions'].push(id);}
}
function act(c,id,{actor=0,target=0,correct=true,...extra}={}){
 c.b.turn={side:'ally',i:actor,bleedProcessed:true};c.b.queue=c.game.party.flatMap((m,i)=>i!==actor&&m.hp>0?[{side:'ally',i}]:[]);
 setPending(c.b,id?{type:'skill',skillId:id,target,...extra}:{type:'attack',target},{});
 const before=c.b.enemies.reduce((s,e)=>s+e.hp,0),mp=c.game.party[actor].mp;
 const result=resolvePending(c.data,c.game,c.b,correct);assert(!result.blocked,result.blocked);
 return {damage:before-c.b.enemies.reduce((s,e)=>s+e.hp,0),mp_spent:mp-c.game.party[actor].mp,gauge:c.game.party[actor].ultimateGauge};
}

// Every skill, every level: dynamic dispatch is recorded, never treated as m=0 damage.
const inventory=[],maxRows=[];
for(const s of data.skills.values())for(let level=1;level<=skillMaxLevel(s);level++){
 const m={learned:[s.id],skillLevels:{[s.id]:level},equip:{},loadout:{actions:[],passives:[]}};
 const e=effectiveSkill(data,m,s),fx=e.effect,ru=fx.rules??{};
 const dispatched=['legendary','legendary_final','trio','civic','nature','mystic'].filter(k=>ru[k]);
 const flags=[];
 if(s.isFinal)flags.push('ultimate-economy');
 if(s.kind==='party_buff'||fx.tgt==='all'||/全体|全員/.test(fx.target??''))flags.push('multi-target');
 if(fx.mod)flags.push('stat-or-effect-passive');
 if(dispatched.length||Object.keys(ru).length)flags.push('conditional-runtime');
 if(fx.offhand_types?.length||fx.shield_bonus)flags.push('shield');
 if(/回復|還元|節約/.test(fx.description??''))flags.push('resource-or-heal');
 const row={id:s.id,job:s.job,name:s.name,level,max_level:skillMaxLevel(s),kind:s.kind,ultimate:s.isFinal,cost:s.cost,base_mp:e.mp,base:fx.base??'',direct_multiplier:typeof fx.m==='number'?round(fx.m*(fx.hits??[1]).reduce((a,b)=>a+b,0)):'',target:fx.target??fx.tgt??'',weapons:(fx.weapons??[]).join('|'),shields:(fx.offhand_types??[]).join('|'),dispatch:dispatched.join('|'),flags:flags.join('|'),description:fx.description??fx.short_description??'',rules_json:JSON.stringify(ru),mod_json:JSON.stringify(fx.mod??{})};
 inventory.push(row);if(level===skillMaxLevel(s))maxRows.push(row);
}
assert.equal(maxRows.length,764);csv('all-skill-levels.csv',inventory);
const dominance=[];
const pure=maxRows.filter(r=>r.kind==='passive'&&r.mod_json!=='{}'&&r.rules_json==='{}'&&!r.weapons&&!r.shields);
for(const a of pure)for(const b of pure)if(a.id!==b.id&&a.cost<=b.cost){
 const am=JSON.parse(a.mod_json),bm=JSON.parse(b.mod_json),keys=[...new Set([...Object.keys(am),...Object.keys(bm)])];
 if(keys.every(k=>typeof(am[k]??0)==='number'&&typeof(bm[k]??0)==='number'&&(am[k]??0)>=(bm[k]??0))&&keys.some(k=>(am[k]??0)>(bm[k]??0)))dominance.push({better:a.id,better_name:a.name,worse:b.id,worse_name:b.name,cost:a.cost,better_mod:a.mod_json,worse_mod:b.mod_json,scope:'max-level numerical dominance; acquisition AP and timing separate'});
}
csv('passive-dominance.csv',dominance);

// Paired current-engine executions: identical actor, gear, target and RNG.
const ultRows=[];
for(const lv of [1,25,50,99])for(const df of [0,100,300])for(const count of [1,3,6])for(const spec of [
 {id:'black_mage_U01',job:'sage',kind:'tome'}, {id:'sage_U01',job:'sage',kind:'tome'},
 {id:'warrior_U01',job:'sword_saint',kind:'katana'}, {id:'sword_saint_U01',job:'sword_saint',kind:'katana'},
 {id:'black_mage_U01',job:'sage',kind:'tome',patch:{m:2.2},variant:'candidate_2.2'},
 {id:'warrior_U01',job:'sword_saint',kind:'katana',patch:{m:3.2,defign:.2},variant:'candidate_3.2_pierce20'},
]){
 const c=setup({lv,def:df,count,...spec});teach(c,spec.id);
 if(spec.patch)Object.assign(c.data.skills.get(spec.id).effect,spec.patch);
 c.b.allies[0].sageMemory={element:'ice',level:1};c.b.allies[0].swordChainStage=3;c.b.allies[0].swordChainId='sword_saint_A01';
 const result=act(c,spec.id,{element:'fire'});assert(result.damage>0);assert.equal(result.gauge,0);
 ultRows.push({skill:spec.id,name:data.skills.get(spec.id).name,variant:spec.variant??'current',actor:spec.job,lv,star:Math.min(10,Math.ceil(lv/10)),def:df,enemies:count,...result});
}
csv('ultimate-pairs.csv',ultRows);

// Shield bash versus STR attacks; includes setup action in a four-action budget.
const shieldRows=[];
for(const lv of [1,10,25,50,75,99])for(const high of [false,true])for(const buffed of [false,true])for(const twoHandPower of [1,1.6]){
 const eq={lv,enh:high?10:0,rarity:high?'origin':'common'};
 const k=setup({...eq,job:'knight',kind:'sword',shield:'great_shield'});teach(k,'knight_A03');teach(k,'knight_A05');teach(k,'knight_P02');
 const w=setup({...eq,job:'warrior',kind:'greatsword'});teach(w,'warrior_A01');teach(w,'warrior_A08');teach(w,'warrior_P02');
 w.data.weaponTypes.get('greatsword').powerMul*=twoHandPower;
 const kmp=k.m.mp,wmp=w.m.mp;
 if(buffed){act(k,'knight_A05');act(w,'warrior_A08');}
 const shots=buffed?3:4;let kd=0,wd=0;
 for(let i=0;i<shots;i++){kd+=act(k,'knight_A03').damage;wd+=act(w,'warrior_A01').damage;}
 shieldRows.push({lv,scenario:high?'origin+10':'common+0',buffed,twoHandPower,actions:4,knight_damage:kd,warrior_damage:wd,ratio:round(kd/wd),knight_mp_used:kmp-k.m.mp,warrior_mp_used:wmp-w.m.mp,knight_def:battleStats(k.data,k.game,k.b,0).def,warrior_str:battleStats(w.data,w.game,w.b,0).str,stun_normal:enemyStatusChance(k.data,{boss:false},1,'stun',.45,true),stun_boss:enemyStatusChance(k.data,{boss:true},1,'stun',.45,true)});
}
csv('shield-bash.csv',shieldRows);

// Ultimate rotation: no enemy hits, full starting gauge, fixed ally order, all answers correct.
// Control opportunity order; duration progresses through the real resolvePending implementation.
const rotation=[];
for(const users of [1,2,3])for(const id of ['knight_U01','bard_U01']){
 const c=setup({job:'knight',kind:'sword'});for(let i=0;i<users;i++)teach(c,id,i);
 for(let roundNo=1;roundNo<=30;roundNo++){
  c.b.round=roundNo;let casts=0;
  for(let i=0;i<6;i++){
   const due=(roundNo-1)%(id==='knight_U01'?2:3)===0;
   const scheduled=Math.floor((roundNo-1)/(id==='knight_U01'?2:3))%users;
   const cast=i===scheduled&&due&&c.game.party[i].ultimateGauge>=100;
   act(c,cast?id:null,{actor:i});casts+=Number(cast);
   // Sample after each ally action, not only after refreshing the buff.
   rotation.push({skill:id,users,round:roundNo,after_actor:i,cast,cut:round(masterBuff(c.data,c.game,c.b,5,'cut')),damage_bonus:round(masterBuff(c.data,c.game,c.b,5,'dmg')),target_turns:c.b.allies[5].masterEffects?.[id]?.remaining??0,gauges:c.game.party.slice(0,users).map(m=>m.ultimateGauge).join('|')});
  }
 }
}
csv('ultimate-rotation.csv',rotation);

// Cap/repeat checks using real effect application, legal loadouts.
const caps=[];
for(const pct of [0,50]){
 const c=setup({job:'knight',kind:'sword',shield:'great_shield'});
 c.m.equip.weapon.affixes={PARTY_BUFF_POWER:pct};
 teach(c,'knight_U01');teach(c,'knight_A10');teach(c,'knight_P06');
 act(c,'knight_U01');act(c,'knight_A10');
 const cut=masterBuff(c.data,c.game,c.b,0,'cut')+masterBuff(c.data,c.game,c.b,0,'pcut')+masterCutBonus(c.data,c.game,c.b,0,false);
 act(c,'knight_A10');const again=masterBuff(c.data,c.game,c.b,1,'pcut');
 caps.push({party_buff_affix:pct,raw_cut:round(cut),effective_cut:Math.min(.7,round(cut)),castle_after_repeat:round(again),castle_keys:Object.keys(c.b.allies[1].masterEffects).filter(k=>k==='knight_A10').length});assert.equal(caps.at(-1).castle_keys,1);
}
csv('defense-caps.csv',caps);

// DEX design-only marginal buffs. Does not run a fictional DEX runtime.
const dexRows=[];
for(const [kind,weights] of Object.entries(proposal.weapon_weights))for(const group of ['STR-only12','DEX-only12','STR+DEX12']){
 const stats={str:346,dex:261,mag:261};
 const base=Object.entries(weights).reduce((n,[s,w])=>n+stats[s]*w,0);
 const added=Object.entries(weights).reduce((n,[s,w])=>n+stats[s]*w*((s==='str'&&group!=='DEX-only12')||(s==='dex'&&group!=='STR-only12')?.12:0),0);
 dexRows.push({weapon:kind,passive:group,capacity:2,base_contribution:round(base),added:round(added),contribution_increase_pct:round(100*added/base)});
}
csv('dex-passive-marginals.csv',dexRows);

// Broad screening: every active at max skill level in one neutral Lv50 state.
// Missing setup/resources are explicitly blocked, not classified as weak skills.
const activeRows=[];
for(const s of data.skills.values())if(s.kind!=='passive'){
 const allowed=s.effect.weapons?.filter(k=>data.weaponTypes.has(k));
 const kind=s.id==='gladiator_A10'?'sword':allowed?.[0]??data.jobsById.get(s.job)?.startWeapon??'sword';
 const c=setup({job:s.job,kind,count:3,shield:s.effect.offhand_types?.[0]??(s.id==='gladiator_A10'?'small_shield':null)});teach(c,s.id);
 for(const m of c.game.party){m.hp=Math.floor(maxHp(c.data,m)*.5);m.mp=maxMp(c.data,m);}
 c.game.party[5].hp=0;
 const options=actionOptions(c.data,c.game,c.b,0),entry=s.isFinal?options.ultimate:options.skills.find(e=>e.skill.id===s.id);
 const e=effectiveSkill(c.data,c.m,s),a={target:0};
 const t=targetKind(c.data,{type:'skill',skillId:s.id},c.m);
 if(t==='ally')a.target=1;if(t==='ko_ally')a.target=5;if(t==='ko_allies')a.targets=[5];
 if(e.effect.select_targets)a.targets=[0,1];
 const elements=entry?.elements??e.effect.rules?.choose_element??e.effect.rules?.choose_mode;
 if(elements?.length)a.element=elements[0];
 if(e.effect.rules?.proxy_attack){a.sourceTarget=1;a.secondaryTarget=0;}
 if(e.effect.rules?.order?.enemy)a.secondaryTarget=0;
 if(e.effect.rules?.orders_party)a.targets=c.game.party.flatMap((m,i)=>m.hp>0?[i]:[]).slice(0,e.effect.rules.orders_party.count);
 if(e.effect.rules?.decoy_ultimate)a.secondaryTarget=1;
 if(entry?.reason){activeRows.push({id:s.id,name:s.name,job:s.job,kind:s.kind,ultimate:s.isFinal,status:'blocked-condition',reason:entry.reason,damage:'',mp_spent:'',resource_state:'no preparation; half HP; 1 KO; full MP/gauge'});continue;}
 const start=c.b.log.length;let result,status='executed',reason='';
 try{result=act(c,s.id,a);const recent=c.b.log.slice(start).join(' / ');if(/使えなかった|選んで|選択して/.test(recent)){status='blocked-action-input';reason=recent;}}
 catch(error){status='probe-error';reason=String(error.message);}
 activeRows.push({id:s.id,name:s.name,job:s.job,kind:s.kind,ultimate:s.isFinal,status,reason,damage:result?.damage??'',mp_spent:result?.mp_spent??'',resource_state:'no preparation; half HP; 1 KO; full MP/gauge'});
}
assert(!activeRows.some(r=>r.status==='probe-error'||r.status==='blocked-action-input'),'Unresolved probe input');
csv('active-screen.csv',activeRows);

const resourceRows=[];
for(const id of ['sage_A06','sword_saint_A06'])for(const lv of [1,10,25,50,75,99])for(const mpSave of [0,50]){
 const c=setup({job:id==='sage_A06'?'sage':'sword_saint',kind:id==='sage_A06'?'tome':'katana',lv});teach(c,id);
 c.m.equip.weapon.affixes={MP_SAVE:mpSave};c.m.mp=Math.floor(maxMp(c.data,c.m)/2);
 const skill=effectiveSkill(c.data,c.m,c.data.skills.get(id)),cost=skillMp(c.data,c.m,skill,{battle:c.b,actor:0});
 const res=act(c,id);
 c.m.mp=Math.floor(maxMp(c.data,c.m)/2);const normal=act(c,null);
 resourceRows.push({skill:id,lv,mp_save:mpSave,paid:cost,net_mp_gain:-res.mp_spent,normal_correct_recovery:-normal.mp_spent});
 if(id==='sage_A06')assert(res.mp_spent>=0,'no infinite refund');
}
csv('resource-probes.csv',resourceRows);

json('summary.json',{baseline_commit:'9932409b54324d2717b03c7dfe8898b61cfa8632',skills:maxRows.length,job_skills:maxRows.filter(r=>r.job!=='common').length,levels:inventory.length,passives:maxRows.filter(r=>r.kind==='passive').length,ultimate_pair_cases:ultRows.length,shield_cases:shieldRows.length,rotation_samples:rotation.length,dominance_pairs:dominance.length,active_screen:activeRows.length,active_statuses:Object.fromEntries([...new Set(activeRows.map(r=>r.status))].map(s=>[s,activeRows.filter(r=>r.status===s).length])),source_files:paths.length});
console.log(JSON.stringify({skills:maxRows.length,levels:inventory.length,ultimate_cases:ultRows.length,shield_cases:shieldRows.length,rotation_samples:rotation.length,dominance_pairs:dominance.length}));
