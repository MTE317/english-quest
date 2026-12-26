import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { dropRefreshPool, dropRefreshNamed, dropRefreshPreview } from '../js/drop-refresh.js';
import { computeStats, equipmentPerformance, gearDef } from '../js/character.js';
import { equipmentBaseRows, equipmentEffectRows } from '../js/equipment-picker-model.js';
import { enhance, enhanceQuote } from '../js/workshop.js';
import { battleStats, createBattle, makeEnemy } from '../js/battle.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data=await loadLiveData();
const profile={introEquipmentTrial:true,cloakAccessoryTrial:true};
const preview=id=>dropRefreshPreview(data,data.equipment.get(id),profile);
const performance=g=>equipmentPerformance(data,null,g,undefined,{includeAptitude:false});

test('全★・全銘柄・全7等級の基礎値は毎段階必ず1項目以上上がる。0と固定割合効果は変わらない',()=>{
  for(let star=1;star<=12;star++){
    const defs=new Map(dropRefreshPool(data,star).flatMap(row=>row.defs).map(def=>[def.id,def]));
    for(const node of data.worldRoutes.nodes.filter(n=>n.rank===star))for(const {id} of node.habitat??[]){
      const extra=data.extraNamedDrops?.get(id+':'+star);
      for(const {def} of [...dropRefreshNamed(data,id,star),...(extra?[extra]:[])])defs.set(def.id,def);
    }
    assert.ok(defs.size);
    for(const def of defs.values()){
      const minted=dropRefreshPreview(data,def,profile);
      assert.equal(minted.introEquipmentTrial,1,def.id+' current profile');
      if(def.slot!=='weapon'){
        for(const enh of [0,10]){
          const low=performance({...minted,enh}).base;
          const high=performance({...minted,enh,rarity:'origin',dropRarityFill:data.balance.loot_refresh.rarityFirst.gapFill.at(-1)}).base;
          for(const [k,v] of Object.entries(low))assert.ok(v>0?high[k]>v:high[k]===v,def.id+' '+k+' rarity +'+enh);
        }
      }
      let lower=[];
      for(const fill of data.balance.loot_refresh.rarityFirst.gapFill.slice(def.unique?2:0)){
        const gear={...dropRefreshPreview(data,def,profile),dropRarityFill:fill};
        const original=performance(gear);
        let before=original.base;
        const stages=[before];
        for(let enh=1;enh<=10;enh++){
          const current=performance({...gear,enh});
          const label=def.id+' fill='+fill+' +'+enh;
          assert.ok(Object.keys(before).some(k=>current.base[k]>before[k]),label);
          for(const k of Object.keys(before)){
            assert.ok(current.base[k]>=before[k],label+' '+k);
            if(lower[enh])assert.ok(current.base[k]>=lower[enh][k],label+' '+k+' promotion');
            if(original.base[k]===0)assert.equal(current.base[k],0,label+' '+k);
          }
          for(const [k,v] of Object.entries(original.fixed))if(k!=='MND')assert.equal(current.fixed[k],v,label+' '+k);
          before=current.base;
          stages.push(before);
        }
        if(def.slot!=='weapon')
          for(const [k,v] of Object.entries(original.base))if(v>0)assert.ok(before[k]>v,def.id+' '+k+' never grows');
        lower=stages;
      }
    }
  }
});

test('現行表の中装HP/MP・軽装HPと主能力を同時に強化する。未強化・基礎0を維持',()=>{
  const medium=preview('medium_body_t2'), light=preview('light_body_t2'), heavy=preview('heavy_body_t2');
  assert.deepEqual(performance(medium).base,{def:7,res:7,hp:5,mp:1});
  assert.deepEqual(performance(light).base,{def:4,res:8,hp:3,mp:2});
  assert.deepEqual(performance({...medium,enh:10}).base,{def:13,res:11,hp:8,mp:2});
  assert.deepEqual(performance({...light,enh:10}).base,{def:7,res:16,hp:5,mp:4});
  assert.deepEqual(performance({...heavy,enh:10}).base,{def:16,res:8,hp:15,mp:0});
  const ring=preview('ring_t2');
  assert.equal(performance(ring).base.str,4);
  assert.equal(performance({...ring,enh:10}).base.str,14); // previous +10 was 7
});

test('工房の強化・比較表示・戦闘・現在のセーブ再読込は同じ基礎値を使い、付与と支払履歴は維持',()=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  const m=game.party[0];
  const gear={...preview('medium_body_t2'),uid:game.nextUid++,affixes:{},affixPositions:{}};
  m.equip.body=gear;game.gold=1e8;
  game.storage.materials.enhancement_stone_star_1=50;
  game.storage.materials.mana_star_1=13;
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(game);
  const effects=equipmentEffectRows(data,m,gear);
  for(let enh=1;enh<=10;enh++){
    session.transactTown(g=>{
      const member=g.party[0],item=member.equip.body;
      const before=performance(item).base;
      assert.ok(enhanceQuote(data,g,item).unlocked);
      enhance(data,g,item,()=>0);
      const after=performance(item).base;
      assert.equal(item.enh,enh);
      assert.ok(Object.keys(before).some(k=>after[k]>before[k]));
      assert.deepEqual(Object.fromEntries(equipmentBaseRows(data,member,item).map(r=>[r.id,r.value])),after);
      assert.deepEqual(equipmentEffectRows(data,member,item),effects);
    });
  }
  const reloaded=new GameSession({storage});reloaded.load(data);
  const member=reloaded.game.party[0],item=member.equip.body;
  assert.equal(item.uid,gear.uid);
  assert.equal(item.enh,10);
  assert.deepEqual(item.enhancePaidStarStones,{enhancement_stone_star_1:50});
  const stats=computeStats(data,member);
  const battle=createBattle(data,reloaded.game,{enemies:[makeEnemy(data,'slime',{lv:1})],seed:5});
  const actual=battleStats(data,reloaded.game,battle,0);
  for(const key of ['def','res','hp','mp'])assert.equal(actual[key],stats[key]);
});
