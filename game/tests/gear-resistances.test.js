import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { equipFromStorage, computeStats } from '../js/character.js';
import { allyStatusSusceptibilities } from '../js/status-susceptibility.js';
import { allyElementResistances } from '../js/element-resistance.js';
import { compareFixedEquipment, previewRemoval } from '../js/ui/fixed-equipment-bridge.js';

const data = await loadLiveData({fixedEquipmentPublicRelease:true});
function setup() {
  const game=createNewGame(data,defaultPartySpecs(data)), member=game.party[0];
  member.lv=120;
  for(const key in member.equip) member.equip[key]=null;
  const mint=id=>makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,id,0);
  const preview=(slot,id,db=data)=>{
    const item=mint(id);
    game.storage.gear.push(item);
    const old=structuredClone(game);
    const result=compareFixedEquipment(db,game,member.id,slot,item.uid);
    assert.deepEqual(game,old);
    assert.equal(result.reason,'');
    const copy=structuredClone(game);
    equipFromStorage(db,copy,copy.party[0],slot,item.uid);
    const after=copy.party[0];
    const st=computeStats(db,after);
    for (const [key,label] of [['crit','会心率'],['evasion','回避率']]) {
      assert.equal(result.rows.find(r=>r.label===label).to,Math.round(st[key]*10000)/100+'%');
    }
    for(const [key,read] of [['element',allyElementResistances],['status',allyStatusSusceptibilities]]) {
      const actual=read(db,copy,0);
      const rows=result.resistances.find(g=>g.key===key).rows;
      assert.equal(rows.length,actual.length);
      for (const r of actual) assert.equal(rows.find(x=>x.id===r.id).to.symbol,r.symbol);
    }
    return result;
  };
  return {game,member,mint,preview};
}
const row=(result,id)=>result.resistances.flatMap(g=>g.rows).find(r=>r.id===id);
function passive(game,index,mod) {
  const db={...data,skills:new Map(data.skills)}, id='test_resistance_preview';
  db.skills.set(id,{id,kind:'passive',effect:{mod}});
  game.party[index].learned.push(id);
  game.party[index].loadout.passives.push(id);
  return db;
}

test('標準の範囲内の増減・取り外しを実際の装備後の能力と比較する',()=>{
  const {game,member,mint,preview}=setup();
  member.equip.cloak=mint('cloak_travel_s1');
  const result=preview('cloak','cloak_fire_s2');
  assert.equal(row(result,'fire').from.effect,'2%軽減');
  assert.equal(row(result,'fire').to.effect,'20%軽減');
  assert.equal(row(result,'fire').to.symbol,'-');
  assert.equal(row(result,'fire').to.rate,'×0.80');
  assert.equal(row(result,'ice').to.symbol,'-');
  assert.equal(row(result,'ice').to.rate,'×1.08');
  assert.equal(row(result,'fire').tone,'gain');
  assert.equal(row(result,'ice').to.effect,'8%増加');
  assert.equal(row(result,'ice').tone,'loss');
  assert.equal(row(result,'wind').to.effect,'等倍');
  const old=structuredClone(game);
  const removed=previewRemoval(data,game,member.id,'cloak');
  assert.equal(row(removed,'fire').to.effect,'等倍');
  assert.deepEqual(old,game);
  assert.equal(preview('weapon','weapon_katana_1h_s1').rows.find(r=>r.label==='会心率').delta,'+5%');
  assert.equal(preview('weapon','weapon_bow_2h_s1').rows.find(r=>r.label==='命中率補正').to,'6%');
});

test('支援者の行動可否・被ダメージ上限・装備上限で変化しない場合',()=>{
  const {game,member,mint,preview}=setup();
  const db=passive(game,1,{party_eres:.25});
  const aura=row(preview('cloak','cloak_fire_s2',db),'fire');
  assert.equal(aura.from.symbol,'○');
  assert.equal(aura.from.effect,'25%軽減');
  assert.equal(aura.to.effect,'45%軽減');
  member.equip.accessory1=mint('acc_res_heat_s12');
  const cap=row(preview('cloak','cloak_fire_s12',db),'fire');
  assert.equal(cap.to.effect,'80%軽減');
  assert.equal(cap.limit,'上限到達');
  game.party[1].hp=0;
  const gearCap=row(preview('cloak','cloak_fire_s12',db),'fire');
  assert.equal(gearCap.to.effect,'60%軽減');
  assert.equal(gearCap.limit,'装備上限到達');
  member.equip.cloak=mint('cloak_fire_s12');
  const blocked=row(preview('arm','resist_light_arm_s12',db),'fire');
  assert.deepEqual(blocked.from,blocked.to);
  assert.equal(blocked.blocked,true);
});

test('毒耐性は基礎値込みで判定し、装備上限・完全ガードを区別する',()=>{
  const {game,member,mint,preview}=setup();
  const poison=row(preview('accessory1','acc_status_venom_s2'),'poison');
  assert.equal(poison.from.symbol,'-');
  assert.equal(poison.to.symbol,'○');
  member.equip.cloak=mint('cloak_status_dot_s12');
  const cap=row(preview('accessory1','acc_status_venom_s12'),'poison');
  assert.equal(cap.limit,'装備上限到達');
  assert.equal(cap.to.symbol,'◎');
  const immune=row(preview('accessory1','acc_status_venom_s2',passive(game,0,{nopoison:1})),'poison');
  assert.equal(immune.to.symbol,'★');
  assert.equal(immune.to.rate,'無効');
  assert.equal(immune.blocked,true);
});
