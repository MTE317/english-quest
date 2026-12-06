// Design-only save adapter. Preserve raw values, UID and old unknown provenance.
const aliases={'経験値':'EXP','MP節約':'MP_SAVE','瀕死で耐える':'ENDURE','毎ターンHP回復':'REGEN','先制':'FIRST_SPD','反撃':'COUNTER','HP吸収':'LIFESTEAL','会心ダメージ':'CRIT_DMG','状態異常付与':'STATUS_ON_HIT','特効':'TYPE_BONUS'};
export function migrateGear(old){
 if(old.effectSchema===2)return structuredClone(old);
 const gear=structuredClone(old),effects=[];
 for(const [key,value]of Object.entries(old.affixes??{})){
  const [head,...tail]=key.split(':'),id=[aliases[head]??head,...tail].join(':');
  // Keep provenance and legacy evaluation tags; no enhancement/workshop/two-hand multiplication.
  effects.push({id:id==='STATUS_RES'?'ALL_STATUS_RES':id,rawValue:value,origin:old.affixOrigins?.[key]??'legacy',legacyKey:key,evaluation:'legacy-preserved'});
 }
 for(const oldEnchant of old.enchants??[])effects.push({id:aliases[oldEnchant.stat]??oldEnchant.stat,rawValue:oldEnchant.value,origin:'legacy',legacyKey:oldEnchant.stat,evaluation:'legacy-enchant-unscaled'});
 gear.effects=effects;gear.effectSchema=2;gear.legacyEffectsBackup={affixes:old.affixes??{},enchants:old.enchants??[],origins:old.affixOrigins??{}};
 delete gear.affixes;delete gear.enchants;delete gear.affixOrigins;
 return gear;
}
