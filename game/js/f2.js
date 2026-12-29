import {runtimeEquipmentDefinition} from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import {catalog} from './f2-data.js';
export const RACE_PASSIVE_CAP = 0.50;
export const design=s=>s?.f2Plan?catalog[s.id]:undefined;
export const skillKey = skill => design(skill) ? skill.id : undefined;
export function installF2(data) {
  for (const s of data.skills.values()){
    const p=catalog[s.id];
    if(!p)continue;
    Object.assign(s,{f2Plan:true,name:p.name,apToLearn:p.ap,cost:p.cost,mp:p.mp[0]});
    s.effect.levels=s.effect.levels.map((v,k)=>({...v,ap:p.up[k],mp:p.mp[k+1]}));
    if(p.open){delete s.effect.require_weapon; delete s.effect.weapons;}
    if(p.detail)s.effect.description=p.detail;
    if(p.weakDamage)s.effect.rules={...s.effect.rules,weak_damage:p.weakDamage};
    if(p.partyWeapon)s.effect.rules={
      ...s.effect.rules,
      sea_party_weapon:{...s.effect.rules.sea_party_weapon,rate:p.partyWeapon,onKill:p.killWeapon},
    };
    if(p.fixed)s.elements=p.fixed;
    if(s.id==='V2-bard-A08')s.elements=['earth'];
  }
}
// 既存の強化曲線を維持し、差し替える効果だけをコピーする
function scale(obj,[h,...tail],factor){
  const copy=Array.isArray(obj)?[...obj]:{...obj};
  copy[h]=tail.length?scale(obj[h],tail,factor):Number((obj[h]*factor).toFixed(6));
  return copy;
}
export function resolveF2(s,level){
  const p=design(s);
  if(!p)return s;
  const j=s.id,k=level-1;
  let e={...s.effect,f2:j};
  if(p.open){delete e.require_weapon; delete e.weapons;}
  for(const [path,factor] of Object.entries(p.scale??{}))e=scale(e,path.split('.'),factor);
  if(p.power)e.m=p.power[k];
  if(p.detail)e.description=p.detail;
  if(p.fixed)e.element=p.fixed.length===1?p.fixed[0]:undefined;
  const r=e.rules={...e.rules};
  // 準備技の強化段階はF2マスターで管理する。既存の命中・会心効果は維持。
  if(p.nextDamage){
    const {rates,...scope}=p.nextDamage;
    r.next_damage={...scope,rate:rates[k],voluntaryOnly:true};
  }
  if(p.arcanaPrep)r.arcana_prep={kind:p.arcanaPrep.kind,m:p.arcanaPrep.multipliers[k]};
  if(j==='V2-warrior-A07')r.attack_after={rate:.7,debuff:{def:.1},turns:2};
  if(j==='V2-monk-A08')r.cure_prevention={statuses:['fear','sleep','confusion','charm'],rate:.2,turns:2};
  if(j==='V2-thief-P09')r.condition_damage=r.condition_damage.map(v=>({...v,when:'target_acted'}));
  if(j==='V2-bard-A08')e.element='earth';
  if(j==='V2-assassin-A01')e.defign=.15;
  if(j==='V2-elementalist-A10')r.choose_element=['wind','earth','water'];
  if(j==='V2-hero-A08')r.legendFirst={...r.legendFirst,criticalPartyMultiplier:[1.35,1.41,1.48,1.54,1.60][k]};
  if(j==='V2-overlord-A03')r.sovereign={...r.sovereign,preceding:[1.25,1.29,1.33,1.36,1.4][k]};
  if(['V2-gladiator-P02', 'V2-pirate-P02', 'V2-shrine_maiden-P02', 'V2-hero-P02', 'V2-sage-P02', 'V2-overlord-P01'].includes(j)){
    const v=e.mod={...e.mod},key=j==='V2-shrine_maiden-P02'?'res':j==='V2-sage-P02'?'mp':'hp';
    if(j==='V2-gladiator-P02')r.f2Hit=.8*v.hp;
    if(j==='V2-hero-P02'||j==='V2-sage-P02')v.res=v[key];
    if(j==='V2-overlord-P01')v.def=v.hp;
    if(j==='V2-shrine_maiden-P02')r.f2Resist=v.res;
    delete v[key];
  }
  if(j==='V2-hero-P04'){r.f2RescueShield=[0,.01,.02,.03,.05][k];delete r.endure;}
  if(j==='V2-saint-P04')r.f2SelfShield=[0,.01,.02,.03,.05][k];
  if(j==='V2-saint-P04'){
    r.f2SelfWard=true;
    // HP1で耐える。旧仕様の割合回復は強化・詳細にも含めない。
    delete r.sovereign_passive;
  }
  if(j==='V2-assassin-A05'){r.preserveStatus='sleep';r.unactedCritBonus=.15;}
  if(j==='V2-witch-A01'){r.preserveStatus='freeze';r.familiarMultiplier=1.30;}
  if(j==='V2-spellblade-A04')r.enchantedMpDiscount=2;
  if(j==='V2-sword_saint-A01')r.repeatMpDiscount=2;
  if(j==='V2-shrine_maiden-A03')r.kaguraCure=true;
  if(j==='V2-dancer-A06')r.support_refresh={...r.support_refresh,nextDamage:r.support_refresh.nextDamage*1.25};
  if(j==='V2-gunner-P02')r.f2GunHit=.08;
  if(j==='V2-pirate-P02')r.f2First=.12;
  if(j==='V2-necromancer-P02')r.f2Soul=true;
  if(j==='V2-demon_lord-P02')r.f2Dark=true;
  if(j==='V2-samurai-P03')r.f2Stance=true;
  if(j==='V2-paladin-P03'||j==='V2-hexer-P05')r.f2Extra=j==='V2-paladin-P03'?'fear':'curse';
  if(j==='V2-saint-P01')r.f2Revive=.05;
  if(j==='V2-white_mage-P08')r.f2Overheal=.25;
  if(j==='V2-paladin-P05')r.f2Shield=.20;
  if(j==='V2-hero-P04')r.f2Rescue=true;
  if(j==='V2-cook-P02')r.f2Meal=.15;
  if(j==='V2-jester-P02')r.f2Decoy=.05;
  if(j==='V2-astrologer-P01')r.f2Forecast=3;
  if(j==='V2-astrologer-P02')r.f2Star=.12;
  if(j==='V2-beastmaster-P02')r.f2Pet=.12;
  if(j==='V2-puppeteer-P02')r.f2Puppet=.15;
  if(j==='V2-strategist-P02')r.f2Order=.08;
  if(j==='V2-strategist-P05')r.f2PartySpeed=.08;
  if(j==='V2-puppeteer-A08')r.stagecraft={...r.stagecraft,puppetRestore:.15};
  if(j==='V2-sage-P01')r.sovereign_passive={...r.sovereign_passive,requiresCombination:true};
  if(j==='V2-sage-P08')r.sovereign_passive={...r.sovereign_passive,mixed:[.30,.35,.40,.45,.50][k]};
  if(j==='V2-druid-P01')r.garden_passive={...r.garden_passive,firstSeedGrowth:1};
  if(j==='V2-strategist-P04')r.firstOrderSave=.15;
  if(j==='V2-warrior_monk-A01')r.next_mp_save={tag:'weapon',rate:.25,turns:2};
  if(j==='V2-pirate-A02')r.sea_party_weapon={...r.sea_party_weapon,rate:[.35,.375,.40,.425,.45][k]};
  if(j==='V2-hexer-A09')r.garden={...r.garden,markedStatusBonus:.35};
  if(p.slayer)r.condition_damage=[...(r.condition_damage??[]),p.slayer];
  // 封技の槍は旧「竜封じの槍」の竜条件を全段階で置き換える。
  if(j==='V2-dragoon-A08')r.condition_damage=[{when:'target_unacted',scope:'weapon',rate:.15}];
  if(j==='V2-apothecary-P03')r.arcana_low_target_healing=[.15,.17,.19,.21,.25][k];
  if(j==='V2-druid-P02')r.garden_passive={...r.garden_passive,elementMagic:[.2,.22,.24,.26,.3][k]};
  if(j==='V2-machinist-P05')r.industry_machine_weak=[.30,.33,.36,.39,.45][k];
  if(j==='V2-dark_knight-P05')r.weapon_element_damage={...r.weapon_element_damage,rate:[.30,.33,.36,.39,.45][k]};
  if(!Object.keys(r).length)delete e.rules;
  return {...s,mp:p.mp[k],effect:e};
}
export function weaponProfile(p,wt,extra,affixes,ally,hands){
  const native=wt?.elements?.length?wt.elements:['blunt'],shares=new Map();
  const add=(key,value)=>shares.set(key,(shares.get(key)??0)+value);
  const fixed=p?.fixed??[],phys=p?.type==='物理固定';
  const share=phys?0:fixed.length?.5:1;
  if(phys){add(fixed[0],extra?.8:1);if(extra)add(extra,.2);}
  else {
    const temp=ally.weaponEnchant?.remaining>0?ally.weaponEnchant.element:ally.imbue;
    if(temp&&!fixed.length)add(temp,1);
    else {
      for(const el of native)add(el,share*(extra?.5:1)/native.length);
      if(extra)add(extra,share*.5);
      for(const el of fixed)add(el,.5/fixed.length);
    }
  }
  const basicShares=new Map(shares);
  const enchant=Object.keys(affixes??{}).find(key=>key.startsWith('ELEMENT:'));
  if(enchant)add(enchant.slice(8),hands===2?.12:.08);
  return {elements:[...shares.keys()],elementShares:shares,basicShares,imbued:false,
    seaShared:fixed.filter(el=>el===extra||native.includes(el))};
}
export const proficiency=(p,weapon)=>!p?.fav?.length||p.fav.includes('全種')||p.fav.includes(weapon??'素手')?1:.9;
export function arrowBonus(enemy,round,el){
  const link=enemy.f2Arrow;
  return link&&link.until>=round&&(link.all||el==='pierce')?.3:0;
}

// 装備候補と実際の戦闘で同じ得意武器判定を使う。
export function equippedProficiency(data, member, skill) {
  const kind = runtimeEquipmentDefinition(data,member.equip.weapon)?.kind;
  return proficiency(design(skill), data.weaponTypes.get(kind)?.name);
}
