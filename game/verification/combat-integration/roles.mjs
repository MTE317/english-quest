// Static 10-action sensitivity for all priority archetypes. Not a play-through.
// Actors, equipment bases and boss defenses come from the live loader.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {configs,fixture} from '../difficulty-design/fixed.mjs';
import {computeStats,dexWeaponReference,gearDef,makeGear,canEquip,maxHp,spellPower} from '../../js/character.js';
import {makeEnemy,elementMul} from '../../js/battle.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {affinityShares,componentDamage,heal,incoming,statusChance,resourceBudget} from './candidate.mjs';

const definitions=[
 ['normal','通常攻撃特化',0,{normal:.65}],
 ['dual','二刀流',2,{normal:.2,dual:true}],
 ['twohand','両手武器',0,{weaponSkill:.2,twohand:true,mp:6}],
 ['shield','武器＋盾',1,{weaponSkill:.1,shield:true,cut:.35,mp:5}],
 ['crit','会心',2,{weaponSkill:.15,crit:.6,mp:6}],
 ['single','単一属性特化',4,{magic:.35,element:.75,spell:true,mp:10}],
 ['compound','複合属性特化',3,{weaponSkill:.3,compound:true,element:.65,mp:7}],
 ['execute','出血・処刑特化',2,{weaponSkill:.2,status:.6,buffFrom:3,mp:8}],
 ['poison','毒・猛毒特化',2,{normal:.25,proc:'toxic'}],
 ['first','先制特化',2,{weaponSkill:.2,preempt:.6,buffUntil:1,mp:6}],
 ['largeSpell','高消費魔法',4,{magic:.4,spell:true,power:2,mp:25}],
 ['evasion','回避特化',2,{normal:.15,evasion:.6}],
 ['guard','防御・護衛特化',1,{shield:true,guard:.5,cut:.7}],
 ['counter','反撃特化',1,{shield:true,counter:1.25,cut:.4}],
 ['heal','即時回復特化',5,{healing:'instant',mp:8}],
 ['hot','継続回復特化',5,{healing:'hot',mp:12}],
 ['mp','MP支援特化',5,{mp:5,transfer:true}],
 ['control','状態異常拘束特化',2,{normal:.2,proc:'stun'}],
];
const data=await loadLiveData({legacySkillFixtures:true});
const jobs=['warrior','knight','thief','hunter','black_mage','white_mage'];
const output=[];
for(let star=1;star<=7;star++){
  const [site]=configs[star-1],node=data.worldRoutes.nodes.find(x=>x.id===site);
  const e=makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  for(const [rarity,rIdx] of [['rare',2],['epic',3]])for(const enh of [0,5,10]){
    const {g}=fixture(data,star,e,rarity==='rare'?2:5,jobs);
    for(const [id,label,i,opts] of definitions){
      const m=structuredClone(g.party[i]);
      m.equipmentWeightGeneration=1;
      for(const gear of Object.values(m.equip))if(gear)gear.enh=enh;
      const gearConfig=data.balance.loot_refresh.rarityFirst;
      function held(kind) {
        const def=dropRefreshPool(data,star).flatMap(x=>x.defs).find(d=>d.kind===kind&&['weapon','shield'].includes(d.slot));
        const gear=makeGear(g,def.id,{rarity,enh,armorRulesGeneration:def.armorStatus?1:undefined});
        return Object.assign(gear,{dropRefresh:true,dropRarityGeneration:1,dropRarityFill:gearConfig.gapFill[rIdx],
          dropRarityEnhance:gearConfig.enhanceGapPerLevel,dropRarityStarOneBase:gearConfig.starOneWeaponBase});
      }
      if(opts.twohand){m.equip.weapon=held('greatsword');m.equip.offhand=null;}
      if(opts.shield){m.equip.weapon=held('sword');m.equip.offhand=held('small_shield');}
      if(opts.dual){m.equip.offhand=held('dagger');m.learned=[...new Set([...m.learned,'thief_P06'])];m.loadout.passives=[...new Set([...m.loadout.passives,'thief_P06'])];}
      const w=equipmentWeight(data,m);
      assert(w.ok,id+':'+star+':'+JSON.stringify(w));
      if(m.equip.offhand)assert(canEquip(data,m,'offhand',m.equip.offhand).ok,id);
      const st=computeStats(data,m),weapon=m.equip.weapon,spell=spellPower(data,m),hp=maxHp(data,m);
      const weaponEls=data.weaponTypes.get(gearDef(data,weapon).kind).elements;
      const ref=gear=>{const r=dexWeaponReference(data,m,gear,st);return r.ability+r.power;};
      const castType=opts.spell?'magic':opts.compound?'fixedWeapon':'weapon';
      const shares=affinityShares({kind:castType,weapon:weaponEls,skill:['fire']});
      const neutral=affinityShares({kind:'normal',weapon:weaponEls});
      const all=new Set([...Object.keys(shares),...Object.keys(neutral)]);
      const target={def:e.def,res:e.res,affinity:Object.fromEntries([...all].map(el=>[el,elementMul(data,e,el)]))};
      const baseNormal=componentDamage({power:ref(weapon),kind:'physical',shares:neutral,target}).damage;
      const policy = (focused)=>{
        let total=0,cost=0,normalCount=0,mp=st.mp,healHp=0,prevented=0,transfer=0,procChance=0,actions=0;
        const resBudget=resourceBudget(6*st.mp,.5);
        for(let n=0;n<10;n++){
          const useSkill=(opts.mp??0)>0&&mp>=opts.mp;
          const counter=focused?(opts.counter??0):0;
          const specials=useSkill&&(opts.healing||opts.transfer)||opts.guard||opts.counter;
          if(useSkill){mp-=opts.mp;cost+=opts.mp;actions++;}
          const ob=focused?Object.entries(opts).filter(([k])=>['normal','weaponSkill','magic'].includes(k))
            .filter(([k])=>useSkill?k!=='normal':k==='normal').map(([key,rate])=>({key,rate})):[];
          const el=focused&&useSkill&&opts.element?[{key:'element',rate:opts.element,element:'fire'}]:[];
          const cond=focused?['status','preempt'].filter(k=>opts[k]&&n>=(opts.buffFrom??0)&&n<(opts.buffUntil??10))
            .map(key=>({key,rate:opts[key]})):[];
          if(!specials) {
            const kind=useSkill&&opts.spell?'magical':'physical';
            const power=useSkill?(opts.spell?st.mag+spell:ref(weapon))*(opts.power??1.2):ref(weapon);
            const result=componentDamage({power,kind,shares:useSkill?shares:neutral,target,offensive:ob,elemental:el,conditional:cond,
              crit:focused&&opts.crit?1+opts.crit*(2.5-1):1});
            total+=result.damage;
            if(opts.dual&&!useSkill)total+=componentDamage({power:ref(m.equip.offhand)*.5,kind:'physical',shares:neutral,target,offensive:ob}).damage;
            if(!useSkill){normalCount++;mp+=resBudget.normal(st.mp-mp,st.mp);}
          }
          if(counter)total+=baseNormal*counter;
          // Common synthetic incoming strike: 35% of max HP before reductions.
          const hit=Math.round(hp*.35);
          const damage=incoming({amount:hit,guard:focused?(opts.guard??0):0,genericCut:focused?(opts.cut??0):0,floorBeforeGuard:true});
          prevented+=hit-damage.hp*(1-(focused?(opts.evasion??0):0));
          if(opts.healing&&useSkill)healHp+=heal({mnd:st.mnd,spell,power:opts.healing==='hot'?.35:1,current:hp*.65,maxHP:hp,
            permanent:focused?.65:0,conditional:focused?.25:0,received:focused?.2:0}).healed*(opts.healing==='hot'?3:1);
          if(opts.transfer&&useSkill)transfer+=resBudget.transfer(opts.mp,st.mp);
          if(opts.proc&&focused)procChance+=statusChance({id:opts.proc,equipment:[.15],passive:[.12],boss:true,control:opts.proc==='stun'});
        }
        return {damage:Math.round(total),cost,normalCount,remainingMP:mp,healing:Math.round(healHp),prevented:Math.round(prevented),transfer,expectedProcs:Math.round(procChance*1000)/1000,paidActions:actions};
      };
      output.push({id,label,site,boss:e.monsterId,job:m.job,star,rarity,enh,weight:w.total,cap:w.cap,main:weapon.id,offhand:m.equip.offhand?.id??null,
        withoutFocus:policy(false),withFocus:policy(true)});
    }
  }
}
const s=JSON.stringify(output);
assert.equal(output.length,756);
if(process.argv.includes('--write'))writeFileSync(new URL('roles-results.json',import.meta.url),'[\n'+output.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
else process.stdout.write(s+'\n');
