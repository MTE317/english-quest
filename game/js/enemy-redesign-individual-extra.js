// STEP4 supplementary individual conditions. Placement-specific boss actors
// remain owned by the STEP5 policy. All state is a JSON-safe battle snapshot.
import {bossActiveOrvasMark} from './enemy-redesign-bosses.js?v=enemy-redesign-runtime-3';
const live=e=>e?.hp>0&&!e.statuses?.petrify&&!e.redesignRetired&&!e.fled;
const state=e=>e.redesignIndividualExtraState??={};
const idOf=e=>e?.redesignIndividual&&!e.redesignBossPlacement?e.redesignIndividual:null;
const skillByName=(e,name)=>e.skillProfile?.skills?.find(s=>s.name===name);
const change=(e,name,patch)=>{const s=skillByName(e,name);if(s)Object.assign(s,patch);};
const cond=(e,name,patch)=>{const s=skillByName(e,name);if(s)s.when={...s.when,...patch};};
const noStatus=(e,n,status)=>{const s=skillByName(e,n);if(s)s.ailments=(s.ailments??[]).filter(a=>a.id!==status);};
const only=(options,name)=>options.filter(x=>x.skill.name===name);
const omit=(options,names)=>options.filter(x=>!names.includes(x.skill.name));
const prefer=(options,name)=>{const x=only(options,name);return x.length?x:options;};
const fallbackBasic=o=>o.filter(x=>x.skill.basic);
const requiredOrBasic=(options,name)=>{const candidate=only(options,name);return candidate.length?candidate:fallbackBasic(options);};
const fixTarget=(options,name,t)=>options.flatMap(x=>x.skill.name!==name?[x]:x.targets?.includes(t)?[{...x,targets:[t]}]:[]);
const patchOption=(options,name,patch)=>options.map(x=>x.skill.name===name?{...x,skill:{...x.skill,...patch}}:x);
const isPhysical=el=>['slash','pierce','blunt'].includes(el);
const actionKey=b=>[b.round,b.actionClock??0,b.enemyActionClock??0].join(':');
const availableIds=new Set(['S02','S03','S11','S14','S15','S16','S18','S20','S23','S24','S25','S26','S27','S28','S29','S30','S33','S35','S36','S37','S40','S41','S42','S43','S44','S48','S50','S51','S52','S53','S54','S55','S56','S57','S60','S61']);
// Root enables only the entries with all runtime hooks/functional tests.
export const individualExtraReleaseReady=new Set(['S02','S11','S14','S15','S18','S20','S23','S24','S26','S27','S28','S29','S30','S33','S35','S36','S37','S40','S42','S44','S48','S50','S51','S52','S53','S54','S55','S56','S57','S60','S61']);
export function applyIndividualExtra(enemy) {
  const id=idOf(enemy);
  if(!availableIds.has(id)||enemy.redesignIndividualExtra)return false;
  enemy.redesignIndividualExtra=true;
  // Current numeric values are carried forward. Only explicit accepted design
  // differences override them. S16 uses the original raw poison rate (.22),
  // not the older replacement profile that accidentally omitted the poison.
  switch(id){
    case 'S02':change(enemy,'深淵の囁き',{selector:'highestMagic'});cond(enemy,'深淵の囁き・拡散',{fromRound:2,targetLacks:'silence'});break;
    case 'S03':change(enemy,'深海の追牙',{ordinary:true,oncePerRound:true,conditionalPower:undefined,effect:{powerIfHitTargetHasAny:{ailments:['poison','toxic'],multiplier:1.2}}});break;
    case 'S14':change(enemy,'侵蝕の封印・拡散',{maxUses:1});cond(enemy,'侵蝕の封印・拡散',{fromRound:2,targetLacks:'seal'});break;
    case 'S15':noStatus(enemy,'変異毒棘・残滓','poison');break;
    case 'S16':change(enemy,'侵蝕パルス・残滓',{ailments:[{id:'poison',rate:.22}]});cond(enemy,'侵蝕パルス・残滓',{targetHas:'weaken',targetLacks:'poison'});break;
    case 'S18':change(enemy,'零界封縛・拡散',{maxUses:1});cond(enemy,'零界封縛・拡散',{targetLacks:'seal'});break;
    case 'S24':cond(enemy,'絡みつく腕',{targetLacks:'bind'});cond(enemy,'束ねた槍',{targetHas:'bind'});break;
    case 'S25':change(enemy,'隔膜の守り',{coverHits:1,ordinary:true,maxUses:1});break;
    case 'S41':change(enemy,'聖樹の庇護',{coverHits:1,ordinary:true,maxUses:1});break;
    case 'S43':change(enemy,'金角の守り',{coverHits:1,ordinary:true,maxUses:1});break;
    case 'S42':noStatus(enemy,'氷紋の印','freeze');noStatus(enemy,'紋章の光','freeze');break;
    case 'S48':change(enemy,'水鏡の狙撃',{selector:'highestMagic'});break;
    case 'S50':change(enemy,'虚無の光輪',{element:'none'});break;
    case 'S52':noStatus(enemy,'星屑散らし','paralysis');break;
    case 'S54':change(enemy,'重殻の守り',{coverHits:1,maxUses:1,ordinary:true});break;
    case 'S61':cond(enemy,'狂い鐘',{targetLacks:'confusion'});break;
  }
  return true;
}
/** Each real opportunity, including a blocked one, advances the individual clock. */
export function beginIndividualExtraOpportunity(b,index){
  const e=b.enemies[index];if(!e?.redesignIndividualExtra)return;
  const s=state(e),id=idOf(e),r=b.round;
  s.opportunity=(s.opportunity??0)+1;
  if(s.round!==r){s.round=r;s.roundOpportunities=0;}
  s.roundOpportunities++;
  if(id==='S11'){
    const value=e.buffs?.str?.[0]??0,turns=e.buffs?.str?.[1]??0;
    const buffed=value>0&&(value>(s.strBuff?.value??0)||turns>(s.strBuff?.turns??0));
    s.solferReady=Boolean(buffed&&b.enemies.some((u,j)=>j!==index&&live(u)));
    s.strBuff={value,turns};
  }
  if(id==='S28'&&e.statuses?.stun)s.rugmeaStep=0;
  if(id==='S50'&&s.olmeaReady){
    if(e.statuses?.silence||s.olmeaDue!=null&&s.olmeaDue<s.opportunity){s.olmeaReady=false;s.olmeaUsed=true;}
    else s.olmeaDue=s.opportunity;
  }
}
const nextOpportunity=(s,n)=>s.lastSkill===n&&s.lastSkillOpportunity===s.opportunity-1;
const previousHit=(s,n)=>s.hits?.[n]?.opportunity===s.opportunity-1?s.hits[n]:null;
/** Actual command use, not loadout or recommendation. */
export function recordIndividualExtraPlayerSkill(b,actor,{physicalSkill=false}={}){
  if(physicalSkill)(b.redesignIndividualPhysicalSkills??={})[actor]=b.redesignPlayerActions??0;
}
/** The direct player action is keyed to the action clock, so multi-hit HP
 * damage is aggregated and temporary one-hit defenses survive all its hits. */
export function recordIndividualExtraPlayerHit(b,index,{element,elements=[element],magic,damage=0,landed=false,evaded=false}={}){
  const e=b.enemies[index];if(!e?.redesignIndividualExtra)return;
  const s=state(e),id=idOf(e),key=actionKey(b);
  if(id==='S35'&&evaded&&!s.garekUsed)s.garekReady=true;
  if(!landed)return;
  if(id==='S23'){
    if(s.zelnaReadyAt&&s.zelnaReadyAt!==key){s.zelnaConsumedAt=key;s.zelnaUsed=true;}
    else if(!s.zelnaReadyAt&&!s.zelnaUsed&&!magic&&damage>0)s.zelnaReadyAt=key;
  }
  if(id==='S26'&&damage>0&&!s.milgaUsed){
    if(s.milgaDamageAction!==key){s.milgaDamageAction=key;s.milgaDamage=0;}
    s.milgaDamage+=damage;if(s.milgaDamage>=e.maxHp*.25)s.milgaReady=true;
  }
  if(id==='S27'&&damage>0&&elements.includes('ice')&&s.lastSkill==='発火拳')s.gilzaCold=true;
  if(id==='S50'&&magic&&!s.olmeaUsed)s.olmeaReady=true;
  if(id==='S56'&&damage>0&&elements.some(isPhysical)&&!s.balgoaUsed)s.balgoaReady=true;
}
export function individualExtraStatBonus(b,e,key){
  const s=e?.redesignIndividualExtraState;
  if(idOf(e)!=='S23'||key!=='def'||!s?.zelnaReadyAt)return 0;
  const action=actionKey(b);
  if(s.zelnaReadyAt===action)return 0;
  // Consumption is on the first later landed direct action, even magic.
  // Every component of that same action still uses the one snapshot.
  return (!s.zelnaUsed||s.zelnaConsumedAt===action)?.2:0;
}
// Called at the actual special-action reservation, before any subsequent
// incoming command. Breaking the mark does not restore Gracel's lost cover.
export function recordIndividualExtraPredationMark(b,target){
  const e=b.enemies[target];if(!e?.redesignIndividualExtra)return;
  const id=idOf(e),s=state(e);
  if(id==='S54'){s.graselMarked=true;delete e.redesignCover;}
  if(id==='S55')s.nexaMarkedRound=b.round;
}
export function recordIndividualExtraStatus(e,id,{ended=false}={}){
  if(!e?.redesignIndividualExtra)return;
  const s=state(e),kind=idOf(e);
  if(kind==='S33'&&id==='silence'&&ended&&!s.eldoraUsed)s.eldoraReady=true;
  if(kind==='S53'&&id==='seal'&&!ended&&!s.zelnakSealUsed)s.zelnakSealReady=true;
}
export function recordIndividualExtraEnemySkill(b,index,skill){
  const e=b.enemies[index];if(!e?.redesignIndividualExtra||!skill?.name)return;
  const s=state(e),id=idOf(e),n=skill.name;
  s.lastSkill=n;s.lastSkillOpportunity=s.opportunity;
  (s.roundSkills??={})[n]=b.round;
  if(id==='S03'&&n==='深海の追牙')delete s.morayPending;
  if(id==='S11')s.solferReady=false;
  if(id==='S20'&&n==='異光の穿孔'){s.zenrakBoostedThisAction=Boolean(skill.physicalHitBonus);s.zenrakAim=false;}
  if(id==='S26'&&n==='逆鱗砕き'&&s.milgaReady){s.milgaUsed=true;s.milgaReady=false;}
  if(id==='S27'&&n==='発火拳')s.gilzaCold=false;
  if(id==='S28'){
    if(n==='水牙')s.rugmeaStep=1;
    else if(n==='岩殻突き'&&s.rugmeaStep===1)s.rugmeaStep=2;
    else if(n==='双頭の波')s.rugmeaStep=0;
  }
  if(id==='S33'&&n==='文字の渦'&&s.eldoraReady){s.eldoraUsed=true;s.eldoraReady=false;s.eldoraRainRound=b.round+1;}
  if(id==='S35'&&n==='隙間抜け'&&s.garekReady){s.garekUsed=true;s.garekReady=false;}
  if(id==='S50'&&n==='虚無の光輪'&&s.olmeaReady){s.olmeaUsed=true;s.olmeaReady=false;}
  if(id==='S51'){
    if(!s.lunaxStage&&n==='冥星')s.lunaxStage=1;
    else if(s.lunaxStage===1&&n==='星眼の光条')s.lunaxStage=2;
    else if(s.lunaxStage===2)s.lunaxStage=3;
    else if(s.lunaxStage===1&&n!=='冥星')s.lunaxStage=3;
  }
  if(id==='S36'&&n==='虚ろな波動'&&s.egraPendingToken){s.egraUsedToken=s.egraPendingToken;delete s.egraPendingToken;}
  if(id==='S56'&&n==='重なる衝波'&&s.balgoaReady){s.balgoaUsed=true;s.balgoaReady=false;}
}
export function recordIndividualExtraEnemyHit(b,index,skill,target,{landed=false,damage=0,evaded=false,statusApplied=[]}={}){
  const e=b.enemies[index];if(!e?.redesignIndividualExtra||!skill?.name)return;
  const s=state(e),id=idOf(e),n=skill.name;
  const hit={opportunity:s.opportunity,roundOpportunity:s.roundOpportunities,round:b.round,clock:b.redesignPlayerActions??0,target,landed,damage,evaded,statusApplied:[...statusApplied]};
  const old=s.hits?.[n];if(!old||old.opportunity!==s.opportunity||!old.landed)(s.hits??={})[n]=hit;
  if(id==='S03'&&n==='深海の追牙・前兆'&&landed)s.morayPending=hit;
  if(id==='S14'&&n==='侵蝕の封印')s.shivraSeal={round:b.round,success:statusApplied.includes('seal')};
  if(id==='S20'&&n==='異光の穿孔'&&evaded&&!s.zenrakBoostedThisAction)s.zenrakAim=true;
  if(id==='S44'&&n==='霜羽の矢'&&evaded)s.ceresRainFrom=b.round+1;
  if(id==='S61'&&n==='狂い鐘'&&statusApplied.includes('confusion'))s.nocteConfusion={round:b.round,target};
}
/** Pure candidate projection except the named 'lose one candidate' mechanic.
 * The battle engine calls this on the actual turn after legality filters. */
export function individualExtraPolicy(b,index,options,fallback=(_b,_index,opts)=>opts){
  const e=b.enemies[index],id=idOf(e);
  if(!e?.redesignIndividualExtra)return fallback(b,index,options);
  const s=state(e),r=b.round,used=name=>s.roundSkills?.[name]===r;
  const targeted=(setup,follow,{status=null,elapsed=false}={})=>{
    const hit=previousHit(s,setup);
    if(!hit?.landed||status&&!b.allies[hit.target]?.statuses?.[status]||elapsed&&(b.redesignPlayerActions??0)<=hit.clock)
      return omit(options,[follow]);
    const candidate=only(fixTarget(options,follow,hit.target),follow);
    return candidate.length?candidate:omit(options,[follow]);
  };
  switch(id){
    case 'S02':if(used('深淵の囁き'))return omit(options,['深淵の囁き・拡散']);if(used('深淵の囁き・拡散'))return omit(options,['深淵の囁き']);return options;
    case 'S03':{
      // A real predecessor must have struck a poisoned target, not a
      // poison elsewhere in the party. Both toxic/poison are permitted.
      const hit=s.morayPending;
      if(!hit?.landed||(b.redesignPlayerActions??0)<=hit.clock)return omit(options,['深海の追牙']);
      if(!['poison','toxic'].some(x=>b.allies[hit.target]?.statuses?.[x])){
        delete s.morayPending;return omit(options,['深海の追牙']);
      }
      const c=only(fixTarget(options,'深海の追牙',hit.target),'深海の追牙');return c.length?c:omit(options,['深海の追牙']);
    }
    case 'S11':return s.solferReady?prefer(options,'日輪の一閃'):omit(options,['日輪の一閃']);
    case 'S14':{
      const prior=s.shivraSeal;
      if(prior?.round===r-1&&!prior.success&&only(options,'侵蝕の封印・拡散').length)return only(options,'侵蝕の封印・拡散');
      options=omit(options,['侵蝕の封印・拡散']);
      return options.map(o=>{
        if(o.skill.name!=='侵蝕の封印')return o;
        const t=o.targets?.filter(j=>Object.hasOwn(b.redesignIndividualPhysicalSkills??{},j)).sort((a,z)=>b.redesignIndividualPhysicalSkills[z]-b.redesignIndividualPhysicalSkills[a]||a-z);
        return t?.length?{...o,targets:t,skill:{...o.skill,selector:'ordered'}}:o;
      });
    }
    case 'S15':return targeted('変異毒棘','変異毒棘・残滓');
    case 'S18':
      if(s.opportunity===1)return prefer(omit(options,['零界封縛・拡散']),'零界封縛');
      return b.enemies.some((u,j)=>j!==index&&u.hp<=0&&!u.redesignDerived&&!u.redesignRetired)?prefer(options,'零界封縛・拡散'):omit(options,['零界封縛・拡散']);
    case 'S20':return s.zenrakAim?patchOption(options,'異光の穿孔',{physicalHitBonus:.10}):options;
    case 'S24':{
      const hit=s.hits?.['絡みつく腕'];
      if(hit?.round===r-1&&hit.landed&&b.allies[hit.target]?.statuses?.bind){
        const choice=only(fixTarget(options,'束ねた槍',hit.target),'束ねた槍');
        // Original 2-target skill must retain its legal count when two
        // bound targets exist; lead with the prior one, then the rest.
        if(choice.length){
          const original=only(options,'束ねた槍')[0];
          return [{...original,targets:[hit.target,...original.targets.filter(t=>t!==hit.target)],skill:{...original.skill,selector:'ordered'}}];
        }
      }
      return omit(options,['束ねた槍']);
    }
    case 'S26':return s.milgaReady&&!s.milgaUsed?prefer(patchOption(options,'逆鱗砕き',{power:skillByName(e,'逆鱗砕き').power*1.2}),'逆鱗砕き'):options;
    case 'S27':
      return nextOpportunity(s,'発火拳')?prefer(options,s.gilzaCold?'束ね拳':'爆炎の抱擁'):omit(options,['爆炎の抱擁']);
    case 'S28':return requiredOrBasic(options,['水牙','岩殻突き','双頭の波'][s.rugmeaStep??0]);
    case 'S29':{
      const hit=previousHit(s,'裂時突き');
      if(s.roundOpportunities===1)return prefer(omit(options,['断片の刃']),'裂時突き');
      return hit?.landed&&hit.roundOpportunity===1?prefer(fixTarget(options,'断片の刃',hit.target),'断片の刃'):prefer(omit(options,['断片の刃']),'裂時突き');
    }
    case 'S30':{
      const target=bossActiveOrvasMark(b);
      if(target!=null){
        const away=options.map(o=>o.targets?.some(t=>t!==target)?{...o,targets:o.targets.filter(t=>t!==target)}:o);
        return away;
      }
      if(used('空間斬り'))options=omit(options,['永刻の波']);
      if(used('永刻の波'))options=omit(options,['空間斬り']);
      return options;
    }
    case 'S33':
      if(s.eldoraReady)return prefer(omit(options,['紙片の嵐']),'文字の渦');
      return r<(s.eldoraRainRound??0)?omit(options,['紙片の嵐']):options;
    case 'S35':return s.garekReady&&!s.garekUsed?patchOption(options,'隙間抜け',{penetration:.15}):options;
    case 'S36':{
      const partnerIndex=b.enemies.findIndex(u=>u.redesignIndividual==='S35'&&live(u));
      const hit=b.enemies[partnerIndex]?.redesignIndividualExtraState?.hits?.['隙間抜け'];
      if(hit?.landed&&(hit.round===r||hit.round===r-1)){
        const c=only(fixTarget(options,'虚ろな波動',hit.target),'虚ろな波動');
        const token=partnerIndex+':'+hit.opportunity;
        if(c.length&&s.egraUsedToken!==token){s.egraPendingToken=token;return c;}
      }
      return options;
    }
    case 'S37':return r===2?omit(options,['天地逆転']):options;
    case 'S40':
      if(r===1&&s.roundOpportunities===1)return prefer(options,'閃光突き');
      options=omit(options,['閃光突き']);
      return previousHit(s,'閃光突き')?.landed?prefer(options,'暁の角'):options;
    case 'S42':return targeted('氷紋の印','紋章の光');
    case 'S43':return nextOpportunity(s,'金角の守り')?prefer(options,'大地の蹄'):options;
    case 'S44':{
      if(r<(s.ceresRainFrom??0))options=omit(options,['氷羽の雨']);
      return previousHit(s,'霜羽の矢')?.evaded?prefer(options,'白翼の閃光'):options;
    }
    case 'S48':return options;
    case 'S50':return s.olmeaReady&&!s.olmeaUsed?prefer(options,'虚無の光輪'):omit(options,['虚無の光輪']);
    case 'S51':
      if(!s.lunaxStage)return prefer(options,'冥星');
      if(s.lunaxStage===1)return prefer(options,'星眼の光条');
      if(s.lunaxStage===2&&s.hits?.['冥星']?.landed&&s.hits?.['星眼の光条']?.landed)return prefer(options,'黒星の雨');
      return s.lunaxStage===2?omit(options,['黒星の雨']):options;
    case 'S52':return previousHit(s,'雷胞子')?.landed?prefer(options,'星屑散らし'):options;
    case 'S53':
      if(s.zelnakSealReady&&only(options,'虚空の渦').length){s.zelnakSealReady=false;s.zelnakSealUsed=true;options=omit(options,['虚空の渦']);}
      return nextOpportunity(s,'暗弾')?prefer(options,'異孔の波動'):options;
    case 'S54':return s.graselMarked?requiredOrBasic(options,'殻突き'):options;
    case 'S55':return s.nexaMarkedRound===r?omit(options,['星間狙撃']):options;
    case 'S56':return s.balgoaReady&&!s.balgoaUsed?prefer(patchOption(options,'重なる衝波',{power:skillByName(e,'重なる衝波').power*1.15}),'重なる衝波'):options;
    case 'S60':return used('歪音')?options:options.map(o=>{
      if(o.skill.name!=='歪音')return o;
      const fearful=o.targets?.filter(t=>b.allies[t]?.statuses?.fear&&(b.allies[t].redesignStatusClock?.fear??-1)<(b.redesignPlayerActions??0));
      return {...o,...(fearful?.length?{targets:fearful}:{}),skill:{...o.skill,conditionalAfterStatus:{ids:['fear'],multiplier:1.2}}};
    });
    case 'S61':{
      const hit=s.nocteConfusion;
      if(hit?.round===r)options=omit(options,['怯えの残響']);
      if(hit?.round===r-1)options=options.flatMap(x=>x.skill.name!=='狂い鐘'?[x]:(x.targets?.filter(t=>t!==hit.target).length?[{...x,targets:x.targets.filter(t=>t!==hit.target)}]:[]));
      return options;
    }
    default:return fallback(b,index,options);
  }
}
