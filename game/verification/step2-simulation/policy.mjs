// Verification-only choices, never modifiers to the live engine.
const profiles={
 beginner:{recommendEvery:99,routePrep:'frontier',retryDecay:12,stallTrips:14,frontier:65,side:8,unseen:20,keep:1,enhanceEarly:2,enhanceLate:4,enhanceReserve:.55,supplyBudget:.20,slots:1,effectBudget:.08,featherReserve:Infinity,retreatAlive:2,retreatHp:0,retreatMp:0,guardWarnings:false,nativeRecovery:false,scoutLimit:0},
 standard:{recommendEvery:3,routePrep:'frontier',retryDecay:8,stallTrips:8,frontier:85,side:12,unseen:25,keep:3,enhanceEarly:3,enhanceLate:5,enhanceReserve:.50,supplyBudget:.30,slots:2,effectBudget:.15,featherReserve:2500,retreatAlive:2,retreatHp:.25,retreatMp:.10,guardWarnings:false,nativeRecovery:true,scoutLimit:0},
 advanced:{recommendEvery:2,routePrep:'progressive',retryDecay:5,stallTrips:5,frontier:100,side:15,unseen:30,keep:4,enhanceEarly:4,enhanceLate:7,enhanceReserve:.45,supplyBudget:.35,slots:3,effectBudget:.18,featherReserve:3500,retreatAlive:3,retreatHp:.38,retreatMp:.15,guardWarnings:true,nativeRecovery:true,scoutLimit:2},
 completionist:{recommendEvery:2,routePrep:'progressive',retryDecay:5,stallTrips:4,frontier:90,side:55,unseen:65,keep:6,enhanceEarly:4,enhanceLate:7,enhanceReserve:.50,supplyBudget:.35,slots:3,effectBudget:.18,featherReserve:3500,retreatAlive:3,retreatHp:.38,retreatMp:.15,guardWarnings:true,nativeRecovery:true,scoutLimit:2}
};
for(const p of Object.values(profiles))Object.freeze(p);
export const PROFILE_NAMES=Object.freeze(Object.keys(profiles));
export const ACCURACIES=Object.freeze([1,.9,.8,.7]);
export function getPolicy(name) {
 if(!Object.hasOwn(profiles,name))throw new Error('Unknown profile: '+name);
 return profiles[name];
}
export function retryPenalty(count,lastFailure,trip,p) {
 if(!count)return 0;
 return Math.max(0,Math.min(6,count)-Math.floor(Math.max(0,trip-lastFailure)/p.retryDecay))*35;
}
export function retreatReason(p,{canReturn,alive,hpRatio,mpRatio,hasLoot,isBoss}) {
 if(!canReturn)return null;
 if(alive<=p.retreatAlive)return 'low_survivors';
 if(hpRatio<p.retreatHp&&(isBoss||hasLoot))return 'low_hp';
 if(mpRatio<p.retreatMp&&hpRatio<.65&&(isBoss||hasLoot))return 'low_hp_and_mp';
 return null;
}
export function canBuyFeather(p,{count,price,gold}) {
 return count===0&&Number.isFinite(price)&&price>0&&gold-price>=p.featherReserve;
}
export function shouldPrioritizeDiscovery(p,{trip,lastProgress,level,maxLevel,unseenMain}) {
 return trip-lastProgress>=p.stallTrips || (p.nativeRecovery && level>=maxLevel && unseenMain);
}
export function choiceAllowed(entry) {
 return Boolean(entry&&!entry.reason&&!entry.itemChoices?.length&&!entry.civicItems?.length&&!entry.natureChoices?.length);
}

// A cautious AI must not wait forever for Lv+1 if all eligible lower-tier
// encounters have zero EXP under the native overlevel rule. This is a
// verification-only fallback: no unlock, grant, stat or reward modification.
export function xpBlockedFrontier(p,{ready,maxClear,level,candidates,canGainXp,targetLevel}) {
 if(p.routePrep!=='progressive'||!ready)return [];
 const lower=candidates.filter(x=>x.node.rank<=maxClear);
 if(!lower.length||lower.some(canGainXp))return [];
 return candidates.filter(x=>x.node.rank===maxClear+1&&targetLevel(x)<=level+5);
}

// Once the conservative pool has no native XP left, do not farm that pool
// forever while a nearby, legal route can still award XP. This is simulation
// policy only; admission, rewards, recovery, and combat remain native.
export function xpBlockedRiskPool(p,{stalled,funded,level,candidates,lowerRisk,canGainXp,targetLevel,zeroXpStreak=0}) {
 if(p.routePrep!=='progressive'||!stalled||!funded||!lowerRisk.length)return lowerRisk;
 const confirmed=zeroXpStreak>=p.stallTrips;
 if(!confirmed&&lowerRisk.some(canGainXp))return lowerRisk;
 const viable=candidates.filter(x=>!lowerRisk.includes(x)&&targetLevel(x)<=level+5&&(confirmed||canGainXp(x)));
 return viable.length?viable:lowerRisk;
}
