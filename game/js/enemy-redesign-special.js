// STEP6: serializable encounter-local special actions. Never recycle enemy indices:
// pending target, tactical references, and stone hit identity outlive a transformation.
const active = e => !!e && e.hp > 0 && !e.redesignRetired && !e.statuses?.petrify;
const occupied = e => !!e && e.hp > 0 && !e.redesignRetired;
const blocked = e => !active(e) || ['sleep','freeze','stun','paralysis','confusion','charm','fear'].some(k=>e.statuses?.[k]);
const canUse = (e, magic) => !blocked(e) && !(magic ? e.statuses?.silence : e.statuses?.seal);
// The engine has already rolled paralysis/confusion for this exact actor
// opportunity before requesting a special choice. Do not turn that one roll
// into an independent guaranteed block. A paired partner has not rolled an
// opportunity here, so its deterministic availability is checked separately.
const ownBlocked=e=>!active(e)||['sleep','freeze','stun','charm','fear'].some(k=>e.statuses?.[k]);
const canUseOwn=(e,magic)=>!ownBlocked(e)&&!(magic?e.statuses?.silence:e.statuses?.seal);
const clone = x => structuredClone(x);
const pct = (n,p) => Math.floor(n*p/100);
const basic = (id,name,element,power,magic,targets=1) => ({id,name,element,power,magic,type:magic?'magic':'physical',kind:'attack',targets,basic:true,weight:100,mp:0,cooldown:0});
const profile = skills => ({version:2, skills});
const weak = (...elements) => ({weak:elements,strongWeak:[],resist:[],immune:[]});

// EIDs and owner IDs are deliberately both required; no leakage across placements.
const shared = {
 E050:['map5_foundry_bastion',40], E086:['map10_vilmi',40],
 E045:['map4_canopy_caeloth',45], E047:['map4_den_ryuzan',40],
 E048:['map4_bounty_kaized',40], E061:['map5_null_azravel',50],
 E072:['map7_velgaza',40], E084:['map9_aqueris',40],
 E067:['map6_rivel',50], E112:['map14_lumiard',40],
 E096:['map11_meltina',50], E097:['map11_centra',50],
 E103:['map12_aerion',40], E120:['map15_verdona',40],
 E121:['map15_ignelard',40], E130:['map17_fernard',40],
};
const gauges = { E132:['map17_arcelion',60], E137:['map18_zolmadia',60], E145:['map20_elnagis',60] };
const splits = {
 E087:['map10_glichet',40,[['飛沫晶','ice',.58,true,2],['槍柱','ice',1,true,1]],'thunder',true],
 E073:['map7_molzea',40,[['槌核','water',1.05,false,1],['波核','water',.60,false,2]],'thunder',false],
};
const summon = {
 E070:['map7_tirne',70,true,[['眠りの花房',8,'pierce','sleep']]],
 E059:['map5_core_lumegis',65,true,[['避雷針',10,'thunder','rod']]],
 E090:['map10_elphine',65,true,[['王樹のつぼみ',8,'pierce','bless']]],
 E119:['map15_axion',60,true,[['外部電源',10,'water','battery']]],
 E075:['map7_micolard',60,true,[['王冠の菌糸',8,'fire','shield']]],
 E114:['map14_garone',60,false,[['護衛石版',12,'earth','cover']]],
 E133:['map18_rigva',65,false,[['亡兵',12,'light','soldier']]],
 E131:['map17_ilmera',60,true,[['支え根',10,'fire','root']]],
 E144:['map20_ornesia',60,true,[['放電環',7,'earth','ring'],['観測眼',7,'slash','eye']]],
};
const predation = {
 E095:['map11_gloria',['養分の芽',10,'fire','food'],['map11_verdi','map11_granne']],
 E142:['map20_xenova',['小星',8,'light','food'],['map20_grasel','map20_nexa']]
};
const reflectPlacements = {
 E047:{reflect:['thunder'],front:true}, E048:{absorb:['fire'],front:true},
 E064:{reflect:['ice']}, E067:{reflect:['ice'],front:true}, E079:{absorb:['earth']},
 E084:{reflect:['water','ice'],front:true}, E088:{stance:{2:{reflect:['dark']}}},
 E097:{absorb:['water'],later:{absorb:['fire']}}, E103:{reflect:['wind'],front:true},
 E108:{reflect:['thunder']}, E112:{reflect:['light','blunt'],front:true},
 E121:{reflect:['fire'],front:true}, E126:{reflect:['thunder'],breakBy:'dark'},
 E127:{stance:{2:{magic:false},4:{magic:true}}}, E130:{reflect:['ice'],front:true},
 E132:{absorb:['light'],front:true}, E136:{r2:true,magic:true}, E140:{r2:true,magic:false,notBound:true},
};
const ordinaryReflect = {
 map13_merx:{reflect:['thunder']},map15_grana:{absorb:['water']},map8_orvan:{reflect:['light']},
 map14_palma:{reflect:['fire']},map15_nemel:{absorb:['fire']},map14_orti:{reflect:['pierce','thunder']},
 map11_borm:{absorb:['fire']},map15_remdo:{reflect:['slash']},map20_zephir:{reflect:['wind','thunder','light']},
 map19_zelva:{reflect:['slash','pierce']},map17_iltia:{reflect:['water']},map20_garev:{absorb:['dark']},
};
const pass = (enemy,id) => enemy.redesignPassives?.some(p=>(typeof p==='string'?p:p.id)===id);
function seen(e,id){
 if(e.redesignDerived||!pass(e,id))return;
 const list=e.redesignPassiveSeen??=[];
 if(!list.includes(id))list.push(id);
}
// Pure damage classification is also used by legal-action previews. Only the
// real hit resolution calls this marker, never an estimate or command preview.
export function markSpecialDamageSeen(enemy,{reflected=0,absorbed=0,nullified=0}={}){
 if(reflected>0)for(const id of ['G02','G03','G04','K126'])seen(enemy,id);
 if(absorbed>0)seen(enemy,'G01');
 if(nullified>0)seen(enemy,'K92');
}

export function applySpecialPlacement(enemy, placementId) {
 const id=enemy.monsterId;
 const match=(rows)=>rows[placementId]?.[0]===id?rows[placementId]:null;
 let spec=null, row;
 if ((row=match(shared))) spec={kind:'shared',threshold:row[1]};
 if ((row=match(gauges))) spec={kind:'gauge',threshold:row[1]};
 if ((row=match(splits))) spec={kind:'split',threshold:row[1],children:row[2],weakness:row[3],fallback:row[4]};
 if ((row=match(summon))) spec={kind:'summon',threshold:row[1],magic:row[2],adds:row[3],alone:placementId==='E133'};
 if ((row=match(predation))) spec={kind:'predation',add:row[1],foodIds:row[2]};
 if (placementId==='E106' && id==='map13_procros') spec={kind:'fusion',partner:'map13_retrocros'};
 // Ordinary mechanisms are still scoped to the new generation.
 if (!spec && id==='map11_zelios' && (pass(enemy,'S02')||!placementId))
   spec={kind:'split',threshold:40,children:[['左の玻膜','water',.86,true,1],['右の玻膜','light',1.12,true,1]],weakness:null};
 const reflectOwner={E064:'map6_gracil',E079:'map8_terragal',E088:'map10_negrad',E108:'map13_tonerio',E126:'map16_regna',E127:'map16_galzea',E136:'map18_elmuda',E140:'map19_balzark'};
 const ownPlacement=Object.hasOwn(reflectOwner,placementId)?reflectOwner[placementId]===id:!!spec;
 const reflector=ownPlacement?reflectPlacements[placementId]:ordinaryReflect[id];
 if (reflector && (pass(enemy,'G01')||pass(enemy,'G02')||pass(enemy,'G03')||pass(enemy,'G04')||pass(enemy,'K126')||['E088','E127'].includes(placementId))) spec={...spec,reflector:clone(reflector)};
 if(pass(enemy,'K92'))spec={...spec,slashParry:true};
 if(pass(enemy,'F04'))spec={...spec,revive:true};
 if(enemy.skillProfile?.skills?.some(sk=>sk.kind==='reflect'&&sk.reflection))spec={...spec,ordinaryStance:true};
 if(id==='map16_egne' && !spec?.reflector)spec={...spec,reflector:{stance:{2:{magic:true}}}};
 if(id==='map20_molvi' && !spec?.reflector)spec={...spec,reflector:{reflect:['thunder']}};
 if(!spec)return false;
 enemy.redesignSpecial={...enemy.redesignSpecial,...spec,placementId};
 configureSpecialProfiles(enemy);
 return true;
}

function visible(e,id,label,description,extra={}) {
 e.redesignVisibleStates??=[];
 e.redesignVisibleStates=e.redesignVisibleStates.filter(s=>s.id!==id);
 e.redesignVisibleStates.push({id,label,description,...extra});
}
function removeVisible(e,id) { if(e.redesignVisibleStates)e.redesignVisibleStates=e.redesignVisibleStates.filter(s=>s.id!==id); }
function reflect(e,config) {
 delete e.redesignReflect;
 removeVisible(e,'reflection');
 if(!config || e.redesignReflectionDisabled)return;
 const {reflect,absorb,magic,through,breakBy,untilOwnerRound}=config;
 if(!reflect?.length&&!absorb?.length&&magic===undefined)return;
 e.redesignReflect={reflect,absorb,magic,through,breakBy,untilOwnerRound};
 // Show only after actual activation; unchanged ordinary elemental affinity is separate.
 visible(e,'reflection',absorb?'属性吸収':'反射',absorb?'該当属性を吸収':magic===undefined?'該当属性を反射':magic?'魔法を反射':'物理を反射');
}
function mergeBuff(e,key,value,turns){
 const old=e.buffs?.[key];
 const buffs=e.buffs??={};
 if(!old||value>old[0])buffs[key]=[value,turns];
 else if(value===old[0])buffs[key]=[value,Math.max(turns,old[1])];
}
function clearFrontStance(e){
 const s=e.redesignSpecial,stance=s?.frontStance;
 if(!stance)return;
 delete s.frontStance;
 const current=e.buffs?.[stance.stat];
 if(!current||current[0]!==stance.rate||current[1]>stance.installedTurns)return;
 const remaining=(stance.previous?.[1]??0)-(stance.installedTurns-current[1]);
 if(remaining>0)e.buffs[stance.stat]=[stance.previous[0],remaining];
 else delete e.buffs[stance.stat];
}
const clearSpecialPose=e=>{delete e.redesignCharge;delete e.redesignCover;delete e.redesignSpecialPending;delete e.redesignReflect;removeVisible(e,'reflection');};
export function initEnemySpecial(b,{log=()=>{}}={}) {
 if(b.enemySpecialState || !b.enemies.some(e=>e.redesignSpecial))return;
 b.enemySpecialState={initial:b.enemies.map(e=>clone(e)),initialCount:b.enemies.length,actionId:0,reflection:{}};
 for(const [index,e] of b.enemies.entries()) {
   e.redesignSpecialOriginals=[index];
   e.redesignSpecialInitial=true;
   const s=e.redesignSpecial;
   if(!s) continue;
   s.initialHp=e.maxHp;
   if(s.kind==='gauge'){
     const first=pct(e.maxHp,s.threshold);
     s.nextHp=e.maxHp-first;
     e.hp=e.maxHp=first;
   }
   if(s.reflector&&!s.reflector.r2&&!s.reflector.stance)reflect(e,s.reflector);
   if(s.kind==='predation'){
     s.foodIndex=b.enemies.findIndex((p,i)=>i!==index&&active(p)&&(!s.foodIds||s.foodIds.includes(p.monsterId)));
     if(s.foodIndex<0&&b.enemies.length>1){s.finished=true;s.finishedRound=0;}
   }
 }
}
const clearSlots=(b,...indices)=>{if(b.queue)b.queue=b.queue.filter(u=>u.side!=='enemy'||!indices.includes(u.i));};
function retire(b,index,reason) {
 const e=b.enemies[index]; if(!e)return;
 e.hp=0;e.redesignRetired=true;e.redesignRetirementReason=reason;clearSlots(b,index);clearSpecialPose(e);
}
function spawn(b,parent,preset,{hp,mp=0,originals=[],derived='summon',own=false}={}) {
 if(!b.enemySpecialState || b.enemies.filter(occupied).length>=8)return -1;
 const p=b.enemies[parent];
 const e={
   monsterId:p.monsterId,name:preset.name,icon:preset.icon??p.icon, lv:p.lv,star:p.star,
   boss:false,bounty:false,hp,maxHp:hp,mp,maxMp:mp,str:p.str,mag:p.mag,def:p.def,res:p.res,spd:p.spd,
   statuses:{},buffs:{},debuffs:{},statusHits:{},statusAffinity:clone(p.statusAffinity??{}),types:clone(p.types??[]),
   ...weak(...(preset.weakness?[preset.weakness]:[])), evasion:0,
   ...(preset.profile?{skillProfile:clone(preset.profile)}:{}),actionCount:preset.actionCount??1,
   redesignDerived:derived,redesignNoReward:true,redesignSpecialOriginals:originals,
   redesignSpecialBornRound:b.round,redesignAppearance:{name:preset.name,kind:derived},
   redesignNoAction:preset.noAction===true,redesignSummonEffect:preset.effect,
   ...(own?{}:{redesignSummoner:parent}),redesignVisibleStates:[],
 };
 const index=b.enemies.length;
 e.magicStoneTargetId='enemy:special:'+index;
 b.enemies.push(e);return index;
}
function canAdd(b,n=1){
 return b.enemySpecialState.initialCount<6 && b.enemies.filter(occupied).length+n<=8;
}
export function specialCanQueue(e,round){return !e.redesignNoAction && !e.redesignRetired && (e.redesignSpecialBornRound??-1)<round;}
function phase(b,e,{log}) {
 const s=e.redesignSpecial;
 if(s.phase===2)return;
 s.phase=2;e.redesignPhase=1;clearFrontStance(e);clearSpecialPose(e);
 if(s.phase2Profile)e.skillProfile=clone(s.phase2Profile);
 if(s.phase2)Object.assign(e,clone(s.phase2));
 if(s.reflector?.later)reflect(e,s.reflector.later);
 if(s.reflector?.front)reflect(e,null);
 if(s.placementId==='E047')for(const key of ['immune','resist','weak','strongWeak'])e[key]=(e[key]??[]).filter(k=>k!=='thunder');
 if(s.placementId==='E045')e.weak=[...new Set([...(e.weak??[]),'slash'])];
 if(s.placementId==='E061'&&!pass(e,'K61')){s.memoryElement=s.lastDirectElement??'none';s.memoryCount=2;}
 if(s.placementId==='E132')e.weak=[...new Set([...(e.weak??[]),'fire'])];
 e.redesignAppearance={kind:'phase2'};
 visible(e,'phase','形態変化','戦い方が変わった');
 log(e.name+'の形態が変化した');
}
export function specialBeforeHit(b,e,actionId) {
 const u=typeof e==='number'?b.enemies[e]:e;
 return !u?.redesignRetired && (actionId==null||u?.redesignGaugeLockedAction!==actionId);
}
export function specialOnHpLoss(b,index,{elements=[],actionId,log=()=>{}}={}) {
 const e=b.enemies[index],s=e?.redesignSpecial;
 if(!s||e.redesignRetired)return {};
 if(elements.length)s.lastDirectElement=elements[0];
 if(e.redesignReflect?.breakBy&&elements.includes(e.redesignReflect.breakBy)){
   // The authored horn breaks after two distinct damaging dark actions, not
   // after two hits in one action. Commit at settlement, not between components.
   if(s.lastHornAction!==actionId){
     s.lastHornAction=actionId;
     s.hornHits=(s.hornHits??0)+1;
     if(s.hornHits>=2)s.hornBreakPending=true;
   }
 }
 if(e.hp<=0 && s.kind==='gauge'&&s.phase!==2&&!e.statuses?.petrify){
   phase(b,e,{log});e.hp=e.maxHp=s.nextHp;
   e.redesignGaugeLockedAction=actionId;clearSlots(b,index);
   return {transition:true};
 }
 if(e.hp<=0 && s.revive&&!s.revived&&!['gauge','split','fusion'].includes(s.kind)&&!e.statuses?.petrify){
   s.revived=true;s.revivedRound=b.round;seen(e,'F04');e.hp=Math.max(1,pct(e.maxHp,20));e.redesignGaugeLockedAction=actionId;
   clearSlots(b,index);clearSpecialPose(e);visible(e,'revive','復活','復活済み');
   log(e.name+'が復活した');return {revived:true};
 }
 return {};
}
function split(b,index,{log}) {
 const e=b.enemies[index],s=e.redesignSpecial;
 s.splitAttempted=true;
 if(e.hp<2||!canAdd(b,1)||!active(e))return false;
 const hp=e.hp,mp=e.mp??0,statuses=clone(e.statuses??{}),db=clone(e.debuffs??{});
 const originals=clone(e.redesignSpecialOriginals??[index]);
 retire(b,index,'split');
 for(let k=0;k<2;k++){
   const [name,el,power,magic,targets]=s.children[k];
   const skill=basic('split_'+k,name,el,power,magic,targets);
   if(s.fallback)skill.silenceFallback={id:'split_fallback',name:'体当たり',element:'blunt',power:.75,targets:1,basic:true};
   const child=spawn(b,index,{name,weakness:s.weakness,profile:profile([skill])},{
       hp:k===0?Math.ceil(hp/2):Math.floor(hp/2),mp:k===0?Math.ceil(mp/2):Math.floor(mp/2),originals,derived:'split',own:true});
   if(child<0)throw new Error('分裂枠の予約不整合');
   const c=b.enemies[child];c.statuses=clone(statuses);c.debuffs=clone(db);
   for(const status of Object.values(c.statuses))for(const key of ['damage','fixedDamage','amount']){
      if(Number.isFinite(status[key]))status[key]=k===0?Math.ceil(status[key]/2):Math.floor(status[key]/2);
   }
   if(!s.weakness)for(const key of ['weak','strongWeak','resist','immune'])c[key]=clone(e[key]??[]);
 }
 log(e.name+'が分裂した');return true;
}
export function settleEnemySpecials(b,{log=()=>{},actionId}={}) {
 if(!b.enemySpecialState)return;
 for(const [i,e] of b.enemies.entries()){
   const s=e.redesignSpecial;
   if(e.redesignSummoner!=null&&!active(b.enemies[e.redesignSummoner])&&occupied(e))retire(b,i,'summonerLost');
   if(!s||e.redesignRetired)continue;
   if(s.hornBreakPending){
     delete s.hornBreakPending;reflect(e,null);e.redesignReflectionDisabled=true;
     for(const key of ['immune','resist','weak','strongWeak'])e[key]=(e[key]??[]).filter(k=>k!=='thunder');
     s.reflectionBrokenRound=b.round;seen(e,'K126');log(e.name+'の角が折れ反射が消えた');
   }
   if(s.kind==='fusion'&&!s.finished&&(!active(e)||!e.redesignSpecialPending&&!b.enemies.some(x=>x.monsterId===s.partner&&active(x)))) {
     s.finished=true;s.finishedRound=b.round;delete e.redesignSpecialPending;
   }
   if(s.parryAction!=null&&s.parryAction===actionId){s.parrySpent=true;delete s.parryAction;}
   if(e.hp<=0){specialOnHpLoss(b,i,{actionId,log});continue;}
   if(e.statuses?.petrify){
     // The first threshold encounter is consumed even if the parent is petrified.
     if(s.kind==='split'&&!s.splitAttempted&&e.hp<=pct(e.maxHp,s.threshold))s.splitAttempted=true;
     continue;
   }
   if(s.placementId==='E144'&&e.redesignCharge?.skill?.name==='天を裂く雷'&&livingAdd(b,'ring',i)<0) {
     delete e.redesignCharge;log(e.name+'の予告行動は中断された');
   }
   if(s.kind==='shared'&&s.phase!==2&&e.hp<=pct(e.maxHp,s.threshold))phase(b,e,{log});
   if(s.kind==='split'&&!s.splitAttempted&&e.hp<=pct(e.maxHp,s.threshold))split(b,i,{log});
   if(s.kind==='predation'&&!s.finished&&!e.redesignSpecialPending&&s.foodIndex>=0&&!active(b.enemies[s.foodIndex])){
      s.finished=true;s.finishedRound=b.round;delete e.redesignSpecialPending;log(e.name+'の捕食は中断された');
   }
 }
}
function action(name,magic=false,mp=0,op='') {
 return {id:'special_'+op,kind:'special',name,magic,mp,cooldown:0,
   targets:['fusion','fusionWarn','predation','predationWarn'].includes(op)?'otherEnemy':'self',op};
}
// Catalog completion lists authored actions without running the battle dispatcher.
export function catalogSpecialActions(enemy) {
 const s=enemy.redesignSpecial;
 if(!s)return [];
 const actions=[];
 if(s.placementId==='E127')actions.push(action('開門',false,0,'open'));
 if(s.reflector?.stance)actions.push(action('反射の構え',false,4,'stance'));
 if(s.kind==='summon')actions.push(action('召喚',s.magic,3,'summon'));
 if(s.kind==='fusion')actions.push(action('時針同期',false,0,'fusionWarn'),action('合体',false,0,'fusion'));
 if(s.kind==='predation')actions.push(action('捕食対象を呼ぶ',false,0,'food'),
   action(s.placementId==='E095'?'養分吸収の印':'星核捕食の印',false,0,'predationWarn'),
   action(s.placementId==='E095'?'養分吸収':'星核捕食',false,0,'predation'));
 return actions;
}
export function specialActionChoice(b,index){
 const e=b.enemies[index],s=e?.redesignSpecial;
 if(!e||!active(e)||!b.enemySpecialState)return null;
 // Derived one-use supporters execute via the special dispatcher, never an ordinary attack.
 if(e.redesignSummonEffect&&['sleep','bless','shield'].includes(e.redesignSummonEffect)&&!ownBlocked(e))
   return action({sleep:'眠りの花粉',bless:'芽吹きの祝福',shield:'菌糸の膜'}[e.redesignSummonEffect],true,0,'support');
 if(!s)return null;
 // A due reservation owns the action even when its skill is now forbidden.
 if(e.redesignSpecialPending?.round<=b.round){
   const op=e.redesignSpecialPending.kind;
   return action(op==='fusion'?'合体':s.placementId==='E095'?'養分吸収':'星核捕食',false,0,op);
 }
 const r=s.reflector;
 if(ownBlocked(e)){if(r?.stance?.[b.round])s.stanceRound=b.round;return null;}
 if(s.placementId==='E127'&&b.round===1&&!s.opened) return action('開門',false,0,'open');
 if(!e.redesignReflectionDisabled&&r?.stance?.[b.round]&&s.stanceRound!==b.round){
   s.stanceRound=b.round;
   const magic=s.placementId==='E088'||s.placementId==='E127'&&b.round===4||e.monsterId==='map16_egne';
   if(canUseOwn(e,magic)&&e.mp>=4)return action('反射の構え',magic,4,'stance');
 }
 if(s.kind==='summon' && b.round>=2 && e.hp<=pct(e.maxHp,s.threshold)
   && (s.summonCount??0)<s.adds.length && (s.lastSummonRound??0)<b.round && (!s.alone||b.enemySpecialState.initialCount===1)
   && canUseOwn(e,s.magic)&&e.mp>=3&&canAdd(b) && !(s.placementId==='E070'&&(e.skillUses?.[e.skillProfile?.skills?.find(sk=>sk.name==='眠りの微風')?.id]??0)>=3)) return action('召喚',s.magic,3,'summon');
 if(s.kind==='fusion'&&!s.finished&&b.round>=2&&canUseOwn(e,false)) {
   const j=b.enemies.findIndex(x=>x.monsterId===s.partner&&x.redesignSpecialInitial);
   if(j<0||!active(b.enemies[j])){s.finished=true;s.finishedRound=b.round;return null;}
   if(!e.redesignSpecialPending)return action('時針同期',false,0,'fusionWarn');
   if(e.redesignSpecialPending.round<=b.round)return action('合体',false,0,'fusion');
 }
 if(s.kind==='predation'&&!s.finished&&canUseOwn(e,false)) {
   if(s.foodIndex<0&&!s.foodSpawned&&b.enemySpecialState.initialCount===1&&canAdd(b))return action('捕食対象を呼ぶ',false,0,'food');
   if(b.round>=2&&active(b.enemies[s.foodIndex])){
     if(!e.redesignSpecialPending)return action(s.placementId==='E095'?'養分吸収の印':'星核捕食の印',false,0,'predationWarn');
     if(e.redesignSpecialPending.round<=b.round)return action('捕食',false,0,'predation');
   }
 }
 return null;
}
function mergeStatus(a,c){
 const out=clone(a??{});
 for(const [id,status] of Object.entries(c??{})){
   const old=out[id];
   if(Array.isArray(status)){
     if(!Array.isArray(old)||Math.abs(status[0]??0)>Math.abs(old[0]??0)||
       Math.abs(status[0]??0)===Math.abs(old[0]??0)&&(status[1]??0)>(old[1]??0))out[id]=clone(status);
     continue;
   }
   if(!old||(id==='taunt'?( !old||(status.appliedAt??status.clock??0)>=(old.appliedAt??old.clock??0)):((status.n??1)>(old.n??1)||(status.n??1)===(old.n??1)&&(status.turns??0)>(old.turns??0))))out[id]=clone(status);
 }
 return out;
}
function fusion(b,index,{log}){
 const e=b.enemies[index],s=e.redesignSpecial,j=e.redesignSpecialPending.target,p=b.enemies[j];
 s.finished=true;s.finishedRound=b.round;delete e.redesignSpecialPending;
 if(!canUseOwn(e,false)||!canUse(p,false)){log(e.name+'の合体は中断された');return;}
 const hp=e.hp+p.hp,max=e.maxHp+p.maxHp,mp=(e.mp??0)+(p.mp??0),maxMp=(e.maxMp??0)+(p.maxMp??0);
 const originals=[...e.redesignSpecialOriginals,...p.redesignSpecialOriginals];
 const states=mergeStatus(e.statuses,p.statuses),debuffs=mergeStatus(e.debuffs,p.debuffs);
 const attrs=Object.fromEntries(['str','mag','def','res','spd'].map(k=>[k,Math.floor((e[k]+p[k])/2)]));
 retire(b,index,'fusion');retire(b,j,'fusion');
 const next=spawn(b,index,{name:'双時機',actionCount:3,profile:profile([basic('fusion_basic','進時の槍','none',.97,false),
   {id:'fusion_charge',name:'合流時針',kind:'charge',type:'physical',power:1.04,magic:false,element:'none',targets:2,mp:4,cooldown:3,maxUses:1,weight:30,showTarget:true}])},{hp,mp,originals,derived:'fusion',own:true});
 const n=b.enemies[next];Object.assign(n,attrs,{maxHp:max,maxMp,statuses:states,debuffs,...weak('blunt','fire')});
 n.redesignAppearance.spriteIds=[e.monsterId,p.monsterId];
 n.redesignVisibleStates=[{id:'fusion',label:'合体',description:'2体が融合した'}];
 log('双時機へ合体した');
}
function spawnAdd(b,index,preset,{food=false}={}){
 const [name,hpRate,weakness,effect]=preset,e=b.enemies[index];
 const attack=effect==='soldier'?profile([basic('soldier_slash','亡兵の斬撃','slash',.65,false)]):undefined;
 return spawn(b,index,{name,weakness,profile:attack,noAction:!attack&&!['sleep','bless','shield'].includes(effect),effect},{hp:Math.max(1,pct(e.maxHp,hpRate)),derived:food?'food':'summon'});
}
export function performEnemySpecial(b,index,skill,{log=()=>{},applyStatus=()=>{},onPredationMark=()=>{}}={}){
 const e=b.enemies[index],s=e.redesignSpecial,op=skill.op;
 if(!b.enemySpecialState||!active(e))return false;
 if(op==='support'){
   const p=b.enemies[e.redesignSummoner];
   if(active(p)&&canUseOwn(e,true)){
     if(e.redesignSummonEffect==='sleep')applyStatus('sleep',.29);
     if(e.redesignSummonEffect==='bless')mergeBuff(p,'mag',.16,2);
     if(e.redesignSummonEffect==='shield')mergeBuff(p,'barrier',pct(p.maxHp,8),2);
     log(e.name+'の支援');
   }
   retire(b,index,'expired');return true;
 }
 if(skill.kind==='reflect'&&skill.reflection){reflect(e,{magic:skill.reflection==='magic',untilOwnerRound:b.round+1});log(e.name+'は反射の構えを取った');return true;}
 if(!s)return false;
 if(op==='open'){s.opened=true;log(e.name+'が開門した');return true;}
 if(op==='stance'){s.stanceRound=b.round;reflect(e,{...s.reflector.stance[b.round],through:b.round});log(e.name+'は反射の構えを取った');return true;}
 if(op==='summon'){
   if(s.placementId==='E070'){const id=e.skillProfile?.skills?.find(sk=>sk.name==='眠りの微風')?.id;if(id)(e.skillUses??={})[id]=(e.skillUses[id]??0)+1;}
   const k=s.summonCount??0;s.summonCount=k+1;s.lastSummonRound=b.round;
   if(canAdd(b))spawnAdd(b,index,s.adds[k]);
   log(e.name+'の召喚');return true;
 }
 if(op==='food'){s.foodSpawned=true;s.foodIndex=spawnAdd(b,index,s.add,{food:true});log(e.name+'が捕食対象を呼んだ');return true;}
 if(op==='fusionWarn'||op==='predationWarn'){
   const target=op==='fusionWarn'?b.enemies.findIndex(x=>x.monsterId===s.partner&&x.redesignSpecialInitial):s.foodIndex;
   e.redesignSpecialPending={kind:op==='fusionWarn'?'fusion':'predation',target,round:b.round+1,label:skill.name,targetNames:[b.enemies[target]?.name]};
   if(op==='predationWarn')onPredationMark(target);
   log(e.name+'は'+b.enemies[target]?.name+'へ'+skill.name);return true;
 }
 if(op==='fusion'){fusion(b,index,{log});return true;}
 if(op==='predation'){
   const j=e.redesignSpecialPending?.target,p=b.enemies[j];
   delete e.redesignSpecialPending;s.finished=true;s.finishedRound=b.round;
   if(active(p)&&canUseOwn(e,false)){
     retire(b,j,'predation');s.predationImmediately=true;
     if(s.placementId==='E095'){
       if(p.monsterId==='map11_granne')mergeBuff(e,'barrier',pct(e.maxHp,12),2);
       else s.predationBoost={count:2,rate:.3};
     }else if(p.monsterId==='map20_grasel')mergeBuff(e,'barrier',pct(e.maxHp,10),2);
     else if(p.monsterId==='map20_nexa')s.predationBoost={count:1,targets:2};
     else s.predationBoost={count:1,rate:.2};
     log(e.name+'が捕食した');
   }else log(e.name+'の捕食は中断された');
   return true;
 }
 return false;
}
export function cancelEnemySpecialPending(b,index,{log=()=>{}}={}){
 const e=b.enemies[index];
 if(e?.redesignSpecial?.reflector?.stance?.[b.round])e.redesignSpecial.stanceRound=b.round;
 if(e && ['sleep','bless','shield'].includes(e.redesignSummonEffect))retire(b,index,'expired');
 if(!e?.redesignSpecialPending||e.redesignSpecialPending.round>b.round)return false;
 e.redesignSpecial.finished=true;e.redesignSpecial.finishedRound=b.round;delete e.redesignSpecialPending;log(e.name+'の予告行動は中断された');return true;
}
export function specialAttackModifiers(enemy,skill){
 const p=enemy?.redesignSpecial?.predationBoost;
 if(!p?.count||!skill||skill.targets!==1||(!skill.basic&&!(enemy.redesignSpecial?.placementId==='E095'&&skill.name==='捕食の牙')))return skill;
 return {...skill,power:skill.power*(1+(p.rate??0)),targets:p.targets??skill.targets};
}
export function spendSpecialAttackModifier(enemy,skill){
 const p=enemy?.redesignSpecial?.predationBoost;
 if(p?.count&&(skill?.basic||enemy.redesignSpecial?.placementId==='E095'&&skill?.name==='捕食の牙')){p.count--;}
}

export function specialBeforeEnemyTurn(b,index){
 const e=b.enemies[index];
 if(e?.redesignReflect?.untilOwnerRound<=b.round)reflect(e,null);
}
export function specialRoundStart(b,{log=()=>{}}={}){
 if(!b.enemySpecialState)return;
 for(const [index,e] of b.enemies.entries()){
   if(e.redesignReflect?.through<b.round)reflect(e,null);
   const s=e.redesignSpecial, r=s?.reflector;
   if(r?.r2&&b.round===2&&!blocked(e)&&(!r.notBound||!e.statuses?.bind)){
      reflect(e,{magic:r.magic,through:2});seen(e,'G04');log(e.name+'は反射状態になった');
   }
   if((e.redesignSummonEffect==='cover'||['sleep','bless','shield'].includes(e.redesignSummonEffect))&&b.round>e.redesignSpecialBornRound+1&&active(e))retire(b,index,'expired');
 }
}
const matches=(r,element,magic)=>r&&(r.reflect?.includes(element)||r.magic!==undefined&&r.magic===magic);
export function specialDamageAffinity(enemy,element,magic,normal){
 const r=enemy?.redesignReflect;
 return matches(r,element,magic)||r?.absorb?.includes(element)||specialParry(enemy,element)?1:normal;
}
export function classifyEnemyDamage(enemy,parts){
 const r=enemy?.redesignReflect;
 const remainingParts=[];let damage=0,reflected=0,absorbed=0,nullified=0;
 for(const part of parts??[]){
   const amount=Math.max(0,part.damage??0);
   if(matches(r,part.element,part.magic))reflected+=amount;
   else if(r?.absorb?.includes(part.element))absorbed+=amount;
   else if(specialParry(enemy,part.element))nullified+=amount;
   else{damage+=amount;remainingParts.push(part);}
 }
 return {damage,reflected,absorbed,nullified,remainingParts};
}
function specialParry(enemy,element){
 return element==='slash'&&enemy?.redesignSpecial?.slashParry&&enemy.redesignCharge?.skill?.name==='天地裂鏡斬'&&!enemy.redesignSpecial.parrySpent;
}
export function markSpecialParry(b,index){
 const e=b.enemies[index];
 if(e.redesignSpecial?.slashParry){e.redesignSpecial.parryAction=b.enemySpecialState.actionId;}
}
export function settleEnemyAbsorption(b,index,amount,{log=()=>{}}={}){
 const e=b.enemies[index]; if(!active(e)||e.statuses?.curse||!(amount>0))return 0;
 if(e.redesignAbsorbRound!==b.round){e.redesignAbsorbRound=b.round;e.redesignAbsorbUsed=0;}
 const healed=Math.max(0,Math.min(Math.floor(amount/4),pct(e.maxHp,5)-e.redesignAbsorbUsed,e.maxHp-e.hp));
 e.hp+=healed;e.redesignAbsorbUsed+=healed;
 if(healed)log(e.name+'が属性吸収でHPを回復した');
 return healed;
}
export function accumulateEnemyReflection(b,actor,amount,actionId){
 if(!b.enemySpecialState||!(amount>0)||actor==null)return;
 const ledger=b.enemySpecialState.reflection;
 const packet=ledger[actionId]??={};packet[actor]=(packet[actor]??0)+amount;
}
export function flushEnemyReflection(b,actionId,apply){
 const ledger=b.enemySpecialState?.reflection,packet=ledger?.[actionId];
 if(!packet)return 0;
 delete ledger[actionId];let total=0;
 for(const [actor,val] of Object.entries(packet)){const amount=Math.round(val);if(amount>0){apply(Number(actor),amount);total+=amount;}}
 return total;
}
export function ensureSpecialAttackPath(b,canDamage,{log=()=>{}}={}){
 if(!b.enemySpecialState||!b.enemies.some(e=>active(e)&&e.redesignReflect)||canDamage(b))return false;
 for(const e of b.enemies)if(active(e)&&e.redesignReflect){
    e.redesignReflectionDisabled=true;reflect(e,null);
    log(e.name+'の反射・吸収が解除された');
 }
 return true;
}
export function specialStealable(enemy){return !enemy?.redesignDerived&&!enemy?.redesignRetired;}
export function specialRewardEnemies(b,{mode='defeats',won=b.result==='win'}={}){
 if(!b.enemySpecialState)return b.enemies;
 const origins=b.enemySpecialState.initial;
 if(mode==='basic')return origins.map((e,i)=>e.rare?b.enemies[i]:e);
 const output=[];
 for(const [i,source] of origins.entries()){
    const initial=b.enemies[i];
    if(!initial.redesignRetired){output.push(initial);continue;}
    if(!['split','fusion'].includes(initial.redesignRetirementReason)){
      if(initial.redesignRetirementReason==='predation')output.push({...source,hp:source.maxHp,redesignCaptured:true});
      continue;
    }
    const parts=b.enemies.filter(e=>e.redesignDerived&&e.redesignSpecialOriginals?.includes(i));
    const defeated=parts.length>0&&parts.every(p=>(p.hp<=0&&!p.redesignRetired)||won&&p.statuses?.petrify);
    if(defeated)output.push({...source,hp:0});
    else output.push({...source,hp:source.maxHp});
 }
 return output;
}

// Lists below are from special.csv. Match by displayed technique name but retain
// its original stable skill id, status data, and cooldown ledger across phases.
const p = (name,override={})=>[name,override];
const priority={priority:1,weight:1};
const chargeOnce={kind:'charge',maxUses:1};
const formationProfiles={
 E050:[
  [p('炉心の臂鎚',{targets:3,power:.817}),p('炉心暴走',{...chargeOnce,mp:4,when:{fromRound:2},outputCost:undefined,priority:2}),p('決戦の構え',{...priority,maxUses:1,when:{selfHpAtMost:55}})],
  [p('炉心の臂鎚',{targets:1,power:.817}),p('炉心暴走・決戦',{...priority,when:{},targets:1,power:.75})]],
 E086:[
  [p('鏡膜打ち'),p('鏡膜の波'),p('偽りの姿',{maxUses:1,ailments:[{id:'confusion',rate:.28}]})],
  [p('鏡膜打ち',{power:1.04}),p('鏡膜の波',{cooldown:1})]],
 E045:[
  [p('光弾',{targets:1,power:.944}),p('天蓋の星嵐',{...chargeOnce,mp:4,when:{fromRound:2},outputCost:undefined,priority:2}),p('薙ぎ払い光弾',{targets:2,power:.65}),p('決戦の構え',{...priority,maxUses:1,when:{selfHpAtMost:55}})],
  [p('光弾',{targets:1,power:.944}),p('天蓋の星嵐・決戦',{...priority,when:{},targets:1,power:1})]],
 E047:[
  [p('原鱗の牙',{targets:2,power:.708}),p('原竜の天変',{...chargeOnce,mp:4,when:{fromRound:2},outputCost:undefined,priority:2}),p('薙ぎ払い打撃',{targets:2,power:.65}),p('決戦の構え',{...priority,maxUses:1,when:{selfHpAtMost:55}})],
  [p('原鱗の牙',{targets:1,power:1})]],
 E048:[
  [p('炉喰いの頭突き'),p('薙ぎ払い斬撃',{maxUses:1}),p('炉喰いの大炎',chargeOnce)],
  [p('炉喰いの頭突き'),p('打撃の重撃',{...priority,cooldown:1})]],
 E061:[
  [p('魔弾',{targets:1,power:.85}),p('零界の終焉',{...chargeOnce,mp:4,when:{fromRound:2},outputCost:undefined,priority:2}),p('薙ぎ払い魔弾',{targets:2,power:.69}),p('決戦の構え',{...priority,maxUses:1,when:{selfHpAtMost:55}})],
  [p('魔弾',{targets:1,power:.85}),p('零界の終焉・決戦',{...priority,when:{selfHpAtMost:40}})]],
 E072:[
  [p('皇槍'),p('穿ち角'),p('千針天衝',chargeOnce)],
  [p('皇槍'),p('双槍',{...priority,cooldown:1})]],
 E084:[
  [p('水竜の息'),p('逆巻く潮'),p('大海嘯',chargeOnce)],
  [p('水竜の息'),p('深潮の奔流',{...priority,maxUses:2}),p('逆巻く潮',{priority:2,weight:1})]],
 E067:[
  [p('氷冠鳥の嘴撃'),p('氷冠の羽弾'),p('氷冠の大旋回',chargeOnce)],
  [p('氷冠鳥の嘴撃'),p('氷冠の急襲',priority)]], // retain adopted multiplier
 E112:[
  [p('光竜の息吹'),p('星光の雨'),p('聖廊の白夜',chargeOnce)],
  [p('光竜の息吹'),p('天光の咆哮',priority)]],
 E096:[
  [p('培養液'),p('水の花弁'),p('培養の光',{...priority,maxUses:1})],
  [p('培養液'),p('水の花弁',priority),p('開花の奔流',{kind:'attack',targets:2,power:.68,mp:3,cooldown:1,maxUses:2,priority:2,weight:1})]],
 E097:[
  [p('火炎の腕',{name:'水圧の腕',element:'water',power:.97,targets:1}),p('圧水撃'),p('熱水の波')],
  [p('火炎の腕',{targets:1}),p('融合の業火',{...chargeOnce,...priority,when:{fromRound:2}})]],
 E103:[
  [p('風の息吹'),p('風の刃'),p('天穹の大嵐',chargeOnce)],
  [p('風の息吹'),p('竜巻の牙',priority)]],
 E120:[
  [p('炉殻突進'),p('溶岩の角')],
  [p('炉殻突進'),p('灼熱の羽音',{...priority,cooldown:1})]],
 E121:[
  [p('炎竜の息吹'),p('火竜の豪雨'),p('天を焦がす焔',chargeOnce)],
  [p('炎竜の息吹'),p('紅蓮の咆哮',priority),p('火竜の豪雨',{priority:2,weight:1})]],
 E130:[
  [p('霜王の牙'),p('氷刃の舞'),p('凍土の爪'),p('永霜の咆哮',chargeOnce)],
  [p('霜王の牙',{power:1.08}),p('凍土の爪',{...priority,cooldown:1})]],
 E132:[
  [p('創生の光'),p('天穹の一閃'),p('生命の夜明け',{...chargeOnce,when:{selfHpAtMost:30}})],
  [p('創生の光',{name:'根の鞭',element:'earth',power:.86,targets:1}),p('星天の光輪',{name:'創生の根',element:'earth',kind:'attack',targets:2,power:.64,mp:2,cooldown:1})]],
 E137:[
  [p('虚無の剣'),p('滅界の黒刃',priority)],
  [p('虚無の剣'),p('終焉の刻',{...chargeOnce,...priority,when:{}}),p('虚空薙ぎ')]],
 E145:[
  [p('白竜の息'),p('無色の閃光',priority)],
  [p('白竜の息'),p('無涯の星蝕',{...chargeOnce,...priority,when:{}}),p('星海の吐息',{maxUses:1})]],
 E087:[[p('氷晶'),p('氷柱の槍'),p('凍れる飛沫')]],
 E073:[[p('水塊の拳'),p('圧縮水槌'),p('しぶき払い')]],
 E070:[[p('風の扇'),p('眠りの微風',{maxUses:3}),p('花びらの刃')]],
 E059:[[p('雷弾',{targets:1,power:.875})]],
 E090:[[p('王の光'),p('王樹の光芒')]],
 E119:[[p('放電'),p('高圧雷撃'),p('炉心過負荷',chargeOnce),p('電磁障壁',{maxUses:2,...priority,rate:.1,turns:3,when:{selfHpAtMost:80}})]],
 E075:[[p('菌糸の槍'),p('猛毒の王冠'),p('根の檻'),p('樹海の鳴動',chargeOnce)]],
 E114:[[p('電撃弾'),p('禁庫の照準'),p('雷の掃射'),p('抹消の雷砲',chargeOnce)]],
 E133:[[p('亡将の太刀'),p('曠野断ち'),p('死兵の進撃')]],
 E131:[[p('守護根の鞭'),p('巨根落とし'),p('源樹の樹皮',{maxUses:2,...priority,rate:.1,turns:3,when:{selfHpAtMost:80}})]],
 E144:[[p('雷光'),p('虚星の脈動'),p('星核の放電',{targets:1,power:.64}),p('天を裂く雷',chargeOnce)]],
 E095:[[p('蜜の水弾'),p('捕食の牙'),p('棘の雨'),p('捕食花の大潮',chargeOnce)]],
 E142:[[p('異星の牙'),p('星喰い'),p('虚空の爪')]],
};
function configureSpecialProfiles(enemy){
 const spec=enemy.redesignSpecial, rows=formationProfiles[spec.placementId];
 if(!rows||!enemy.skillProfile?.skills?.length)return;
 const original=enemy.skillProfile;
 const build=entries=>{
   const list=entries.flatMap(([name,patch])=>{
     const aliases={E045:{光弾:'天蓋の光弾'},E061:{魔弾:'零界の魔弾'}};
     const alias=aliases[spec.placementId]?.[name];
     let found=original.skills.find(sk=>sk.name===name||alias&&sk.name===alias);
     // The CSV retains the same 決戦の構え as E050/E045 (MP3/CD3/1 use).
     // E047/E061's site profile had retired it; reuse the documented shared
     // 22%/3-round effect on the explicitly designated physical/magic axis.
     if(!found&&name==='決戦の構え'&&['E047','E061'].includes(spec.placementId)){
       const magic=spec.placementId==='E061';
       found={id:enemy.monsterId+'_redesign_resolve',name,kind:'buff',type:magic?'magic':'physical',
         magic,targets:'self',stat:magic?'mag':'str',rate:.22,turns:3,weight:22,mp:3,cooldown:3,maxUses:1,when:{selfHpAtMost:55}};
       spec.restoredSharedResolve=true;
     }
     if(!found){(spec.unresolvedProfile??=[]).push(name);return [];}
     const out={...clone(found),...clone(patch)};
     // phase-specific eligibility supersedes historical variant selection
     delete out.phaseVariants;
     if(patch.kind==='attack'){delete out.cue;delete out.showTarget;}
     return [out];
   });
   return {...original,version:2,skills:list,redesignPhaseThresholds:[]};
 };
 const front=build(rows[0]);
 const rear=rows[1]?build(rows[1]):null;
 // Fail closed; do not claim an incomplete profile as installed.
 if(spec.unresolvedProfile?.length || !front.skills.some(sk=>sk.basic) || rear&&!rear.skills.some(sk=>sk.basic))return;
 enemy.skillProfile=front;
 if(rear)spec.phase2Profile=rear;
}

const phaseSequences={E048:['打撃の重撃','炉喰いの頭突き'],E084:['深潮の奔流','逆巻く潮'],
 E096:['開花の奔流','水の花弁'],E121:['紅蓮の咆哮','火竜の豪雨']};
function nextSequenceSkill(e){
 const s=e.redesignSpecial,sequence=phaseSequences[s?.placementId];
 if(!sequence||s.phase!==2)return null;
 const cursor=s.sequenceCursor??0;
 for(let offset=0;offset<sequence.length;offset++){
   const candidate=sequence[(cursor+offset)%sequence.length];
   const skill=e.skillProfile?.skills?.find(sk=>sk.name===candidate);
   if(skill&&(skill.maxUses==null||(e.skillUses?.[skill.id]??0)<skill.maxUses))return {name:candidate,offset};
 }
 return null;
}
function livingAdd(b,effect,owner){
 return b.enemies.findIndex(e=>active(e)&&e.redesignSummoner===owner&&e.redesignSummonEffect===effect);
}
export function specialSkillAvailable(b,index,skill){
 const e=b.enemies[index],s=e?.redesignSpecial;
 if(e?.redesignBossPlacement==='E106'&&!e.redesignDerived){
   const main=b.enemies.find(q=>q.redesignSpecial?.kind==='fusion');
   const plan=main?.redesignSpecial;
   if(skill.kind==='charge'){
     if(!plan?.finished||b.round<=(plan.finishedRound??b.round)||plan.fallbackUsed||e!==main&&active(main)&&canUse(main,false))return false;
   }
   if(main?.redesignSpecialPending&&skill.name==='逆時の盾')return false;
 }
 if(!s){if(e?.redesignDerived==='fusion'&&skill.kind==='charge'&&b.round<e.redesignSpecialBornRound+2)return false;if(e?.redesignBossPlacement==='E106'&&skill.kind==='charge'){const main=b.enemies.find(q=>q.redesignSpecial?.kind==='fusion');if(main&&!main.redesignSpecial.finished)return false;}return true;}
 const id=s.placementId, n=skill.name, used=e.skillUses?.[skill.id]??0;
 const last=s.lastSummonRound??0;
 if(skill.kind==='reflect'&&e.redesignReflectionDisabled)return false;
 if(id==='E119'&&n==='炉心過負荷') {
   const shield=e.skillProfile?.skills.find(sk=>sk.name==='電磁障壁');
   if(shield&&e.mp>=shield.mp&&(e.skillReadyRound?.[shield.id]??0)<=b.round
     && e.hp/e.maxHp<=.8&&!e.buffs?.barrier?.[0]&&
     ((e.skillUses?.[shield.id]??0)===0||((e.skillUses?.[shield.id]??0)===1&&last>0&&b.round>last&&livingAdd(b,'battery',index)>=0)))return false;
 }
 if(['E050','E045','E047','E061'].includes(id)&&s.phase!==2&&skill.kind==='charge'){
   const stance=e.skillProfile?.skills.find(sk=>sk.name==='決戦の構え');
   if(stance&&e.mp>=stance.mp&&(e.skillUses?.[stance.id]??0)===0&&e.hp/e.maxHp<=.55)return false;
 }
 if(id==='E095'&&s.predationImmediately&&!skill.basic&&n!=='捕食の牙')return false;
 if(id==='E142'&&(s.predationImmediately||s.predationBoost?.count>0)&&!skill.basic)return false;
 if(id==='E126'&&s.reflectionBrokenRound===b.round&&!skill.basic)return false;
 const sequence=nextSequenceSkill(e);
 if(s.phase===2&&phaseSequences[id]&&!skill.basic&&n!==sequence?.name)return false;
 if(sequence&&skill.basic&&sequence.name===skill.name)return true;
 if(id==='E088'&&e.redesignReflect&&!skill.basic)return false;
 if(id==='E127'&&e.redesignReflect&&!skill.basic)return false;
 if(id==='E070'&&last>0&&b.round<=last+1&&!skill.basic)return false;
 if(id==='E070'&&n==='眠りの微風'&&((!last&&used>=2)||s.lastPetalRound===b.round))return false;
 if(id==='E070'&&n==='花びらの刃'&&s.lastSleepRound===b.round)return false;
 if(id==='E048'&&s.phase!==2&&n==='薙ぎ払い斬撃'&&!s.flameResolved)return false;
 if(id==='E096'&&s.phase===2&&!skill.basic&&s.lastRearWaterRound===b.round)return false;
 if(id==='E097'&&s.phase!==2&&['圧水撃','熱水の波'].includes(n)&&s.lastFrontWaterRound===b.round)return false;
 if(id==='E119'&&n==='炉心過負荷'&&s.barrierCastRound===b.round)return false;
 if(id==='E090'&&n==='王樹の光芒'&&last>0&&b.round===last+1)return false;
 if(id==='E075'&&n==='猛毒の王冠'&&last>0&&b.round===last+1)return false;
 if(['E075','E114','E119'].includes(id)&&skill.kind==='charge'&&last===b.round)return false;
 if(['E131','E119'].includes(id)&&['源樹の樹皮','電磁障壁'].includes(n)){
   if(e.buffs?.barrier?.[0]>0)return false;
   if(used>0&&(last===0||b.round<=last||livingAdd(b,id==='E131'?'root':'battery',index)<0))return false;
 }
 if(id==='E144'&&n==='天を裂く雷'){
   if((s.summonCount??0)<2||b.round<=last||livingAdd(b,'ring',index)<0)return false;
 }
 if(id==='E095'&&n==='捕食花の大潮'&&(!s.finished||b.round<=(s.finishedRound??b.round)))return false;
 if(id==='E061'&&s.phase===2&&s.memoryCount>0&&n==='零界の終焉・決戦')return false;
 if(id==='E145'&&n==='星海の吐息'&&(e.redesignCharge||s.lastChargeRound===b.round))return false;
 return true;
}
export function specialSkillVariant(b,index,skill){
 const e=b.enemies[index],s=e?.redesignSpecial;
 if(!s){if(e?.redesignDerived==='fusion'&&skill.basic&&(b.round-e.redesignSpecialBornRound)%2===0)return {...skill,name:'逆時の拳'};return skill;}
 const sequence=nextSequenceSkill(e);
 if(sequence&&!skill.basic&&skill.name===sequence.name)skill={...skill,priority:1};
 if(s.placementId==='E059'&&skill.basic&&livingAdd(b,'rod',index)>=0&&b.round>(s.lastSummonRound??0)&&s.lastRodRound!==b.round)
    return {...skill,targets:3,power:.70};
 if(s.placementId==='E144'&&skill.name==='星核の放電'&&livingAdd(b,'eye',index)>=0)return {...skill,targets:2};
 if(s.placementId==='E061'&&s.phase===2&&s.memoryCount>0&&skill.basic&&skill.magic)return {...skill,element:s.memoryElement};
 return specialAttackModifiers(e,skill);
}
export function specialChargeResolved(b,index,skill){
 const s=b.enemies[index]?.redesignSpecial;
 if(s?.placementId==='E048'&&skill.name==='炉喰いの大炎')s.flameResolved=true;
 if(s?.placementId==='E145'&&skill.name==='無涯の星蝕')s.lastChargeRound=b.round;
}
export function specialSkillPerformed(b,index,skill,{log=()=>{}}={}){
 const e=b.enemies[index],s=e?.redesignSpecial;
 if(e?.redesignBossPlacement==='E106'&&skill.kind==='charge'&&!e.redesignDerived){
   const plan=b.enemies.find(q=>q.redesignSpecial?.kind==='fusion')?.redesignSpecial;
   if(plan)plan.fallbackUsed=true;
 }
 if(!s)return;
 if(s.phase!==2&&['E050','E045','E047','E061'].includes(s.placementId)&&skill.name==='決戦の構え'){
   const previous=e.buffs?.[skill.stat];
   if(!previous||previous[0]<=skill.rate)s.frontStance={stat:skill.stat,rate:skill.rate,
     previous:previous?clone(previous):undefined,installedTurns:Math.max(previous?.[0]===skill.rate?previous[1]:0,(skill.turns??3)+1)};
 }
 if(s.predationImmediately&&(skill.basic||s.placementId==='E095'&&skill.name==='捕食の牙'))s.predationImmediately=false;
 if(s.placementId==='E070'){
   if(skill.name==='眠りの微風')s.lastSleepRound=b.round;
   if(skill.name==='花びらの刃')s.lastPetalRound=b.round;
 }
 if(s.placementId==='E096'&&s.phase===2&&!skill.basic)s.lastRearWaterRound=b.round;
 if(s.placementId==='E097'&&s.phase!==2&&['圧水撃','熱水の波'].includes(skill.name))s.lastFrontWaterRound=b.round;
 if(s.placementId==='E119'&&skill.name==='電磁障壁')s.barrierCastRound=b.round;
 const sequence=phaseSequences[s.placementId];
 if(s.phase===2&&sequence&&sequence.includes(skill.name)){
   const cursor=s.sequenceCursor??0,offset=sequence.findIndex((_,n)=>sequence[(cursor+n)%sequence.length]===skill.name);
   s.sequenceCursor=cursor+offset+1;
 }
 if(s.placementId==='E059'&&skill.basic&&skill.targets===3)s.lastRodRound=b.round;
 if(s.placementId==='E061'&&s.phase===2&&skill.basic&&skill.magic&&s.memoryCount>0)s.memoryCount--;
 if(['E131','E119'].includes(s.placementId)&&['源樹の樹皮','電磁障壁'].includes(skill.name)&&(e.skillUses?.[skill.id]??0)>1){
    const j=livingAdd(b,s.placementId==='E131'?'root':'battery',index);
    if(j>=0)retire(b,j,'expired');
 }
 if(skill.kind==='charge'){s.lastChargeRound=b.round;if(s.slashParry)s.parrySpent=false;}
 spendSpecialAttackModifier(e,skill);
}
export function specialCoverFor(b,target,actionId){
 if(!b.enemySpecialState)return -1;
 const old=b.enemySpecialState.specialCover;
 if(old?.actionId===actionId&&old.target===target)return old.coverer;
 const index=livingAdd(b,'cover',target);
 if(index<0||b.round!==b.enemies[index].redesignSpecialBornRound+1)return -1;
 b.enemySpecialState.specialCover={actionId,target,coverer:index};
 return index;
}
export function endSpecialCover(b,actionId){
 const old=b.enemySpecialState?.specialCover;
 if(old?.actionId!==actionId)return;
 retire(b,old.coverer,'expired');
 delete b.enemySpecialState.specialCover;
}

// A release requires the special mechanics check AND the independent boss
// ordinary-action readiness check. The authored placement set itself is not
// a release flag.
export const specialDesignPlacementIds=new Set([...Object.keys(shared),...Object.keys(gauges),
  ...Object.keys(splits),...Object.keys(summon),...Object.keys(predation),'E106']);
export const specialReleaseReady=new Set([
 'E050','E070','E086','E045','E047','E048','E059','E087','E061','E072','E073','E084',
 'E095','E106','E067','E090','E112','E119','E075','E096','E097','E103','E114','E120',
 'E121','E133','E142','E130','E131','E132','E137','E144','E145',
]);
