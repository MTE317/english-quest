// STEP2 policy replay; adapted from the historical night-audit replay. No player or enemy values are created or tuned here.
import { actionOptions, battleMaxHp, collectBattleHits, enemyIntent, nextTurn, prepareQuizAction, resolvePending, setPending, targetKind, enemyCanAct, forcedTauntTarget, expandedChoices } from '../../js/battle.js';
import {choiceAllowed} from './policy.mjs';
import { effectiveSkill } from '../../js/growth.js';
import { skillCuresPetrify } from '../../js/skill-cure-targets.js';
import { maxMp } from '../../js/character.js';
import { useItemOutsideBattle } from '../../js/dungeon.js';
import { chooseAction, rngFor } from '../../../sim/balance.mjs';
function branchAction(data, game, battle, options, base, variant) {
 const i=battle.turn.i;
 if(!variant.guard||!(base.type==='attack'||base.type==='skill'&&['attack','status','fixed_damage','delayed'].includes(data.skills.get(base.skillId)?.kind))) return base;
 if(game.party[i].hp/battleMaxHp(data,game,battle,i)>.65||(battle.allies[i].redesignGuard?.through??0)>=battle.round)return base;
 return battle.enemies.some(e=>e.hp>0&&enemyIntent(data,e,battle.round).warning&&e.redesignCharge?.skill.showTarget&&e.redesignCharge.targets.includes(i))?{type:'redesignGuard'}:base;
}

export function seedFor(...values) {
  return [...values.join(':')].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
}
export function remaining(data,g,b=null) {
  const hp=g.party.reduce((n,m)=>n+Math.max(0,m.hp),0);
  const mp=g.party.reduce((n,m)=>n+Math.max(0,m.mp),0);
  const hpMax=g.party.reduce((n,m,i)=>n+(b?battleMaxHp(data,g,b,i):0),0);
  return {hp,mp,hpMax:b?hpMax:null,mpMax:g.party.reduce((n,m)=>n+maxMp(data,m),0),down:g.party.filter(m=>m.hp<=0).length};
}
export function emptyCost() {
  return {hpSpent:0,mpSpent:0,itemsUsed:0,alchemyUsed:0,knockouts:0,guards:0,blocked:0,incapacitations:0,weaknessHits:0,resistedHits:0,itemCounts:{}};
}
export function consumeCost(data,cost,before,after) {
  for (const [id,n] of Object.entries(before)) {
    const used=Math.max(0,n-(after[id]??0));
    if(!used)continue;
    cost.itemsUsed+=used;
    cost.itemCounts[id]=(cost.itemCounts[id]??0)+used;
    if(data.items.get(id)?.alchemyV2)cost.alchemyUsed+=used;
  }
}
export function combinedCost(to,from) {
  for(const k of Object.keys(emptyCost()).filter(k=>k!=='itemCounts'))to[k]+=from[k]??0;
  for(const [k,n] of Object.entries(from.itemCounts??{}))to.itemCounts[k]=(to.itemCounts[k]??0)+n;
}

const firstLive=b=>b.enemies.findIndex(enemyCanAct);
const inputNeedsSelection=x=>Boolean(x?.itemChoices?.length||x?.civicItems?.length||x?.natureChoices?.length);
export function ensureAction(data,g,b,options,action) {
  const i=b.turn.i;
  const forced=forcedTauntTarget(data,b,i,action,g.party[i]);
  const live=j=>b.enemies[j]&&enemyCanAct(b.enemies[j]);
  if(action.type==='attack'||action.type==='landing'){
    const target=forced??(live(action.target)?action.target:firstLive(b));
    return live(target)?{...action,target}:null;
  }
  if(action.type!=='skill'&&action.type!=='item')return action;
  const skill=action.type==='skill'?[...options.skills,...(options.ultimates??(options.ultimate?[options.ultimate]:[]))].find(x=>x.skill.id===action.skillId):null;
  if(action.type==='skill'&&!choiceAllowed(skill))return null;
  if(action.type==='item'&&!choiceAllowed(options.items.find(x=>x.item.id===action.itemId)))return null;
  const resolved=skill?effectiveSkill(data,g.party[i],skill.skill):null;
  const expanded=resolved?expandedChoices(data,g,b,i,resolved):null;
  if(expanded){
    const affordable=expanded.filter(o=>o.cost+(o.fields.variant==='split'?1:0)<=g.party[i].mp);
    const choice=affordable.find(o=>o.fields.target===action.target&&!o.fields.variant)??affordable.find(o=>!o.fields.variant)??affordable[0];
    if(!choice)return null;
    action={...action,...choice.fields};
    // Complete choices have the same validated fields as the browser.
    if(choice.complete && (forced==null||choice.fields.target===forced))return action;
    if(choice.complete)return null;
  }
  if(skill?.elements?.length&&!skill.elements.includes(action.element)) {
    action={...action,element:skill.elements.find(el=>b.enemies.some(e=>enemyCanAct(e)&&(e.weak?.includes(el)||e.strongWeak?.includes(el))))??skill.elements[0]};
  }
  const kind=targetKind(data,action,g.party[i],b);
  if(kind==='enemy'||kind==='enemies') {
    const valid=j=>live(j)&&!skill?.targetReasons?.[j]&&(forced==null||j===forced);
    if(resolved?.effect.select_targets){
      const indices=b.enemies.flatMap((_,j)=>valid(j)?[j]:[]);
      const target=valid(action.target)?action.target:indices[0];
      const targets=[target,...indices.filter(j=>j!==target)].slice(0,resolved.effect.target_limit);
      return indices.length?{...action,target,targets}:null;
    }
    const j=valid(action.target)?action.target:b.enemies.findIndex((_,j)=>valid(j));
    return j>=0?{...action,target:j}:null;
  }
  if(kind==='ally'||kind==='ko_ally') {
    const valid=j=>g.party[j]&&!skill?.allyTargetReasons?.[j]&&(kind==='ally'
      ?g.party[j].hp>0&&(!resolved?.effect.master||!b.allies[j].statuses.petrify||skillCuresPetrify(data,resolved))
      :g.party[j].hp<=0&&!b.allies[j].statuses?.petrify);
    const fallback=g.party.map((m,j)=>({j,ratio:m.hp/battleMaxHp(data,g,b,j)})).filter(x=>valid(x.j)).sort((a,z)=>a.ratio-z.ratio||a.j-z.j)[0]?.j??-1;
    const j=valid(action.target)?action.target:fallback;
    return j>=0?{...action,target:j}:null;
  }
  return action;
}

export function runBattle(data,g,b,seed,accuracy,profile,{maxQuestions=300,priorityDiagnostic=null,onAction=null,onStatusEnter=null,beforeResolve=null,onHit=null,actionPolicy=null}={}) {
  const answers=rngFor(seed^0x5f3759df);
  const cost=emptyCost(), advanced=profile!=='beginner', expert=profile==='advanced'||profile==='completionist';
  const entry=remaining(data,g,b);
  const extra={guardWindows:0,alchemyAttempts:0,alchemyUsed:0};
  let visibleWarningInputs=0, warningGuardReplacements=0;
  let questions=0,correct=0,initialHpLost=0,enemyActions=0,firstQuestion=false,ticks=0;
  const blacklisted=new Set(), openingOrder=priorityDiagnostic?[]:null;
  let enemiesBeforeFirstAlly=0, beforeFirstInputHpLost=0, beforeFirstInputKnockouts=0, firstInputStarted=false;
  function observe(fn,hasItem=false) {
    const round=b.round, hp=g.party.map(m=>m.hp),mp=g.party.map(m=>m.mp), items=hasItem?{...g.items}:null;
    const prior=b.log.slice();
    const statuses=onStatusEnter?[b.allies,b.enemies].map(side=>side.map(unit=>new Set(Object.keys(unit.statuses??{})))):null;
    let result;
    for (const hit of collectBattleHits(b,()=>{result=fn();})) {
      onHit?.(hit);
      if (hit.target.side!=='enemy'||hit.source?.side!=='ally')continue;
      if (['weak','strongWeak'].includes(hit.effectiveness))cost.weaknessHits++;
      if (['resist','immune'].includes(hit.effectiveness))cost.resistedHits++;
    }
    if(statuses)for(const [side,units] of [b.allies,b.enemies].entries())for(const [slot,unit] of units.entries())
      for(const id of Object.keys(unit.statuses??{}))if(!statuses[side][slot]?.has(id))onStatusEnter({side:side?'enemy':'ally',slot,id});
    let overlap=Math.min(prior.length,b.log.length);
    while (overlap>0&&!prior.slice(-overlap).every((line,i)=>line===b.log[i]))overlap--;
    for(const line of b.log.slice(overlap))if(/で動けない|で攻撃が乱れた！/.test(line))cost.incapacitations++;
    for (const [i,m] of g.party.entries()) {
      const lost=Math.max(0,hp[i]-m.hp);
      cost.hpSpent+=lost;cost.mpSpent+=Math.max(0,mp[i]-m.mp);
      if(!firstQuestion||round<=1)initialHpLost+=lost;
      if(priorityDiagnostic&&!firstInputStarted){
        beforeFirstInputHpLost+=lost;
        if(hp[i]>0&&m.hp<=0)beforeFirstInputKnockouts++;
      }
      if(hp[i]>0&&m.hp<=0)cost.knockouts++;
    }
    if(items)consumeCost(data,cost,items,g.items);
    return result;
  }
  while(!b.result&&questions<maxQuestions&&ticks++<maxQuestions*6+200){
    const turn=observe(()=>nextTurn(data,g,b,{onEnemyAction:(enemyOrIndex,name)=>{
      enemyActions++;
      if(priorityDiagnostic&&!firstQuestion)enemiesBeforeFirstAlly++;
      if(openingOrder&&b.round===1)openingOrder.push({side:'enemy',id:(Number.isInteger(enemyOrIndex)?b.enemies[enemyOrIndex]:enemyOrIndex)?.monsterId,name});
    }}));
    if(!turn)break;
    if(!observe(()=>prepareQuizAction(data,g,b)))continue;
    const i=b.turn.i, raw=actionOptions(data,g,b,i), key=id=>[i,id].join(':');
    const options={...raw,skills:raw.skills.filter(x=>!blacklisted.has(key(x.skill.id))&&!inputNeedsSelection(x))};
    let action=chooseAction(data,g,b,options,{supportAware:advanced});
    if(advanced&&['attack','skill'].includes(action.type)&&(!action.skillId||['attack','status','fixed_damage','delayed'].includes(data.skills.get(action.skillId)?.kind))&&g.party[i].hp/battleMaxHp(data,g,b,i)>.65){
      const taunt=options.skills.find(x=>!x.reason&&x.skill.effect.rules?.taunt&&x.skill.kind==='status');
      const target=b.enemies.findIndex(e=>e.hp>0&&e.boss&&!e.statuses?.taunt);
      if(taunt&&target>=0&&!taunt.targetReasons?.[target])action={type:'skill',skillId:taunt.skill.id,target};
    }
    action=branchAction(data,g,b,options,action,{guard:expert,alchemy:false},extra);
    const attackUltimate=(options.ultimates??[]).find(x=>!x.reason&&!blacklisted.has(key(x.skill.id))&&x.skill.kind==='attack');
    if(expert&&attackUltimate && ['attack','skill'].includes(action.type)&&
      (action.type==='attack'||data.skills.get(action.skillId)?.kind==='attack')&&b.enemies.some(e=>e.hp>0&&e.boss)) {
      const ultimate=ensureAction(data,g,b,options,{type:'skill',skillId:attackUltimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0&&e.boss)});
      if(ultimate)action=ultimate;
    }
    action=ensureAction(data,g,b,options,action)??ensureAction(data,g,b,options,{type:'attack',target:firstLive(b)})??{type:'redesignGuard'};
    // Opt-in STEP6 controlled policy tests. Ordinary STEP5 calls use the unchanged action above.
    if(priorityDiagnostic?.guardOpening&&b.round===1&&b.enemies.some(e=>e.boss&&!e.bounty)&&['attack','skill'].includes(action.type)){
      const skill=action.skillId&&data.skills.get(action.skillId);
      if(!skill||['attack','fixed_damage','delayed'].includes(skill.kind))action={type:'redesignGuard'};
    }
    if(priorityDiagnostic?.guardOnVisibleWarning && b.enemies.some(e=>e.hp>0&&enemyIntent(data,e,b.round).warning)){
      visibleWarningInputs++;
      const skill=action.skillId&&data.skills.get(action.skillId);
      const existingGuard=b.allies[i].redesignGuard;
      if(['attack','skill'].includes(action.type)&&(!skill||['attack','fixed_damage','delayed'].includes(skill.kind))
          &&g.party[i].hp/battleMaxHp(data,g,b,i)<.70&&!(existingGuard?.through>=b.round)){
        action={type:'redesignGuard'};
        warningGuardReplacements++;
      }
    }
    if(priorityDiagnostic?.prioritizeBoss&&['attack','skill'].includes(action.type)){
      const skill=action.skillId&&data.skills.get(action.skillId);
      const boss=b.enemies.findIndex(e=>e.hp>0&&e.boss&&!e.bounty);
      if(boss>=0&&(!skill||['attack','fixed_damage','delayed'].includes(skill.kind)))
        action=ensureAction(data,g,b,options,{...action,target:boss})??action;
    }
    if(actionPolicy){
      const candidate=actionPolicy({data,game:g,battle:b,options,action,slot:i});
      if(candidate)action=ensureAction(data,g,b,options,candidate)??action;
    }
    if(openingOrder&&b.round===1)openingOrder.push({side:'ally',slot:i,action:action.type});
    firstInputStarted=true;
    setPending(b,action,{wordId:'step5-verification-only'});
    const ok=answers()<accuracy;
    beforeResolve?.({correct:ok,action,slot:i});
    const alchemyBefore=cost.alchemyUsed, priorAction=onAction?b.allies[i].advancedAction:null;
    const result=observe(()=>resolvePending(data,g,b,ok),action.type==='item'||action.type==='skill');
    if(result?.blocked){
      cost.blocked++;
      if(action.type!=='skill')throw Error('Blocked non-skill: '+result.blocked);
      blacklisted.add(key(action.skillId));
      // Selection-time validation does not represent a completed player turn.
      // The seeded answer is still counted because the rejection is discovered after submission.
    }
    if(onAction)onAction({type:action.type,skillId:action.skillId,itemId:action.itemId,correct:ok,blocked:Boolean(result?.blocked),verifiedExecution:b.allies[i].advancedAction!==priorAction&&Boolean(b.allies[i].advancedAction?.executed),slot:i});
    questions++;correct+=Number(ok);firstQuestion=true;
    if(action.type==='redesignGuard')cost.guards++;
    extra.alchemyUsed+=cost.alchemyUsed-alchemyBefore;
  }
  const ending=remaining(data,g,b);
  return {...cost,enemyActions,...(priorityDiagnostic?{enemiesBeforeFirstAlly,openingOrder,beforeFirstInputHpLost,beforeFirstInputKnockouts,beforeFirstInputHpLostPct:entry.hpMax?100*beforeFirstInputHpLost/entry.hpMax:null,visibleWarningInputs,warningGuardReplacements}:{}),rounds:b.round,questions,correct,
    outcome:b.result==='win'?'win':b.result==='lose'?'loss':b.result==='fled'?'fled':'timeout',
    initialDamagePct:entry.hpMax?100*initialHpLost/entry.hpMax:null,initialHpLost,
    hpBefore:entry.hp,hpAfter:ending.hp,hpMax:ending.hpMax,mpBefore:entry.mp,mpAfter:ending.mp,mpMax:ending.mpMax,
    hpRemainingPct:ending.hpMax?100*ending.hp/ending.hpMax:null,mpRemainingPct:ending.mpMax?100*ending.mp/ending.mpMax:null,endingKnockouts:ending.down};
}

// Existing inventory only; largest value where appropriate. Early/standard/expert policy is not S-stage.
export function useInterBattleItems(data,g,profile,cost,maxHp) {
  if(profile==='beginner')return;
  const order=ids=>Object.keys(g.items).filter(id=>g.items[id]>0&&ids.includes(data.items.get(id)?.effect))
    .sort((a,b)=>data.items.get(b).value-data.items.get(a).value||a.localeCompare(b));
  const use=(id,i)=>{
    const before={...g.items};
    useItemOutsideBattle(data,g,id,i);
    consumeCost(data,cost,before,g.items);
  };
  for(const [i,m] of g.party.entries()) {
    const revive=order(['revive_pct'])[0];
    if(m.hp<=0&&revive)use(revive,i);
    if(m.hp<=0)continue;
    const hp=order(['heal_hp','heal_hp_pct'])[0], mp=order(['heal_mp','heal_mp_pct'])[0];
    if(hp&&m.hp<maxHp(data,m)*(profile==='expert'?.65:.53))use(hp,i);
    if(mp&&m.mp<maxMp(data,m)*(profile==='expert'?.40:.30))use(mp,i);
  }
}
