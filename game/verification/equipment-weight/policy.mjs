// Review-only data and adapters. Nothing under game/js imports this module.
export const weaponWeights = Object.freeze({dagger:2,fist:2,fan:2,sword:3,katana:3,staff:3,tome:3,whip:3,bow:4,instrument:4,axe:4,hammer:4,spear:5,gun:5,scythe:5,greatsword:6});
export const armorWeights = Object.freeze({light:{head:1,body:2,arm:1},medium:{head:2,body:4,arm:2},heavy:{head:4,body:7,arm:4}});
export const shieldWeights = Object.freeze({small_shield:2,shield:3,great_shield:5});
export const brackets = Object.freeze({
  25:'knight paladin',
  21:'warrior dark_knight berserker gladiator dragoon hero overlord',
  18:'monk hunter samurai warrior_monk executioner bounty_hunter gunner pirate spellblade beastmaster machinist demon_lord sword_saint',
  15:'thief white_mage ascetic ninja assassin shrine_maiden druid strategist gambler apothecary alchemist merchant cook archaeologist saint',
  12:'black_mage bard elementalist witch hexer necromancer onmyoji summoner astrologer puppeteer dancer jester sage',
});
export const caps = Object.freeze(Object.fromEntries(Object.entries(brackets).flatMap(([cap,ids]) => ids.split(' ').map(id=>[id,+cap]))));
export function weight(def) {
  if (def.slot==='weapon') return weaponWeights[def.kind];
  if (def.slot==='shield') return shieldWeights[def.kind];
  if (['cloak','accessory'].includes(def.slot)) return 0;
  return armorWeights[def.armorWeight]?.[def.slot];
}
export const loadWeight = (data,equip) => Object.values(equip).filter(Boolean).reduce((n,g)=>{
  const def=data.equipment.get(g.id);
  const w=def&&weight(def);
  if(!Number.isSafeInteger(w)||w<0) throw Error('Unknown equipment weight: '+g.id);
  return n+w;
},0);
export function aptitudeNeutral(data) {
  const universal=ids=>{
    const grades=Object.fromEntries([...ids].map(k=>[k,'A']));
    return new Map(data.jobs.map(j=>[j.id,grades]));
  };
  return {...data,jobWeaponApt:universal(data.weaponTypes.keys()),jobArmorApt:universal(data.armorWeights.keys()),jobShieldApt:universal(data.shieldTypes.keys())};
}
export function performanceTrial(data, {heavyRate = -.12, greatswordFactor = 1} = {}) {
  const wb=data.combatRulebook.weaponBalance;
  const transform=map=>new Map([...map].map(([kind,row])=>[kind,{...row,power:row.power*(kind==='gun'?.85:kind==='greatsword'?greatswordFactor:1)}]));
  return {...data,combatRulebook:{...data.combatRulebook,weaponBalance:{
    ...wb,types:transform(wb.types),baseTypes:transform(wb.baseTypes),
    speed:{...wb.speed,armorRates:{...wb.speed.armorRates,heavy:heavyRate}},
  }}};
}
