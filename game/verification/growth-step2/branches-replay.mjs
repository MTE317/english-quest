// Replays matched snapshots from optional-route natural campaigns. Never alters enemies, saves or live settings.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, collectBattleHits, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { observableBattle } from '../growth-step1/sim-policy.mjs';
import { branchAction } from './branches-policy.mjs';

export const ARMS={control:{},guard:{guard:true},alchemy:{alchemy:true},both:{guard:true,alchemy:true}};
const add=(obj,key,n=1)=>{obj[key]=(obj[key]??0)+n;};

export function replay(data, state, arm, seed, accuracy=.8) {
  const game=structuredClone(state.game),battle=structuredClone(state.battle);
  const boss=battle.enemies.find(e=>e.boss&&!e.bounty);
  assert(boss,'input must be a real pre-action boss state');
  assert(!battle.pending,'checkpoint should precede pending actions');
  const initialItems={...game.items};
  battle.rng=seed>>>0;
  const answers=seededRng(seed^0x871e42b3);
  let questions=0,correct=0,ticks=0,damage=0,enemyDamage=0;
  const stats={guardWindows:0,guarded:0,guardedDamageEvents:0,noStockAttackWindows:0,alchemyAttempts:0,alchemyUsed:0,alchemyApplied:0,spent:{}};
  const count=rows=>{
    for(const hit of rows){
      if(!hit.damage)continue;
      if(hit.target.side==='ally'){damage+=hit.damage;if(battle.allies[hit.target.i].redesignGuard?.through>=battle.round)add(stats,'guardedDamageEvents');}
      else enemyDamage+=hit.damage;
    }
  };
  while(!battle.result&&questions<300&&ticks++<1500) {
    let ready;
    count(collectBattleHits(battle,()=>{ready=nextTurn(data,game,battle);}));
    if(!ready)break;
    if(!prepareQuizAction(data,game,battle))continue;
    const actor=battle.turn.i;
    const options=actionOptions(data,game,battle,actor);
    const observed=observableBattle(game,battle,'expert');
    const base=chooseAction(data,game,observed,options,{supportAware:true});
    const action=branchAction(data,game,battle,options,base,ARMS[arm],stats);
    const item=data.items.get(action.itemId);
    const before=item?game.items[item.id]??0:0;
    const previousGuard=battle.allies[actor].redesignGuard;
    const markers=()=>(item?.effect==='alchemy_debuff'?[boss]:battle.allies)
      .map(e=>[e.alchemyEffects?.[item?.alchemyV2?.key]?.value??0,e.alchemyEffects?.[item?.alchemyV2?.key]?.turns??0]);
    const mark=markers();
    setPending(battle,action,{wordId:'synthetic-answer'});
    const ok=answers()<accuracy;
    correct+=Number(ok);questions++;
    count(collectBattleHits(battle,()=>resolvePending(data,game,battle,ok)));
    if(action.type==='redesignGuard'&&battle.allies[actor].redesignGuard!==previousGuard&&battle.allies[actor].redesignGuard)add(stats,'guarded');
    if(item) {
      const spent=before-(game.items[item.id]??0);
      if(spent>0)add(stats.spent,item.id,spent);
      if(action!==base&&item.alchemyV2){
        // A preserved item can still apply a real effect. Check action receipt and effect, not consumption only.
        const applied=markers().some(([v,t],i)=>v>mark[i][0]||v===mark[i][0]&&t>mark[i][1]);
        if(spent>0||applied||battle.log.at(-2)?.endsWith(item.name+'を使った'))add(stats,'alchemyUsed');
        if(applied)add(stats,'alchemyApplied');
      }
    }
  }
  const vital=(party,max,key)=>party.map(m=>m[key]+'/'+max(data,m));
  return {arm,outcome:battle.result??'censored',rounds:battle.round,questions,correct,damage,enemyDamage,bossHp:boss.hp,
    items:initialItems,entryHp:vital(state.game.party,maxHp,'hp'),entryMp:vital(state.game.party,maxMp,'mp'),
    hp:vital(game.party,maxHp,'hp'),mp:vital(game.party,maxMp,'mp'),ko:game.party.filter(m=>m.hp<=0).length,...stats};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const repeat=Number(process.env.REPLAYS??12);
  const files=process.argv.slice(2);
  assert(files.length&&Number.isSafeInteger(repeat)&&repeat>=1,'branches-replay.mjs star*.json; REPLAYS>=1');
  const data=await loadLiveData();
  const output=files.map(file=>{
    const {site,star,samples,horizon,runs}=JSON.parse(readFileSync(file,'utf8'));
    return {site,star,samples,horizon,runs:runs.map(r=>{
      const s=[...r.states].sort((a,b)=>b.floor-a.floor||a.battleNumber-b.battleNumber)[0];
      if(!s)return {seed:r.seed,notReached:true,battleHorizon:r.battles,halt:r.halt,preparation:r.preparation};
      const rows=Array.from({length:repeat},(_,i)=>{
        const seed=(Math.imul(i+1,0x9e3779b1)^r.seed^Math.imul(star,0x17539))>>>0;
        const control=replay(data,s,'control',seed);
        // An arm cannot diverge if its additional decision never becomes eligible
        // along the matching path. No skip is based on the outcome or damage.
        const guard=control.guardWindows?replay(data,s,'guard',seed):{...control,arm:'guard'};
        const alchemy=replay(data,s,'alchemy',seed);
        const both=alchemy.guardWindows?replay(data,s,'both',seed):{...alchemy,arm:'both'};
        return {seed,arms:[control,guard,alchemy,both]};
      });
      return {seed:r.seed,battleNumber:s.battleNumber,floor:s.floor,firstClear:r.firstClear,
        level:s.game.party.map(m=>m.lv),preparation:r.preparation,boss:s.battle.enemies.find(e=>e.boss&&!e.bounty)?.monsterId,rows};
    })};
  });
  process.stdout.write(JSON.stringify({repeat,accuracy:.8,output})+'\n');
}
