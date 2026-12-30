/** Fixed equipment recommendation. Search is a preview only: all source items,
 * resources, members, and save receipts remain untouched. */
import { SLOTS, gearDef, slotAcceptsGear, equipmentRequiredLevel, canUseSlot } from './character.js?v=enemy-redesign-runtime-2';
import { isFixedEquipmentGear, fixedEquipmentPerformance } from './fixed-equipment.js?v=fixed-equipment-v1';
import { equipmentWeight, definitionWeight } from './equipment-weight.js?v=gear12-1';
import { skillWeaponBlock } from './growth.js?v=enemy-redesign-runtime-2';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import { equippedMagicStones } from './magic-stone-state.js';
import { magicStoneCatalog } from './magic-stone-catalog.js';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { makeAutoEvaluator } from './recommendation-evaluator.js?v=enemy-redesign-runtime-2';

const keyUid = x => x?.uid ?? null;
const compareUid = (a,b) => String(a?.uid??'').localeCompare(String(b?.uid??''),'en',{numeric:true});
const scoreOrder=(a,b)=>b.priority-a.priority||b.score-a.score||a.change-b.change||a.key.localeCompare(b.key);
const epsilon=1e-8;
const better=(a,b)=>!b||a.priority>b.priority||a.priority===b.priority&&(a.score>b.score+epsilon||Math.abs(a.score-b.score)<=epsilon&&a.change<b.change);
const groupFor=(data,equip)=>equip.weapon?magicStoneCatalog.weaponGroup(gearDef(data,equip.weapon).kind):null;

/** Only equipment is selected. Never propose a change to stone ownership or slots. */
export function recommendAutoLoadout(data,game,member,{
  mode='equipment',prioritizeJobSkills=false,forJobChange=false,wide=false
}={}){
  if(mode!=='equipment')throw Error('おまかせは装備のみ対応しています。');
  const original={...member.equip},equipmentLocks=member.equipmentLocks??{};
  // The ordinary save transaction cannot detach dedicated stones. Only this
  // compatibility constraint affects eligibility, never the equipment score.
  const dedicated=equippedMagicStones(game,member.id)
    .map(s=>magicStoneCatalog.item(s.itemId)?.group).filter(group=>group!=='all');
  const compatible=weapon=>!dedicated.length || (weapon && dedicated.every(
    group=>group && group===groupFor(data,{weapon})));
  const evaluate=makeAutoEvaluator(data,game,structuredClone(member),{forJobChange});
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
    if(equipmentLocks[s])return [s,[original[s]??null]];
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
  const gearKey=equip=>SLOTS.map(s=>keyUid(equip[s])??'-').join('/');
  const gearLegality=new Map(),priorities=new Map();
  const checkGear=equip=>{
    probe.equip=equip;
    const uids=new Set();
    for(const s of SLOTS){
      const g=equip[s];
      if(equipmentLocks[s]&&keyUid(g)!==keyUid(original[s]))return false;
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
  const row=(equip,{validate=true}={})=>{
    if(!compatible(equip.weapon)||(validate&&!legalGear(equip)))return null;
    probe.equip=equip;
    const key=gearKey(equip);
    let value=scores.get(key);
    if(value===undefined){value=evaluate(probe);evaluations++;scores.set(key,value);}
    if(!Number.isFinite(value))return null;
    if(!priorities.has(key))priorities.set(key,preferredSkills.filter(s=>!skillWeaponBlock(data,probe,s)).length);
    const priority=priorities.get(key);
    const change=SLOTS.filter(s=>keyUid(equip[s])!==keyUid(original[s])).length;
    return {equip,score:value,priority,change,key};
  };
  let best=row(original);
  const beforeScore=best?.score??null;
  const consider=equip=>{const r=row(equip);if(r&&better(r,best))best=r;};

  // Keep the strongest representatives per weight, weapon type and accessory
  // series. Distinct weight classes are not collapsed to only a top item.
  const shortlistCache=new Map();
  const shortlist=(slot,base)=>{
    const cacheKey=slot+'|'+gearKey(base);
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
      // Score a representative without prematurely rejecting overweight or
      // conflicting accessory candidates; final full-kit checks remain strict.
      if(Object.values(equip).filter(Boolean).length!==new Set(Object.values(equip).filter(Boolean).map(x=>x.uid)).size)continue;
      const r=row(equip,{validate:false});if(!r)continue;
      const d=g&&defs.get(g.uid);
      const k=slot==='weapon'||slot==='offhand'?String(weight(g))+':'+(d?.kind??'none')+':'+(d?weaponHands(data,d,member.equipmentRulesGeneration):0):
        slot.startsWith('accessory')||slot==='cloak'?(d?.series??'none'):String(weight(g));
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
    // Zero-weight pieces can have very different utility after other slots
    // change (especially speed/evasion caps). Keep each effect's best option.
    const effects=new Map();
    if(Number.isFinite(bound))for(const {gear} of ranked){
      if(!gear)continue;
      const kind=performanceByUid.get(gear.uid).fixed.kind;
      if(!effects.has(kind))effects.set(kind,gear);
    }
    const result=[...new Map([original[slot]??null,base[slot]??null,...picked.slice(0,bound).map(g=>g.gear),...effects.values()].map(g=>[keyUid(g),g])).values()];
    shortlistCache.set(cacheKey,result);return result;
  };
  // Armor and accessories can change which hand pair fits and scores best.
  // Reuse the caches for a second pass with the completed kit.
  for(let fit=0;fit<2;fit++){
    const baseline=best?.equip??original;
    const mains=shortlist('weapon',baseline);
    // Screen hand pairs and retain alternatives per weapon group.
    const handRows=new Map();
    for(const weapon of mains){
      const partial={...baseline,weapon,offhand:null};
      const localOff=shortlist('offhand',partial);
      for(const offhand of localOff){
        const equip={...partial,offhand};
        probe.equip=equip;
        if(offhand&&!canUseSlot(data,probe,'offhand',offhand,original).ok)continue;
        if(weapon&&offhand&&weapon.uid===offhand.uid)continue;
        if(equipmentLocks.weapon&&keyUid(weapon)!==keyUid(original.weapon)||equipmentLocks.offhand&&keyUid(offhand)!==keyUid(original.offhand))continue;
        if(protectedSkills.some(s=>skillWeaponBlock(data,probe,s)))continue;
        const r=row(equip,{validate:false});if(!r)continue;
        if(legalGear(equip)&&better(r,best))best=r;
        const k=groupFor(data,equip)??'none',a=handRows.get(k)??[];
        a.push(r);a.sort(scoreOrder);if(a.length>(wide?3:1))a.pop();handRows.set(k,a);
      }
    }
    // A weight-bucket beam over armor preserves a cheaper armor combination
    // even if a single swap cannot fit under the cap. Start from hand screens
    // plus current best and include accessories afterwards.
    const seeds=[best,...[...handRows.values()].flat()].filter(Boolean).sort(scoreOrder).slice(0,wide?12:2);
    for(const seed of seeds){
      const armorSlots=['head','body','arm'];
      const options=Object.fromEntries(armorSlots.map(s=>[s,shortlist(s,seed.equip)]));
      const base={...seed.equip,...Object.fromEntries(armorSlots.map(s=>[s,null]))};
      let beam=[{equip:base,score:seed.score,priority:seed.priority,change:seed.change,key:seed.key}];
      for(const slot of armorSlots){
        const buckets=new Map();
        for(const parent of beam)for(const gear of options[slot]){
          const equip={...parent.equip,[slot]:gear};
          if(equipmentLocks[slot]&&keyUid(gear)!==keyUid(original[slot]))continue;
          const total=Object.values(equip).reduce((v,g)=>v+weight(g),0);if(total>cap)continue;
          const r=row(equip,{validate:false});if(!r)continue;
          const a=buckets.get(total)??[];a.push(r);a.sort(scoreOrder);if(a.length>(wide?8:1))a.pop();buckets.set(total,a);
        }
        beam=[...buckets.values()].flat();
      }
      for(const r of beam)consider(r.equip);
    }
    // Joint accessory pair (series exclusion) plus exact coordinate descent.
    // Strict improvement and current-kit tie rule ensure stable common cases.
    if(best){
      const initial=best;
      const a=shortlist('accessory1',initial.equip),b=shortlist('accessory2',initial.equip);
      for(const x of a)for(const y of b)consider({...initial.equip,accessory1:x,accessory2:y});
      for(let pass=0;pass<(wide?5:2);pass++){
        const previous=best;
        for(const slot of ['head','body','arm','cloak','accessory1','accessory2']){
          const start=best;
          for(const gear of shortlist(slot,start.equip))consider({...start.equip,[slot]:gear});
        }
        if(best.key===previous.key)break;
      }
    }
    if (!best || best.equip===baseline) break;
  }
  if(!best)throw Error('固定枠と装備条件を満たす構成がありません。');
  return {equip:{...best.equip},score:best.score,beforeScore,changedGear:best.change,evaluations};
}
