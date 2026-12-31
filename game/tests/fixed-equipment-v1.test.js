import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FIXED_EQUIPMENT_COUNTS,FIXED_EQUIPMENT_SCHEMA,FIXED_EQUIPMENT_FILES,
  buildFixedEquipmentCatalog,makeFixedEquipmentGear,mintFixedEquipmentBatch,
  fixedEquipmentPerformance,fixedEquipmentName,isFixedEquipmentGear,
  loadFixedEquipmentCatalog,
} from '../js/fixed-equipment.js';
import {
  LEGACY_DROP_CATEGORIES,FIXED_DROP_CATEGORIES,FIXED_SITE_MULTIPLIERS,FIXED_CATEGORY_MULTIPLIERS,FIXED_PRECISE_MULTIPLIERS,
  FIXED_QUALITY_MULTIPLIERS,FIXED_ROLE_QUALITY,FIXED_QUANTITY_EXTRA_CHANCE,FIXED_ARMOR_PART_MULTIPLIER,
  fixedDropDistribution,fixedQualityDistribution,rollFixedEquipmentDrops,
} from '../js/fixed-equipment-drops.js';
const files = FIXED_EQUIPMENT_FILES.map(file=>new URL('../../data/'+file,import.meta.url));
const packs=files.map(file=>JSON.parse(fs.readFileSync(file,'utf8')));
const catalog=buildFixedEquipmentCatalog(packs);
const a4=JSON.parse(fs.readFileSync(new URL('../../docs/design/equipment-magic-stones-20261229/drop-quality-a2-a4/a4/candidate.json',import.meta.url),'utf8'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const sum=(a,fn=x=>x)=>a.reduce((s,x)=>s+fn(x),0);
const item=(id,q)=>({equipmentSchema:FIXED_EQUIPMENT_SCHEMA,id,quality:q});
const near=(a,b,eps)=>assert.ok(Math.abs(a-b)<=eps,`${a} outside ${b} ± ${eps}`);

test('all 1457 models, 188 series and 5828 qualities resolve the projected integers without legacy scaling',()=>{
  assert.equal(catalog.size,1457);
  assert.equal(new Set(catalog.models.map(m=>m.series)).size,188);
  assert.equal(catalog.atStar(12).length,188);
  for(const [cat,count] of Object.entries(FIXED_EQUIPMENT_COUNTS)) assert.equal(catalog.models.filter(m=>m.category===cat).length,count);
  let count=0;
  for(const m of catalog.models) for(let q=0;q<=3;q++){
    const gear={...item(m.id,q),enh:10,rarity:'origin',affixes:{MAG:9999},enchants:[{stat:'STR',value:9999}],
      craftBaseMultiplier:10,dropBaseMultiplier:9,craftFixedEffects:{MND:900}};
    const result=fixedEquipmentPerformance(catalog,gear);
    assert.deepEqual(result.base,Object.fromEntries(Object.entries(m.qualityBase[q]).map(([k,v])=>[k==='scythe_spell'?'scytheSpell':k,v])));
    assert.deepEqual(result.fixed,m.fixed);
    assert.equal(result.star,m.star);
    assert.equal(result.requiredLevel,1);
    assert.equal(result.canEnhance,false);
    assert.equal(fixedEquipmentName(catalog,gear),m.name+(q?` +${q}`:''));
    count++;
  }
  assert.equal(count,5828);
});

test('★12 reaches every series and +3 never exceeds later real same-series +0',()=>{
  const series=[...new Set(catalog.models.map(m=>m.series))];
  for(const id of series){
    const rows=catalog.series(id);
    assert.equal(rows.at(-1).star,12);
    for(let i=1;i<rows.length;i++) for(const k of Object.keys(rows[i-1].qualityBase[3]))
      assert.ok(rows[i-1].qualityBase[3][k]<=rows[i].qualityBase[0][k],id);
  }
  assert.equal(catalog.get('weapon_sword_1h_s1').qualityBase[3].weapon,69);
  assert.equal(catalog.get('weapon_sword_1h_s12').qualityBase[3].weapon,1398);
  assert.equal(catalog.get('cloak_travel_s1').qualityBase[3].res,9);
  assert.equal(catalog.get('acc_stat_spd_s1').qualityBase[3].spd,6);
  const scythe=catalog.models.find(m=>m.subtype==='scythe');
  const p=fixedEquipmentPerformance(catalog,item(scythe.id,3));
  assert.ok(p.base.scytheSpell>0);assert.equal(p.base.spell,undefined);
  const staff=catalog.models.find(m=>m.subtype==='staff');
  assert.ok(fixedEquipmentPerformance(catalog,item(staff.id,0)).base.spell>0);
  assert.equal(catalog.get('weapon_gun_1h_s2').fixed.dex_ref,.8);
});

test('schema tag required, no accidental old ID conversion or mutable master, invalid q rejected',()=>{
  const m=catalog.get('heavy_body_s1');
  assert.equal(isFixedEquipmentGear({id:m.id,enh:3}),false);
  assert.throws(()=>fixedEquipmentPerformance(catalog,{id:m.id,enh:3}),/新固定装備/);
  for(const q of [undefined,null,-1,4,1.5,'1',NaN,Infinity]) assert.throws(()=>fixedEquipmentPerformance(catalog,item(m.id,q)),/品質/);
  assert.throws(()=>fixedEquipmentPerformance(catalog,item('missing',0)),/存在/);
  assert.throws(()=>{m.qualityBase[0].def=9000},TypeError);
  assert.throws(()=>{catalog.models.pop()},TypeError);
  assert.throws(()=>{m.fixed.weight=0},TypeError);
});

test('reject incomplete, duplicate, malformed and non-increasing catalogs atomically',()=>{
  assert.throws(()=>buildFixedEquipmentCatalog(packs.slice(1)),/5カテゴリ/);
  assert.throws(()=>buildFixedEquipmentCatalog([packs[0],packs[0],...packs.slice(2)]),/カテゴリ/);
  for(const mutate of [
    a=>a[0].models[0].qualityBase[1]={...a[0].models[0].qualityBase[0]},
    a=>a[0].models[0].fixed.weight=-1,
    a=>a[0].models[0].requiredLevel=0,
    a=>a[0].models[0].qualityBase[0].weapon=Infinity,
    a=>a[0].models[1].id=a[0].models[0].id,
    a=>a[0].source_sha256='bad',
  ]){const input=structuredClone(packs);mutate(input);assert.throws(()=>buildFixedEquipmentCatalog(input),/固定装備マスター/);}
});

test('mint produces stable serializable identities and consumes UIDs only after complete batch validation',()=>{
  const game={nextUid:10};
  const id='weapon_sword_1h_s1',id2='heavy_body_s1';
  assert.throws(()=>mintFixedEquipmentBatch(catalog,game,[{id,quality:1},{id:'bad',quality:0}]),/存在/);
  assert.equal(game.nextUid,10);
  const a=makeFixedEquipmentGear(catalog,game,id,2);
  assert.deepEqual(a,{uid:10,equipmentSchema:FIXED_EQUIPMENT_SCHEMA,id,quality:2});
  const b=mintFixedEquipmentBatch(catalog,game,[{id:id2,quality:0},{id,quality:3}]);
  assert.deepEqual(b.map(g=>g.uid),[11,12]);assert.equal(game.nextUid,13);
  assert.deepEqual(fixedEquipmentPerformance(catalog,JSON.parse(JSON.stringify(a))),fixedEquipmentPerformance(catalog,a));
  assert.deepEqual(mintFixedEquipmentBatch(catalog,game,[]),[]);
  assert.equal(game.nextUid,13);
  assert.throws(()=>mintFixedEquipmentBatch(catalog,{nextUid:Number.MAX_SAFE_INTEGER},[{id,quality:0}]),/UID/);
});

test('B keeps base distributions and upgrades the three paid controls',()=>{
  for(const [actual,key] of [[LEGACY_DROP_CATEGORIES,'base_category_weight'],[FIXED_SITE_MULTIPLIERS,'siteMultiplier'],
    [FIXED_CATEGORY_MULTIPLIERS,'categoryMultiplier'],[FIXED_ROLE_QUALITY,'base_quality']])
    assert.deepEqual(actual,a4[key]);
  assert.deepEqual(FIXED_PRECISE_MULTIPLIERS,{weapon:20,armor:9,shield:12,cloak:12,accessory:12});
  assert.deepEqual(FIXED_QUALITY_MULTIPLIERS,[1,1,2,3]);
  assert.equal(FIXED_QUANTITY_EXTRA_CHANCE,.40);
  assert.equal(FIXED_ARMOR_PART_MULTIPLIER,15);
});

test('every star: normal distribution sums to one, categories exact, subtype groups and models uniform',()=>{
  for(let star=1;star<=12;star++){
    const rows=fixedDropDistribution(catalog,star);
    assert.equal(rows.length,catalog.atStar(star).length);close(sum(rows,r=>r.probability),1);
    for(const [cat,v] of Object.entries(FIXED_DROP_CATEGORIES)){
      const list=rows.filter(r=>catalog.get(r.id).category===cat);close(sum(list,r=>r.probability),v/100);
      const groups=new Map();
      for(const r of list){const m=catalog.get(r.id);const group=cat==='armor'?m.subtype+':'+m.slot:cat==='accessory'?'all':m.subtype;
        if(!groups.has(group))groups.set(group,[]);groups.get(group).push(r.probability);}
      for(const weights of groups.values()){close(sum(weights),v/100/groups.size);
        for(const w of weights)close(w,weights[0]);}
    }
  }
});

test('site and focus weights compose, detailed armor replaces ×9 with ×15 and invalid targets rejected',()=>{
  const sword=r=>catalog.get(r.id).subtype==='sword';
  const no=fixedDropDistribution(catalog,3,3,{legacy:true,siteCategory:'weapon'});
  close(sum(no.filter(sword),x=>x.probability),.03571428571428571);
  const yes=fixedDropDistribution(catalog,3,3,{legacy:true,siteCategory:'weapon',focus:{mode:'precise',category:'weapon',subtype:'sword'}});
  close(sum(yes.filter(sword),x=>x.probability),20/47);
  const head=r=>catalog.get(r.id).category==='armor'&&catalog.get(r.id).subtype==='heavy'&&catalog.get(r.id).slot==='head';
  const untreated=fixedDropDistribution(catalog,12,12,{legacy:true});
  const w=sum(untreated.filter(head),x=>x.probability);
  const target=fixedDropDistribution(catalog,12,12,{legacy:true,focus:{mode:'precise',category:'armor',subtype:'heavy',slot:'head'}});
  close(sum(target.filter(head),x=>x.probability),w*15/(1+14*w));
  assert.throws(()=>fixedDropDistribution(catalog,1,2,{legacy:true,focus:{mode:'precise',category:'weapon',subtype:'gun'}}),/現★/);
  assert.throws(()=>fixedDropDistribution(catalog,1,1,{legacy:true,focus:{mode:'precise',category:'cloak',subtype:'cloak'}}),/詳細/);
  assert.throws(()=>fixedDropDistribution(catalog,1,4),/ドロップ★/);
  assert.throws(()=>fixedDropDistribution(catalog,1,3,{trialRevision:8}),/ドロップ★/);
});

test('quality normalized by band and role, count limits and upper star always +0',()=>{
  for(let star=1;star<=12;star++) for(const role of Object.keys(FIXED_ROLE_QUALITY)){
    const normal=fixedQualityDistribution(star,role);
    close(sum(normal),1);normal.forEach((p,i)=>close(p,FIXED_ROLE_QUALITY[role][i]));
    const boosted=fixedQualityDistribution(star,role,true);
    close(sum(boosted),1);assert.ok(boosted[3]>normal[3]);
    const min=role==='normal'||role==='strong'?1:role==='midboss'?2:role==='boss'?3:4;
    const max=role==='normal'||role==='strong'?2:min;
    const low=rollFixedEquipmentDrops(catalog,{independent:false,star,role},()=>0);
    assert.equal(low.length,min);
    for(const d of low){assert.equal(catalog.get(d.id).star,Math.min(12,star+1));assert.equal(d.quality,0);}
    const high=rollFixedEquipmentDrops(catalog,{independent:false,star,role,quality:true},()=>.999999);
    assert.equal(high.length,max);
    for(const d of high){assert.equal(catalog.get(d.id).star,star);assert.equal(d.quality,3);}
    assert.equal(rollFixedEquipmentDrops(catalog,{independent:false,star,role,quantity:true,quality:true},()=>0).length,min*2);
  }
  assert.throws(()=>rollFixedEquipmentDrops(catalog,{star:13,role:'boss'},()=>0),/★/);
  assert.throws(()=>rollFixedEquipmentDrops(catalog,{star:1,role:'unknown'},()=>0),/区分/);
});

test('ordinary count threshold, independent non-recursive extra draws, band-independent quality',()=>{
  for(const role of ['normal','strong']){
    const threshold=role==='normal' ? .5 : .75;
    for(const [r,count] of [[0,1],[threshold-1e-6,1],[threshold,2],[.999999,2]])
      assert.equal(rollFixedEquipmentDrops(catalog,{independent:false,star:1,role},()=>r).length,count);
    for(const [r,count] of [[.399999,2],[.40,1]])
      assert.equal(rollFixedEquipmentDrops(catalog,{independent:false,star:12,role,quantity:true},()=>r).length,count);
  }
  for(let star=1;star<=12;star++)close(fixedQualityDistribution(star,'normal',true)[3],.06/1.12);
});

test('seeded smoke: higher star around 10%, extra count around 40%, quality independent of model',()=>{
  let seed=381;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  let total=0,upper=0,same=0,q3=0;
  for(let i=0;i<3000;i++){
    const a=rollFixedEquipmentDrops(catalog,{independent:false,star:8,role:'boss',quantity:true,quality:true},rng);
    for(const d of a){
      total++;if(catalog.get(d.id).star===9){upper++;assert.equal(d.quality,0);}
      else{same++;if(d.quality===3)q3++;}
    }
  }
  near(total/3000,4.2,.08);near(upper/total,.1,.012);
  near(q3/same,fixedQualityDistribution(8,'boss',true)[3],.014);
});

test('browser catalog loader rejects partial fetch and retries; default load exposes only immutable new catalog',async()=>{
  const old=globalThis.fetch;
  let fail=true, fetched=[];
  globalThis.fetch=async input=>{
    const url=new URL(input);
    assert.ok(files.some(file=>file.href===url.href),url.href);
    fetched.push(url.href);
    if(fail&&url.pathname.endsWith('/shield.json'))return new Response(null,{status:404});
    return new Response(fs.readFileSync(url),{status:200});
  };
  try{
    await assert.rejects(loadFixedEquipmentCatalog(),/404/);
    fail=false;fetched=[];
    const [a,b]=await Promise.all([loadFixedEquipmentCatalog(),loadFixedEquipmentCatalog()]);
    assert.strictEqual(a,b);assert.equal(a.size,1457);assert.equal(fetched.length,5);
  }finally{globalThis.fetch=old;}
});

test('STEP7: all 640 defense items have a reachable precise target at the designed weight',()=>{
  const cape={cloak_fast:'mobility',cloak_dodge:'mobility',cloak_balanced:'mobility',
    cloak_single:'single',cloak_null:'single',cloak_multi:'multi',cloak_status:'status'};
  const counts={armor:0,shield:0,cloak:0,accessory:0};
  let oldCount=0;
  for(let star=1;star<=12;star++){
    const base=fixedDropDistribution(catalog,star,star,{legacy:true});
    oldCount+=fixedDropDistribution(catalog,star,star,{oldPool:true}).length;
    const groups=new Map();
    for(const r of base){
      const m=catalog.get(r.id),category=m.category;
      if(category==='weapon')continue;
      counts[category]++;
      const subtype=category==='cloak'?cape[m.fixed.kind]:category==='accessory'?m.fixed.kind:m.subtype;
      assert.ok(subtype,m.id);
      const key=JSON.stringify({mode:'precise',category,subtype,...(category==='armor'?{slot:m.slot}:{})});
      if(!groups.has(key))groups.set(key,new Set());
      groups.get(key).add(m.id);
    }
    for(const [key,targets] of groups){
      const focus=JSON.parse(key);
      const mult=focus.slot?15:12;
      const denominator=1+(mult-1)*sum(base.filter(r=>targets.has(r.id)),r=>r.probability);
      const result=new Map(fixedDropDistribution(catalog,star,star,{legacy:true,focus}).map(r=>[r.id,r.probability]));
      for(const r of base)close(result.get(r.id),r.probability*(targets.has(r.id)?mult:1)/denominator);
    }
  }
  assert.deepEqual(counts,{armor:200,shield:60,cloak:141,accessory:239});
  assert.equal(oldCount,1401);
});
