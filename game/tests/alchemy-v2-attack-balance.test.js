import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog} from '../js/alchemy-v2.js';

const single=[125,200,300,325,475,875,1200,2100,2700,3500];
const area=[50,75,100,150,210,300,400,1050,1350,1750];

test('attack item bases vary by scope without changing attributes, fees or doses',()=>{
 const {items,recipes}=alchemyCatalog(10);
 const published=items.filter(it=>it.effect==='alchemy_attack'&&it.alchemyV2.star<=7);
 assert.equal(published.length,168);
 for(let star=1;star<=10;star++){
  const attacks=items.filter(it=>it.effect==='alchemy_attack'&&it.alchemyV2.star===star);
  assert.equal(attacks.length,24);
  assert.equal(new Set(attacks.map(it=>it.alchemyV2.key)).size,12);
  for(const it of attacks){
   const all=it.target==='enemies';
   const expected=(all?area:single)[star-1];
   assert.equal(it.value,expected,it.id);
   assert(it.description.includes((all?'1体あたり基礎威力':'基礎威力')+expected),it.id);
   const r=recipes.find(r=>r.result===it.id);
   assert.equal(r.qty,'3',it.id);
   assert.equal(r.gold,[600,1200,2400,3600,6000,7500,10500,15000,21000,30000][star-1],it.id);
   assert.match(r.materials,new RegExp('^mana_star_'+star+':3\\|essence_v2_.+_'+Math.ceil(star/2)+':1$'),it.id);
  }
 }
});
