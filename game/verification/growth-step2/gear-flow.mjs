import { canEquip, computeStats, equipmentAttackPreview, gearDef, SLOTS, slotAcceptsGear } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { skillWeaponBlock } from '../../js/growth.js';
import { returnItems } from '../../js/dungeon.js';
import { availableAlchemyRecipes, brew, canBrew, enhanceQuote } from '../legacy-adventure-v3/workshop.js';
import { availableStones } from '../../js/workshop-materials.js';

const round = n => Math.round(n*1000)/1000;
const blockedSkills=(data,member)=>{
  const l=member.loadout??{};
  return [...(l.actions??[]),...(l.passives??[]),l.ultimate].filter(id=>data.skills.has(id))
    .flatMap(id=>{const reason=skillWeaponBlock(data,member,data.skills.get(id));return reason?[{id,reason}]:[];});
};
function stats(data,member){
  const raw=computeStats(data,member), atk=equipmentAttackPreview(data,member,raw);
  const result={};
  for(const key of ['str','dex','mag','mnd','def','res','spd','luk','hp','mp'])if(Number.isFinite(raw[key]))result[key]=round(raw[key]);
  for(const key of ['normal','subNormal','spell','heal'])if(Number.isFinite(atk[key]))result[key]=round(atk[key]);
  return result;
}
function score(stats,slot,job){
  const n=key=>stats[key]??0;
  if(slot==='weapon')return job==='white_mage'?n('heal'):job==='black_mage'||job==='elementalist'?n('spell'):n('normal')+n('subNormal');
  return n('def')+n('res')+n('hp')*.2;
}
function snapshot(data,member,slot,item,plan){
  const equip={...member.equip,[slot]:item};
  if(plan.returned)equip.offhand=null;
  return {...member,equip};
}
function quote(data,game,item){
  const q=enhanceQuote(data,game,item);
  if(!q?.stone)return {unlocked:false,reason:q?.reason??'next enhancement unavailable'};
  const stoneHave=availableStones(game,q.stone), basicEnough=!q.basicMaterials||q.basicMaterials.options.length>0;
  return {unlocked:q.unlocked,price:q.price,odds:q.odds,stone:{...q.stone,available:stoneHave},
    basicEnough,affordable:Boolean(q.unlocked&&stoneHave>=q.stone.count&&game.gold>=q.price&&basicEnough)};
}
const row=(data,item)=>item?{id:item.id,uid:item.uid,star:gearDef(data,item)?.star,rarity:item.rarity,enh:item.enh??0}:null;

export function gearAssessment(data,game,item,{details=true}={}){
  const def=gearDef(data,item);
  if(!def)return [];
  const options=[];
  for(const member of game.party){
    const previous=stats(data,member), beforeBlocked=new Set(blockedSkills(data,member).map(s=>s.id));
    for(const slot of SLOTS){
      if(!slotAcceptsGear(slot,def))continue;
      const plan=canEquip(data,member,slot,item);
      const entry={member:member.id,job:member.job,slot,legal:plan.ok,reason:plan.reason,
        weight:plan.weight?{total:plan.weight.total,cap:plan.weight.cap,excess:plan.weight.excess}:null,
        currentWeight:equipmentWeight(data,member)?.total??null,current:row(data,member.equip[slot]),
        ...(plan.returned?{displacedOffhand:row(data,plan.returned)}:{})};
      if(plan.ok){
        const withItem=snapshot(data,member,slot,item,plan), next=stats(data,withItem);
        entry.skillBlocks=blockedSkills(data,withItem).filter(s=>!beforeBlocked.has(s.id));
        entry.scoreBefore=round(score(previous,slot,member.job));
        entry.scoreAfter=round(score(next,slot,member.job));
        entry.delta=round(entry.scoreAfter-entry.scoreBefore);
        entry.useful=entry.delta>0&&entry.skillBlocks.length===0&&member.equip[slot]?.uid!==item.uid;
        if(details){
          entry.statDelta=Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==previous[k]).map(([k,v])=>[k,round(v-(previous[k]??0))]));
          const oldPool=[member.equip[slot],...game.storage.gear].filter(x=>x?.enh>0&&gearDef(data,x)?.star<7&&slotAcceptsGear(slot,gearDef(data,x)));
          let best=null;
          for(const old of oldPool){
            const p=canEquip(data,member,slot,old);
            if(!p.ok)continue;
            const equipped=snapshot(data,member,slot,old,p);
            const skillBlocks=blockedSkills(data,equipped).filter(s=>!beforeBlocked.has(s.id));
            if(skillBlocks.length)continue;
            const value=round(score(stats(data,equipped),slot,member.job));
            if(!best||value>best.score)best={...row(data,old),score:value};
          }
          entry.bestEnhancedLowerStar=best;
          entry.deltaVsEnhancedLowerStar=best?round(entry.scoreAfter-best.score):null;
        }
      }
      options.push(entry);
    }
  }
  return options;
}

export function createGearFlow(data, mode) {
  const state={mode,items:{},firstBoss:null,firstFinalBoss:null,earlyFeather:null,bankedAtCleared:null,firstUsefulBeforeBoss:null,noLegalFeather:null};
  const target=item=>gearDef(data,item)?.star===7;
  const active=new Map();
  const known=item=>active.get(item.uid);
  const add=(item,when,stage)=>{
    if(!target(item))return null;
    const current=known(item);
    if(current&&!(stage==='rewardRolled'&&current.rewardRolled?.trip!==when.trip))return current;
    const encounterKey=`${item.uid}@${when.trip}`;
    const record=state.items[encounterKey]={...row(data,item),encounterKey,[stage]:when};
    active.set(item.uid,record);
    return record;
  };
  const observeBackpack=(run,when)=>{
    for(const item of run?.backpack?.gear??[]){
      const record=add(item,when,'firstSeenInBackpack');
      if(record)record.accepted??=when;
    }
  };
  function reward(game,oldBag,run,result,when){
    for(const item of result.loot?.gear??[]){
      if(!target(item))continue;
      const record=add(item,when,'rewardRolled');
      record.rewardRolled??=when;
      record.acceptedAtRoll=(run?.backpack?.gear??[]).some(g=>g.uid===item.uid);
      record.queuedAtRoll=(run?.pendingLoot??[]).some(x=>x.type==='gear'&&x.gear?.uid===item.uid);
    }
    if(run)observeBackpack(run,when);
    else for(const item of oldBag){
      const record=known(item);
      if(record&&!game.storage.gear.some(g=>g.uid===item.uid))
        record.loss={...when,cause:result.wiped?'wipe':'rollback'};
    }
  }
  function returned(game,bag,when,via){
    for(const item of bag){
      const record=add(item,when,'firstSeenInBackpack');
      if(record&&game.storage.gear.some(g=>g.uid===item.uid)){
        record.banked={...when,via};
        record.onBank={options:gearAssessment(data,game,item),nextEnhancement:quote(data,game,item)};
      }
    }
  }
  function equipped(game,when){
    for(const member of game.party)for(const [slot,item] of Object.entries(member.equip??{})){
      if(!item)continue;
      const record=add(item,when,'firstSeenEquipped');
      if(record)record.equipped??={...when,member:member.id,job:member.job,slot,enh:item.enh??0};
    }
  }
  function boss(game,when,party){
    if(when.star!==7)return;
    const entry={...when,party,backed:Object.values(state.items).filter(r=>r.banked).map(r=>r.encounterKey),
      used:game.party.flatMap(m=>Object.values(m.equip).filter(x=>x&&target(x)).map(x=>x.uid))};
    state.firstBoss??=entry;
    if(when.id==='map5_null_azravel')state.firstFinalBoss??=entry;
  }
  function prepareFeather(game,when,track){
    if(mode!=='prepared-feather'||state.preparedFeather||!game.worldJourney?.stones?.includes('map_stone_5'))return;
    if([...data.items.values()].some(x=>x.effect==='return_town'&&game.items[x.id]>0))return;
    const recipe=availableAlchemyRecipes(data,game).find(x=>data.items.get(x.result)?.effect==='return_town'&&canBrew(data,game,x));
    if(!recipe){state.unaffordableFeather??=when;return;}
    const gold=game.gold, stock={...game.storage.materials};
    track('step2FeatherBrew',()=>brew(data,game,recipe));
    state.preparedFeather={...when,id:recipe.result,gold:gold-game.gold,materials:Object.fromEntries(
      Object.entries(stock).map(([id,qty])=>[id,qty-(game.storage.materials[id]??0)]).filter(([,qty])=>qty>0)
    )};
  }
  function chooseFeather(game,run,when){
    if(state.earlyFeather||when.star!==7||!run.backpack?.gear?.length||run.state!=='ready')return null;
    const useful=run.backpack.gear.filter(target).find(item=>gearAssessment(data,game,item,{details:false}).some(x=>x.useful));
    if(!useful)return null;
    state.firstUsefulBeforeBoss??={...when,uid:useful.uid,afterFirstFinalBoss:Boolean(state.firstFinalBoss)};
    const itemId=returnItems(data,game,run).find(id=>id==='return_feather'||id.startsWith('return_feather_'));
    if(!itemId){state.noLegalFeather??={...when,uid:useful.uid};return null;}
    return ['early-feather','prepared-feather'].includes(mode)?{uid:useful.uid,itemId}:null;
  }
  function chooseClearedBank(game,run,when){
    if(mode!=='bank-cleared'||state.bankedAtCleared||when.star!==7||run.state!=='cleared'||run.battle)return null;
    const useful=(run.backpack?.gear??[]).filter(target).find(item=>gearAssessment(data,game,item,{details:false}).some(x=>x.useful));
    return useful?{uid:useful.uid}:null;
  }
  function markClearedBank(selection,when){state.bankedAtCleared={...when,...selection};}
  function markEarlyFeather(selection,when){state.earlyFeather={...when,...selection};}
  function finish(game,run){
    const storage=new Set(game.storage.gear.map(x=>x.uid));
    const equippedSet=new Set(game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(x=>x.uid)));
    const bag=new Set((run?.backpack?.gear??[]).map(x=>x.uid));
    for(const record of Object.values(state.items)){
      const isCurrent=active.get(record.uid)===record;
      record.end=isCurrent&&equippedSet.has(record.uid)?'equipped':isCurrent&&storage.has(record.uid)?'storage':
        isCurrent&&bag.has(record.uid)?'unsettled_at_horizon':record.loss?.cause??(record.banked?'left_inventory':'not_retained');
    }
    return state;
  }
  return {state,reward,observeBackpack,returned,equipped,boss,prepareFeather,chooseFeather,chooseClearedBank,markClearedBank,markEarlyFeather,finish};
}
