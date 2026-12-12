import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';

test('公開起動は上位の試遊マスターを要求せず、明示した試遊データが欠ける場合だけ失敗し再試行できる',async()=>{
  const seen=new Set(), fetch=globalThis.fetch;
  let preview=false, missing=true;
  globalThis.fetch=async input=>{
    const url=new URL(input),name=url.pathname.split('/').at(-1);
    seen.add(name);
    if(name==='star7_equipment_trial.json' && missing) return new Response('',{status:404});
    try {
      const contents=await readFile(url,'utf8');
      if(preview&&name==='intro_equipment_trial.json')return Response.json({...JSON.parse(contents),enabled:true,maxStar:7,decorators:true,publish:false});
      if(preview&&/^(star[2-7]|cloak_accessory)_equipment_trial\.json$/.test(name))
        return Response.json({...JSON.parse(contents),enabled:true});
      return new Response(contents);
    } catch (error) {
      if(error.code==='ENOENT')return new Response('',{status:404});
      throw error;
    }
  };
  try {
    const {loadGameData: live}=await import('../js/gamedata.js?preview-loader-live-test');
    assert.equal((await live({publishEquipment:false})).introEquipmentTrial,undefined);
    assert(!seen.has('star2_equipment_trial.json'));
    assert(!seen.has('cloak_accessory_equipment_trial.json'));
    preview=true;
    const {loadGameData: trial}=await import('../js/gamedata.js?preview-loader-opt-in-test');
    await assert.rejects(trial(),/star7_equipment_trial.json.*404/);
    missing=false;
    const {introEquipmentTrial: active}=await trial();
    assert.equal(active.maxStar,7);
    assert.equal(active.decor,true);
    assert.equal(active.rows.size,758);
  } finally { globalThis.fetch=fetch; }
});
