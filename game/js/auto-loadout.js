/** Fixed equipment recommendation. Search is a preview only: all source items,
 * resources, members, and save receipts remain untouched. */
import { SLOTS, gearDef, slotAcceptsGear, equipmentRequiredLevel, canUseSlot } from './character.js?v=perf-step8-1';
import { isFixedEquipmentGear, fixedEquipmentPerformance } from './fixed-equipment.js?v=fixed-equipment-v1';
import { equipmentWeight, definitionWeight } from './equipment-weight.js?v=gear12-1';
import { skillWeaponBlock } from './growth.js?v=perf-step8-1';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import { equippedMagicStones, readMagicStoneState, validateMagicStoneLoadout } from './magic-stone-state.js';
import { magicStoneCatalog, magicStoneCapacity } from './magic-stone-catalog.js';
import { magicStoneContext } from './magic-stone-town.js';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { makeAutoEvaluator } from './recommendation-evaluator.js';

const keyUid = x => x?.uid ?? null;
const sameGear = (a,b) => SLOTS.every(s=>keyUid(a[s])===keyUid(b[s]));
const stoneKey = a => a.map(s=>s.uid+':'+s.slotIndex).sort().join(',');
const ids = rows => rows.map(s=>s.uid).sort().join(',');
const compareUid = (a,b) => String(a?.uid??'').localeCompare(String(b?.uid??''),'en',{numeric:true});
const scoreOrder=(a,b)=>b.priority-a.priority||b.score-a.score||a.change-b.change||a.key.localeCompare(b.key);
const epsilon=1e-8;
const better=(a,b)=>!b||a.priority>b.priority||a.priority===b.priority&&(a.score>b.score+epsilon||Math.abs(a.score-b.score)<=epsilon&&a.change<b.change);
const groupFor=(data,equip)=>equip.weapon?magicStoneCatalog.weaponGroup(gearDef(data,equip.weapon).kind):null;
const stableSlots = (stones, current, memberId) => {
  const remaining=new Map(stones.map(s=>[s.uid,s])),out=[],occupied=new Set();
  for(const old of current) if(remaining.has(old.uid)){
    out.push({...remaining.get(old.uid),ownerMemberId:memberId,slotIndex:old.slotIndex});
    remaining.delete(old.uid);occupied.add(old.slotIndex);
  }
  for(const s of [...remaining.values()].sort(compareUid)){
    const slotIndex=[0,1,2,3].find(i=>!occupied.has(i));
    if(slotIndex===undefined)throw Error('魔石の枠が不足しています。');
    occupied.add(slotIndex);out.push({...s,ownerMemberId:memberId,slotIndex});
  }
  return out.sort((a,b)=>a.slotIndex-b.slotIndex);
};

/** @returns {{equip,stones,score,beforeScore,changedGear,changedStones,evaluations}} */
export function recommendAutoLoadout(data,game,member,{
  mode='equipment',targetStar=null,prioritizeJobSkills=false,forJobChange=false,wide=false
}={}){
  if(!['equipment','stones','both'].includes(mode))throw Error('おまかせの種類が不正です。');
  if(targetStar!==null&&(!Number.isInteger(targetStar)||targetStar<1||targetStar>12))throw Error('対象★が不正です。');
  const original={...member.equip},originalStones=equippedMagicStones(game,member.id);
  const stoneLocks=new Set(member.magicStoneLocks??[]);
  const equipmentLocks=member.equipmentLocks??{};
  const lockedStones=originalStones.filter(s=>stoneLocks.has(s.uid));
  const context=magicStoneContext(data,game),capacity=magicStoneCapacity(context.star);
  const evaluate=makeAutoEvaluator(data,game,structuredClone(member),{targetStar,forJobChange});
  const probe=structuredClone(member);
  const skills=[...new Set([...(member.loadout?.actions??[]),...(member.loadout?.passives??[]),...equippedUltimateIds(member)])].map(id=>data.skills.get(id)).filter(Boolean);
  const protectedSkills=forJobChange?[]:skills.filter(s=>!skillWeaponBlock(data,member,s)&&(!prioritizeJobSkills||s.job===member.job));
  const preferredSkills=skills.filter(s=>s.job===member.job&&s.kind!=='passive'&&(forJobChange||prioritizeJobSkills||skillWeaponBlock(data,member,s)));
  const usedByOthers=new Set(game.party.filter(m=>m.id!==member.id).flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>g.uid)));
  const gearPool=[...new Map([...Object.values(original),...game.storage.gear].filter(g=>isFixedEquipmentGear(g)&&!usedByOthers.has(g.uid)).map(g=>[g.uid,g])).values()].sort(compareUid);
  const defs=new Map(gearPool.map(g=>[g.uid,gearDef(data,g)]));
  const weight=g=>g?definitionWeight(data,defs.get(g.uid)):0;
  const cap=equipmentWeight(data,member)?.cap??Infinity;
  const performanceByUid=new Map(gearPool.map(g=>[g.uid,fixedEquipmentPerformance(data.fixedEquipmentCatalog,g)]));
  const traitsKeys=new Map(gearPool.map(g=>{const p=performanceByUid.get(g.uid);return [g.uid,p.series+'|'+JSON.stringify(p.fixed)];}));
  const traitsKey=g=>traitsKeys.get(g.uid);
  const dominanceGroups=new Map();
  for(const g of gearPool){const k=traitsKey(g),a=dominanceGroups.get(k)??[];a.push(g);dominanceGroups.set(k,a);}
  const dominated=(g,eligible,slot)=>{
    const p=performanceByUid.get(g.uid);
    let n=0;
    for(const other of dominanceGroups.get(traitsKey(g))??[]){
      if(other.uid===g.uid||!eligible.has(other.uid))continue;
      const q=performanceByUid.get(other.uid);
      if(q.star<p.star||Object.entries(p.base).some(([k,v])=>(q.base[k]??0)<v))continue;
      if(q.star===p.star&&Object.entries(p.base).every(([k,v])=>(q.base[k]??0)===v)&&compareUid(other,g)>0)continue;
      // Keep two equivalent-or-better weapons for distinct main/offhand UID.
      if(++n>=(p.category==='weapon'?2:1))return true;
    }
    return false;
  };
  const slots=Object.fromEntries(SLOTS.map(s=>{
    if(mode==='stones'||equipmentLocks[s])return [s,[original[s]??null]];
    const seen=new Map(),current=original[s];
    const eligible=new Set(gearPool.filter(g=>slotAcceptsGear(s,defs.get(g.uid))&&(member.lv>=equipmentRequiredLevel(defs.get(g.uid),data)||g.uid===current?.uid)).map(g=>g.uid));
    for(const g of gearPool){
      if(!eligible.has(g.uid))continue;
      if(!wide&&g.uid!==current?.uid&&dominated(g,eligible,s))continue;
      const k=g.id+':'+g.quality;
      const rows=seen.get(k)??[];
      if(rows.length<(s==='weapon'||s==='offhand'?2:1)||g.uid===current?.uid)rows.push(g);
      seen.set(k,rows);
    }
    return [s,[...new Map([current??null,null,...[...seen.values()].flat()].map(g=>[keyUid(g),g])).values()]];
  }));
  const stoneAvailable=[...originalStones,...readMagicStoneState(game).instances.filter(s=>s.ownerMemberId===null)].sort(compareUid);
  const stoneDefs=new Map(stoneAvailable.map(s=>[s.uid,magicStoneCatalog.item(s.itemId)]));
  const availableFor=group=>{
    const seen=new Map();
    for(const s of [...originalStones,...stoneAvailable]){
      const d=stoneDefs.get(s.uid);
      if(!d||d.group!=='all'&&d.group!==group||d.unlockStar>context.star||d.exclusive==='race'&&!context.knownRaces.has(d.target))continue;
      if(!seen.has(s.itemId)||stoneLocks.has(s.uid))seen.set(s.itemId,s);
    }
    return [...seen.values()];
  };
  const stoneLegality=new Map();
  const legalStones=(equip,stones)=>{
    if(mode==='equipment'&&stoneKey(stones)!==stoneKey(originalStones))return false;
    if(lockedStones.some(s=>!stones.some(t=>t.uid===s.uid&&t.slotIndex===s.slotIndex)))return false;
    const group=groupFor(data,equip),key=group+'|'+stoneKey(stones);
    if(stoneLegality.has(key))return stoneLegality.get(key);
    let result=true;try{validateMagicStoneLoadout(stones,{star:context.star,knownRaces:context.knownRaces,group});}catch{result=false;}
    stoneLegality.set(key,result);return result;
  };
  const gearKey=equip=>SLOTS.map(s=>keyUid(equip[s])??'-').join('/');
  const gearLegality=new Map(),priorities=new Map();
  const checkGear=equip=>{
    probe.equip=equip;
    const uids=new Set();
    for(const s of SLOTS){
      const g=equip[s];
      if((mode==='stones'||equipmentLocks[s])&&keyUid(g)!==keyUid(original[s]))return false;
      if(!g)continue;
      if(uids.has(g.uid)||!canUseSlot(data,probe,s,g,original).ok)return false;
      uids.add(g.uid);
    }
    return equipmentWeight(data,probe)?.ok!==false&&!protectedSkills.some(s=>skillWeaponBlock(data,probe,s));
  };
  const legalGear=equip=>{
    const key=gearKey(equip);if(gearLegality.has(key))return gearLegality.get(key);
    const result=checkGear(equip);gearLegality.set(key,result);return result;
  };
  const scores=new Map();let evaluations=0;
  const row=(equip,stones,{validate=true}={})=>{
    if(validate&&(!legalGear(equip)||!legalStones(equip,stones)))return null;
    probe.equip=equip;
    const gearId=gearKey(equip),key=gearId+'|'+ids(stones);
    let value=scores.get(key);
    if(value===undefined){value=evaluate(probe,stones);evaluations++;scores.set(key,value);}
    if(!Number.isFinite(value))return null;
    if(!priorities.has(gearId))priorities.set(gearId,preferredSkills.filter(s=>!skillWeaponBlock(data,probe,s)).length);
    const priority=priorities.get(gearId);
    const change=SLOTS.filter(s=>keyUid(equip[s])!==keyUid(original[s])).length+originalStones.filter(s=>!stones.some(t=>t.uid===s.uid&&t.slotIndex===s.slotIndex)).length+stones.filter(s=>!originalStones.some(t=>t.uid===s.uid&&t.slotIndex===s.slotIndex)).length;
    return {equip,stones,score:value,priority,change,key};
  };
  let best=row(original,originalStones);
  const beforeScore=best?.score??null;
  const consider=(equip,stones)=>{const r=row(equip,stones);if(r&&better(r,best))best=r;return r;};
  // Search stone subsets with the actual capacity, unique effect and exclusive-group rules.
  // Each cost bucket keeps alternatives, preserving current slots and locked IDs.
  const stoneSearch=(equip,incumbent)=>{
    if(mode==='equipment')return legalStones(equip,originalStones)?row(equip,originalStones):null;
    const base=stableSlots(lockedStones,originalStones,member.id);
    if(!legalStones(equip,base))return null;
    const baseRow=row(equip,base);
    if(!baseRow)return null;
    let winner=baseRow;
    if(legalStones(equip,incumbent)){
      const r=row(equip,incumbent);if(r&&better(r,winner))winner=r;
    }
    const candidates=availableFor(groupFor(data,equip)).filter(s=>!stoneLocks.has(s.uid));
    if(base.length>=4)return winner;
    const ranked=[];
    for(const s of candidates){
      const stones=stableSlots([...base,s],originalStones,member.id),r=row(equip,stones);
      if(r)ranked.push({s,r});
    }
    ranked.sort((a,b)=>scoreOrder(a.r,b.r));
    const buckets=new Map();
    for(const v of ranked){
      const d=stoneDefs.get(v.s.uid),k=d.cost+':'+(d.exclusive??'ordinary');
      const list=buckets.get(k)??[];
      if(list.length<(wide?8:2))list.push(v.s);
      buckets.set(k,list);
    }
    const shortlist=[...new Map([...ranked.slice(0,wide?60:8).map(v=>v.s),...buckets.values()].flat().map(s=>[s.uid,s])).values()];
    let frontier=[baseRow],visited=new Set([baseRow.key]);
    for(let step=0;step<capacity;step++){
      const next=new Map();
      for(const parent of frontier)for(const s of shortlist){
        if(parent.stones.length>=4||parent.stones.some(t=>t.uid===s.uid))continue;
        const stones=stableSlots([...parent.stones,s],originalStones,member.id),r=row(equip,stones);
        if(!r||visited.has(r.key))continue;
        visited.add(r.key);if(better(r,winner))winner=r;
        const cost=stones.reduce((v,t)=>v+(stoneDefs.get(t.uid)?.cost??0),0);
        if(cost>=capacity)continue;
        const a=next.get(cost)??[];a.push(r);next.set(cost,a);
      }
      frontier=[...next.values()].flatMap(a=>a.sort(scoreOrder).slice(0,wide?16:3));
      if(!frontier.length)break;
    }
    return winner;
  };
  if(mode==='stones'){
    const r=stoneSearch(original,originalStones);
    if(r&&better(r,best))best=r;
  }else{
    // For a changed weapon group in joint mode, keep compatible current stones
    // and re-optimize candidate hands. The locked UID set always survives.
    const compatible=(equip,stones)=>{
      if(mode==='equipment')return originalStones;
      const group=groupFor(data,equip);
      return stones.filter(s=>stoneLocks.has(s.uid)||stoneDefs.get(s.uid)?.group==='all'||stoneDefs.get(s.uid)?.group===group);
    };
    const baseline=best?.equip??original;
    // Keep the strongest representatives per weight, weapon type and accessory
    // series. Distinct weight classes are not collapsed to only a top item.
    const shortlistCache=new Map();
    const shortlist=(slot,base,stones)=>{
      const cacheKey=slot+'|'+SLOTS.map(s=>keyUid(base[s])??'-').join('/')+'|'+ids(stones);
      if(shortlistCache.has(cacheKey))return shortlistCache.get(cacheKey);
      const groups=new Map();
      for(const g of slots[slot]){
        const equip={...base,[slot]:g};
        if(slot==='weapon'&&equip.offhand&&!canUseSlot(data,{...probe,equip},'offhand',equip.offhand,original).ok){
          if(equipmentLocks.offhand)continue;equip.offhand=null;
        }
        if(slot==='offhand'&&g&&!canUseSlot(data,{...probe,equip},slot,g,original).ok)continue;
        if(slot.startsWith('accessory')&&g){
          const other=slot==='accessory1'?'accessory2':'accessory1',old=equip[other];
          if(old&&defs.get(old.uid)?.series===defs.get(g.uid)?.series){
            if(equipmentLocks[other])continue;
            equip[other]=null;
          }
        }
        let useStones=compatible(equip,stones);
        // Score a representative without prematurely rejecting overweight or
        // conflicting accessory candidates; final full-kit checks remain strict.
        if(!legalStones(equip,useStones))continue;
        if(Object.values(equip).filter(Boolean).length!==new Set(Object.values(equip).filter(Boolean).map(x=>x.uid)).size)continue;
        const r=row(equip,useStones,{validate:false});if(!r)continue;
        const d=g&&defs.get(g.uid);
        const k=slot==='weapon'||slot==='offhand'?String(weight(g))+':'+(d?.kind??'none')+':'+(d?weaponHands(data,d,member.equipmentRulesGeneration):0):
          slot.startsWith('accessory')?(d?.series??'none'):String(weight(g));
        const a=groups.get(k)??[];a.push({gear:g,r});a.sort((x,y)=>scoreOrder(x.r,y.r));if(a.length>(wide?3:1))a.pop();groups.set(k,a);
      }
      const ranked=[...groups.values()].flat().sort((x,y)=>scoreOrder(x.r,y.r));
      // Retain every represented weight for armor/weapon; accessory pool is
      // capped by rank because its weight is zero; include current slots.
      let picked=ranked;
      if(!wide&&(slot==='weapon'||slot==='offhand')){
        const groups=new Map();
        for(const v of ranked){
          const d=v.gear&&defs.get(v.gear.uid);
          // Preserve weapon groups, hand count and weight options, plus the
          // strongest general candidates. Offhand preserves the shield types.
          const k=slot==='weapon'?(d?magicStoneCatalog.weaponGroup(d.kind):'none')+':'+(d?weaponHands(data,d,member.equipmentRulesGeneration):0):
             String(weight(v.gear))+':'+(d?.slot==='shield'?'shield':'weapon');
          if(!groups.has(k))groups.set(k,v);
        }
        picked=[...new Map([...ranked.slice(0,slot==='weapon'?6:3),...groups.values()].map(v=>[keyUid(v.gear),v])).values()];
      }
      const bound=slot.startsWith('accessory')?(wide?32:7):slot==='cloak'?(wide?20:4):Infinity;
      const result=[...new Map([original[slot]??null,base[slot]??null,...picked.slice(0,bound).map(g=>g.gear)].map(g=>[keyUid(g),g])).values()];
      shortlistCache.set(cacheKey,result);return result;
    };
    const baseStones=best?.stones??originalStones;
    const mains=shortlist('weapon',baseline,baseStones);
    // Screen hand pairs and retain best several per weapon group. In joint
    // mode every group represented in inventory gets its own stone search.
    const handRows=new Map();
        for(const weapon of mains){
      const partial={...baseline,weapon,offhand:null};
      const localOff=shortlist('offhand',partial,compatible(partial,baseStones));
      for(const offhand of localOff){
        const equip={...partial,offhand};
        probe.equip=equip;
        if(offhand&&!canUseSlot(data,probe,'offhand',offhand,original).ok)continue;
        if(weapon&&offhand&&weapon.uid===offhand.uid)continue;
        if(equipmentLocks.weapon&&keyUid(weapon)!==keyUid(original.weapon)||equipmentLocks.offhand&&keyUid(offhand)!==keyUid(original.offhand))continue;
        if(protectedSkills.some(s=>skillWeaponBlock(data,probe,s)))continue;
        const stones=compatible(equip,baseStones);if(!legalStones(equip,stones))continue;
        const r=row(equip,stones,{validate:false});if(!r)continue;
        if(legalGear(equip)&&better(r,best))best=r;
        const k=groupFor(data,equip)??'none',a=handRows.get(k)??[];
        a.push(r);a.sort(scoreOrder);if(a.length>(wide?3:1))a.pop();handRows.set(k,a);
      }
    }
    if(mode==='both')for(const r of [...handRows.values()].flat()){
      const adjusted=stoneSearch(r.equip,r.stones);
      if(adjusted&&better(adjusted,best))best=adjusted;
    }
    // A weight-bucket beam over armor preserves a cheaper armor combination
    // even if a single swap cannot fit under the cap. Start from hand screens
    // plus current best and include accessories afterwards.
    const seeds=[best,...[...handRows.values()].flat()].filter(Boolean).sort(scoreOrder).slice(0,wide?12:2);
    for(const seed of seeds){
      const armorSlots=['head','body','arm'];
      const options=Object.fromEntries(armorSlots.map(s=>[s,shortlist(s,seed.equip,seed.stones)]));
      const base={...seed.equip,...Object.fromEntries(armorSlots.map(s=>[s,null]))};
      let beam=[{equip:base,score:seed.score,priority:seed.priority,change:seed.change,key:seed.key}];
      for(const slot of armorSlots){
        const buckets=new Map();
        for(const parent of beam)for(const gear of options[slot]){
          const equip={...parent.equip,[slot]:gear};
          if(equipmentLocks[slot]&&keyUid(gear)!==keyUid(original[slot]))continue;
          const total=Object.values(equip).reduce((v,g)=>v+weight(g),0);if(total>cap)continue;
          const r=row(equip,seed.stones,{validate:false});if(!r)continue;
          const a=buckets.get(total)??[];a.push(r);a.sort(scoreOrder);if(a.length>(wide?8:1))a.pop();buckets.set(total,a);
        }
        beam=[...buckets.values()].flat();
      }
      for(const r of beam)consider(r.equip,seed.stones);
    }
    // Joint accessory pair (series exclusion) plus exact coordinate descent.
    // Strict improvement and current-kit tie rule ensure stable common cases.
    if(best){
      const initial=best;
      const a=shortlist('accessory1',initial.equip,initial.stones),b=shortlist('accessory2',initial.equip,initial.stones);
      for(const x of a)for(const y of b)consider({...initial.equip,accessory1:x,accessory2:y},initial.stones);
      for(let pass=0;pass<(wide?5:2);pass++){
        const previous=best;
        for(const slot of ['head','body','arm','cloak','accessory1','accessory2']){
          const start=best;
          for(const gear of shortlist(slot,start.equip,start.stones))consider({...start.equip,[slot]:gear},start.stones);
        }
        if(mode==='both'){
          const adjusted=stoneSearch(best.equip,best.stones);if(adjusted&&better(adjusted,best))best=adjusted;
        }
        if(best.key===previous.key)break;
      }
    }
  }
  if(!best)throw Error('固定枠・装備条件・魔石条件を保った構成がありません。');
  return {equip:{...best.equip},stones:best.stones.map(s=>({...s})),score:best.score,beforeScore,
    changedGear:SLOTS.filter(s=>keyUid(best.equip[s])!==keyUid(original[s])).length,
    changedStones:stoneKey(best.stones)!==stoneKey(originalStones),evaluations};
}
