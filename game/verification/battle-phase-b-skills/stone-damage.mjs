// Real public battle action probes. Synthetic fully eligible fixture (not natural acquisition).
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,gearDef,canEquip} from '../../js/character.js';
import {learnSkill,equipSkill} from '../../js/growth.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {createBattle,makeEnemy,resolvePending,setPending,collectBattleHits} from '../../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar,validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {magicStoneCatalog as c} from '../../js/magic-stone-catalog.js';
import {magicStoneGuard} from '../../js/magic-stone-skill-guards.js';
import {GUARD_EFFECTS,GUARD_ROWS} from '../../js/magic-stone-skill-guard-data-v885.js';
import {knownMagicStoneRaces} from '../../js/magic-stone-town.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
assert.deepEqual(new Set(Object.keys(GUARD_ROWS)),new Set(['NORMAL',...d.skills.keys()]));
assert.deepEqual(new Set(GUARD_EFFECTS),new Set(c.listEffects().map(e=>e.id)));
const byMode={};
for(const id of Object.keys(GUARD_ROWS))for(const effect of GUARD_EFFECTS){
  const mode=magicStoneGuard(id,effect); byMode[mode]=(byMode[mode]??0)+1;
  if(id.includes('-P'))assert.equal(mode,'P');
  if(id.includes('-U'))assert.ok(!['T','T0','MP'].includes(mode),[id,effect,mode]);
}
console.error(JSON.stringify({jobs:d.jobs.length,skills:d.skills.size,guardRows:Object.keys(GUARD_ROWS).length,guardCells:Object.keys(GUARD_ROWS).length*GUARD_EFFECTS.length,byMode}));
const damageFamilies=c.listEffects().filter(e=>['race','element','pursuit'].includes(e.exclusive)||/^phys_|^atk_/.test(e.id));
assert.equal(damageFamilies.length,40);
const kinds={phys_pierce:'spear',phys_blunt:'hammer'};
const statTargets={pursuit_dot:'poison',pursuit_lock:'sleep',pursuit_limit:'bind',pursuit_weak:'weaken'};
const caches=new Map();
function fixture(star,kind,actor,skill){
  const key=[star,kind,actor,skill].join(':');
  if(caches.has(key)) return structuredClone(caches.get(key));
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  g.worldJourney.stones=d.worldRoutes.stones.filter(s=>s.entries?.every(k=>(d.worldRoutes.nodes.find(n=>n.key===k)?.rank??1)<=star)).map(s=>s.id);
  g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>n.rank<=star&&!n.pending).map(n=>n.key);
  assert.equal(magicStoneProgressStar(d,g),star);
  // The bestiary eligibility fixture explicitly supplies encounter knowledge of all races.
  g.catalog={monsters:[...d.monsters.keys()]};
  const m=g.party[actor];m.lv=Math.min(120,star*10-5);m.ap=5000;
  m.learned=[];m.loadout={actions:[],passives:[],ultimate:[]};m.equip={};
  const model=d.fixedEquipmentCatalog.atStar(star).find(x=>x.category==='weapon'&&x.subtype===kind&&x.fixed.hands===1)
     ??d.fixedEquipmentCatalog.models.find(x=>x.star<=star&&x.category==='weapon'&&x.subtype===kind);
  assert.ok(model,kind+star);
  const gear=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,model.id,0);
  assert.ok(canEquip(d,m,'weapon',gear).ok);
  m.equip.weapon=gear;
  if(skill){learnSkill(d,m,skill);equipSkill(d,m,skill);}
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  caches.set(key,structuredClone(g));return g;
}
function run(effect,star,rank,seed,withStone,matching,itemsOverride){
  const id=effect.id, actor=['atk_magic','atk_res_pierce'].includes(id)?5:0,
    skill=id==='atk_weapon_skill'?'V2-warrior-A01':actor===5?'V2-black_mage-A01':null,
    kind=kinds[id]??(actor===5?'staff':'sword');
  const g=fixture(star,kind,actor,skill),m=g.party[actor],group=c.weaponGroup(gearDef(d,m.equip.weapon).kind);
  const itemId=itemsOverride??['gem',effect.group_specific?group:'all',id,rank].join('_');
  let items=withStone?(Array.isArray(itemId)?itemId:[itemId]):[];
  g.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,instances:items.map((id,i)=>({uid:'ms:'+(i+1),itemId:id,ownerMemberId:m.id,slotIndex:i}))};
  validateMagicStoneLoadout(g.magicStoneV1.instances,{star,group,knownRaces:knownMagicStoneRaces(d,g)});
  const weak=effect.exclusive==='element'&&matching?[id.slice(5)]:id==='atk_weak'&&matching?['slash']:[];
  const resist=[],enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:1e8,maxHp:1e8,def:id==='atk_def_pierce'?450:0,res:id==='atk_res_pierce'?450:0,evasion:0,weak,strongWeak:[],immune:[],resist,types:[effect.exclusive==='race'&&matching?effect.target:'unmatched'],statuses:{}});
  const b=createBattle(d,g,{enemies:[enemy],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  assert.equal(Boolean(b.magicStoneLoadouts),withStone);
  if(matching&&statTargets[id])b.enemies[0].statuses[statTargets[id]]={turns:3,n:1};
  b.round=1;b.turn={side:'ally',i:actor,bleedProcessed:true};
  setPending(b,skill?{type:'skill',skillId:skill,target:0}:{type:'attack',target:0},{answerIndex:0});
  const mpBefore=m.mp;
  const hits=collectBattleHits(b,()=>assert.ok(!resolvePending(d,g,b,true).blocked)).filter(h=>h.target.side==='enemy');
  assert.equal(b.magicStoneRoot,undefined);
  return {damage:hits.reduce((a,h)=>a+h.damage,0),rng:b.rng,cost:mpBefore-m.mp};
}
const rates=['low','mid','high'];
let count=0;
for(let star=1;star<=12;star++)for(const effect of damageFamilies){
  for(const rank of rates){
    const item=c.item(['gem',effect.group_specific?'blade':'all',effect.id,rank].join('_'));
    if(item.unlockStar>star)continue;
    const seeds=effect.id==='atk_crit'?64:4;
    let match0=0,match1=0,nomatch0=0,nomatch1=0,changed=0;
    for(let i=0;i<seeds;i++){
      const seed=101+i*710713;
      const before=run(effect,star,rank,seed,false,true),after=run(effect,star,rank,seed,true,true);
      assert.equal(before.rng,after.rng,[star,effect.id,rank,seed]);assert.equal(before.cost,after.cost);
      match0+=before.damage;match1+=after.damage;if(after.damage!==before.damage)changed++;
      if(effect.exclusive==='race'||effect.exclusive==='element'||effect.exclusive==='pursuit'||effect.id==='atk_weak'){
        const x=run(effect,star,rank,seed,false,false),y=run(effect,star,rank,seed,true,false);
        nomatch0+=x.damage;nomatch1+=y.damage;
        assert.equal(x.rng,y.rng);
      }
    }
    // Element stones are tested with an actual conversion even in neutral condition; their positive
    // weak-hit effect is the main pair. Attack families without conditions have no unmatched arm.
    const row={star,effect:effect.id,rank,seeds,match0,match1,nomatch0,nomatch1,changed,relative:match1/match0};
    console.log(JSON.stringify(row));
    if(match1<=match0||nomatch1!==nomatch0)console.error('unexpected',JSON.stringify(row));
    count++;
  }
}
console.error('tested cells',count);
