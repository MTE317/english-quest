// Verification-only candidates applied to the native game's data view.
import assert from 'node:assert/strict';
export const arms=['control','hp-growth','armor','both'];
export function survivabilityData(source, arm) {
  assert(arms.includes(arm), 'unknown survivability arm');
  if(arm==='control') return source;
  const data={...source};
  if(arm==='both'||arm==='hp-growth'){
    const original=source.balance.player.hp;
    assert.equal(original,'70 + g*30 + (Lv-1)*g*9','update the controlled HP candidate for changed baseline');
    data.balance={...source.balance,player:{...source.balance.player,
      hp:'('+original+') - max(0,Lv-10)*g*0.72'}};
  }
  if(arm==='both'||arm==='armor'){
    const trial=source.introEquipmentTrial;
    assert.equal(trial.maxStar,7);
    const rows=new Map();
    let changed=0;
    for(const [id,row] of trial.rows){
      const def=source.equipment.get(id);
      if(row.star<=2 || !['head','body','arm','shield'].includes(def?.slot)){rows.set(id,row);continue;}
      const baseline=row.base;
      const factor=1+0.04*(row.star-2);
      assert(baseline.def>0||baseline.res>0,id);
      const base={...baseline};
      for(const k of ['def','res']) if(k in base)base[k]*=factor;
      rows.set(id,{...row,base});
      changed++;
    }
    assert(changed>0);
    data.introEquipmentTrial={...trial,rows};
  }
  return data;
}
