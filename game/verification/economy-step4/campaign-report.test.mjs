import test from 'node:test';
import assert from 'node:assert/strict';
import {collect,summarize,csv,surveySvg} from './campaign-report.mjs';

const sha='1'.repeat(40), mk=(arm,won,q,extra={})=>({
 publicAudit:true,limit:300,commit:sha,economyStep4:{arm,policy:'main',profile:'standard'},
 results:{public80:{rate:.8,runs:[{
  seedIndex:1,campaignSeed:0x9e3779b1,battles:5,asked:q,wipes:+!won,trips:2,
  publicAudit:{bosses:[{id:'map5_null_azravel',star:7,outcome:won?'win':'defeat',questions:9}]},
  economyStep4:{final:{gold:70,ap:[10,20]},events:[
   {star:7,kind:'victory_pending',gold:0,materials:{dust:4}},
   {star:7,kind:'return',gold:100,materials:{essence:1}},
   {star:7,kind:'enhance',gold:-30,materials:{essence:-1}},
  ],checkpoints:{7:{entry:{gold:0,ap:[1,2],levels:[11,12]},...(won?{clear:{gold:70,ap:[10,20],levels:[12,13]}}:{})}}},
  ...extra,
 }]}}
});

test('strictly validates exact commit, complete seeds and distinct cases',()=>{
 const a=mk('A',false,30);
 assert.throws(()=>collect({a,a2:a},{sha,seeds:[1]}),/duplicate/);
 assert.throws(()=>collect({a},{sha}),/incomplete seed/);
 assert.throws(()=>collect({a},{sha:'f'.repeat(40),seeds:[1]}),/expected/);
 assert.throws(()=>collect({a},{sha,seeds:[1],groups:['A/main/standard','B/main/standard']}),/missing or extra arms/);
 assert.throws(()=>collect({b:mk('B',false,30,{halt:'battle timeout'})},{sha,seeds:[1]}),/battle timeout/);
});

test('pairs fixed seeds and never treats unreached as zero stock or boss win',()=>{
 const groups=collect({b:mk('B',true,24),a:mk('A',false,30)},{sha,seeds:[1]});
 const report=summarize(groups);
 const b=report.summary.find(x=>x.arm==='B');
 assert.equal(b.finalReached,1);assert.equal(b.finalWon,1);assert.equal(b.pairedQuestions,-6);
 assert.equal(b.improvedFinal,1);assert.equal(b.worsenedFinal,0);
 assert.equal(b.goldIn,100);assert.equal(b.goldOut,30);assert.equal(b.ap,30);
 const a7=report.stages.find(x=>x.arm==='A'&&x.star===7);
 assert.equal(a7.reached,1);assert.equal(a7.cleared,0);assert.equal(a7.clearGold,null);
 assert.equal(report.cashFlow.find(x=>x.arm==='B'&&x.star===7&&x.reason==='enhance').outflow,30);
 const mat=report.resources.find(x=>x.arm==='B'&&x.id==='essence'&&x.reason==='ALL');
 assert.equal(mat.receivedTotal,1);assert.equal(mat.spentTotal,1);
 assert.match(csv([{a:'one,two',b:'three"four'},{a:null}]),/"one,two","three""four"\n,/);
 assert.match(surveySvg(report.summary),/aria-label=.*progression/);
});
