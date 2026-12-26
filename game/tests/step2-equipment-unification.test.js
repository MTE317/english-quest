import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {rollBattleLoot} from '../js/loot.js';
import {dropRefreshPreview} from '../js/drop-refresh.js';
import {gearDef,baseStat,equipmentAttackPreview,equipmentPerformance,maxHp,maxMp} from '../js/character.js';
import {commonAffixV2Candidates} from '../js/affix-rulebook-v2.js';
import {equipmentEffectRows} from '../js/equipment-picker-model.js';
import {definitionWeight} from '../js/equipment-weight.js';
import {createBattle,battleStats,makeEnemy,setPending,resolvePending} from '../js/battle.js';
import {seededRng} from './helpers.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const profile={introEquipmentTrial:true,cloakAccessoryTrial:true};
const preview=id=>dropRefreshPreview(data,data.equipment.get(id),profile);

test('全★1七地点で実ドロップが現行性能表を使い、同一銘柄の最低等級・固定効果・重量が一致する',()=>{
  const game=fresh(), seen=new Map(), nodes=data.worldRoutes.nodes.filter(n=>n.rank===1);
  assert.equal(nodes.length,7);
  for(const node of nodes){
    const normal=node.habitat.find(({id})=>data.monsters.get(id)?.role==='normal');
    assert.ok(normal,node.id);
    let count=0;
    for(let i=1;i<=40;i++){
      for(const gear of rollBattleLoot(data,game,node.id,1,[{monsterId:normal.id}],seededRng(i*1777)).gear){
        count++;
        assert.equal(gear.introEquipmentTrial,1,gear.id+' '+node.id);
        const base=preview(gear.id), def=gearDef(data,gear), ref=gearDef(data,base);
        assert.deepEqual(def.introEquipmentDefinition,ref.introEquipmentDefinition);
        assert.deepEqual(def.intrinsicEffects,ref.intrinsicEffects);
        assert.equal(definitionWeight(data,def),definitionWeight(data,ref));
        if(!seen.has(gear.id))seen.set(gear.id,new Set());
        seen.get(gear.id).add(node.id);
      }
    }
    assert.ok(count>0,node.id);
  }
  assert.ok([...seen.values()].some(sites=>sites.size===7));
  const shield=rollBattleLoot(data,game,'map1_old_road',3,[{monsterId:'map1_old_road_knight',boss:true}],()=>0).gear.find(g=>g.id==='u_old_road_knight_shield');
  assert.ok(shield);
  assert.equal(shield.introEquipmentTrial,1);
  assert.equal(definitionWeight(data,gearDef(data,shield)),3);
  assert.deepEqual(gearDef(data,shield).intrinsicEffects,{PHYS_CUT:6,HEAL_RECEIVED:6.5});
  assert.deepEqual(equipmentPerformance(data,null,shield).base,{def:9,res:3,hp:3});
});

test('★8〜12の回復杖の固定MNDは+0/+5/+10で伸び、表示・戦闘・MP支払と一致する',()=>{
  const measured={...data,balance:{...data.balance,battle_formulas:{...data.balance.battle_formulas,ally_rand:[1,1]}}};
  const skill=data.skills.get('V2-white_mage-A01');
  const curves=[[9,23,37],[10,26,42],[11,29,47],[12,32,52],[13,35,57]];
  for(let star=8;star<=12;star++){
    const id='staff_2h_s'+star;
    let previousHeal=0,previousMp;
    for(const [i,enh] of [0,5,10].entries()){
      const game=fresh(), index=game.party.findIndex(m=>m.job==='white_mage'), m=game.party[index], target=game.party.find((_,j)=>j!==index);
      m.lv=(star-1)*10+5;
      m.equip={weapon:{...preview(id),uid:game.nextUid++,enh}};
      m.learned=[skill.id];m.loadout={actions:[skill.id],passives:[],ultimate:null};
      target.lv=120;target.hp=1;
      const gear=m.equip.weapon, def=gearDef(data,gear), bonus=curves[star-8][i];
      assert.equal(def.intrinsicEffects.MND,bonus);
      assert.equal(equipmentEffectRows(data,m,gear).find(row=>row.key==='MND').amount,'+'+bonus);
      assert.ok(!commonAffixV2Candidates(data,{...def,mndAffixGeneration:1}).some(r=>r.id==='MND'));
      m.hp=maxHp(data,m);m.mp=maxMp(data,m);
      const initialMp=m.mp;
      const previewHeal=equipmentAttackPreview(measured,m).heal;
      const battle=createBattle(measured,game,{enemies:[makeEnemy(measured,'goblin')],seed:17});
      battle.round=2;battle.turn={side:'ally',i:index,bleedProcessed:true};
      assert.equal(battleStats(measured,game,battle,index).mnd,baseStat(measured,m,'mnd')+bonus);
      setPending(battle,{type:'skill',skillId:skill.id,target:game.party.indexOf(target)},{});
      assert.equal(resolvePending(measured,game,battle,true).blocked,undefined);
      const healed=target.hp-1, cost=initialMp-m.mp;
      assert.ok(previewHeal>0&&healed>previousHeal,id+' +'+enh);
      assert.ok(cost>0);
      if(previousMp!=null)assert.equal(cost,previousMp);
      previousHeal=healed;previousMp=cost;
    }
  }
});
