import assert from 'node:assert/strict';
import test from 'node:test';
import { auditLineup, buildLineupAuditData, namedPlacements } from '../verification/drop-refresh/lineup-audit.mjs';
import { definitionForInstance } from '../js/individual-equipment.js';
import { rollDropRefreshGearSet } from '../js/drop-refresh.js';

const data=buildLineupAuditData();

test('全59の公開固有枠は同★、6枠候補、固定と乱数効果の分離を維持する',()=>{
  const audit=auditLineup(data);
  assert.equal(audit.named.length,59);
  assert.equal(audit.named.reduce((n,row)=>n+row.candidates.length,0),70);
  for(const row of audit.named){
    assert.ok(row.candidates.length,row.site);
    for(const c of row.candidates){
      assert.equal(c.actualId,c.id,row.site);
      assert.equal(c.rarity,'origin',c.id);
      assert.equal(c.slots,6,c.id);
      assert.deepEqual(c.duplicates,[],c.id);
      assert.ok(Object.keys(c.fixed).length,c.id);
    }
  }
  assert.deepEqual(audit.stars.flatMap(s=>s.rows.flatMap(r=>r.dominance)),[]);
});

test('低い抽選でも固有だけレア保証。追加の共通枠と旧固有個体は変更しない',()=>{
  const old={
    u_bounty_almiraj_new:'FIRST_SPD',u_bounty_oberon_new:'HEAL_POWER',
    u_bounty_grimgar_new:'COUNTER',u_stone_giant:'ALL_STATUS_RES',
  };
  const seen=new Set();
  for(const {node,id,role,candidates} of namedPlacements(data)){
    let lower=0;
    const total=candidates.reduce((sum,c)=>sum+c.weight,0);
    for(const {def,weight} of candidates){
      const selection=(lower+weight/2)/total;
      lower+=weight;
      const roll=ranked=>{
        const sequence=[0,selection,0];
        return rollDropRefreshGearSet(data,{}, {monsterId:id,boss:role==='boss',bounty:role==='bounty'},
          node.rank,()=>sequence.shift()??0,undefined,ranked,true,{lineupGeneration:0});
      };
      const [named,common]=roll(true);
      assert.equal(named.id,def.id);
      assert.equal(definitionForInstance(data,named).star,node.rank);
      assert.equal(named.rarity,'rare');
      assert.equal(Object.keys(named.affixes).length,2);
      if(common){
        assert.equal(common.rarity,'common');
        assert.equal(definitionForInstance(data,common).unique,false);
      }
      if(old[def.id]){
        const key=old[def.id];
        seen.add(def.id);
        assert.equal(definitionForInstance(data,named).intrinsicEffects[key],def.uniquePool[key]);
        assert.ok(!Object.hasOwn(definitionForInstance(data,roll(false)[0]).intrinsicEffects,key));
      }
    }
  }
  assert.deepEqual([...seen].sort(),Object.keys(old).sort());
});
