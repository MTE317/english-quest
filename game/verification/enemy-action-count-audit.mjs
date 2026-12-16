// 設計用の一次査定。ゲーム用のマスターには書き込まない。
// node game/verification/enemy-action-count-audit.mjs [--write]
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadLiveData } from './difficulty-design/live-data.mjs';
import { makeEnemy } from '../js/battle.js';
import { prepareBenchmarkEnemies } from './star-winrate/measure.mjs';
import { activeWorldEnemyCombatRules } from '../js/dungeon.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';

const live=await loadLiveData(), pin={};
pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin);
// This reproduces the historical one-action baseline, not the proposed runtime map.
const historical={...data,balance:{...data.balance,enemy_action_counts:{}}};
const sites=new Map(), encounters=new Map(), grades=new Map();
const source=data.worldEnemyRedesign;
const currentRules=activeWorldEnemyCombatRules(data);
const note=(id,node,encounter)=>{
  assert(data.monsters.has(id),'unknown live enemy: '+id);
  const origins=sites.get(id)??new Set();origins.add(node.rank);sites.set(id,origins);
  const contexts=encounters.get(id)??[];
  contexts.push(encounter);encounters.set(id,contexts);
};
const formation=(node,ids,floor,{bossId=null,bountyId=null,arena=false}={})=>{
  for(const id of new Set(ids)) note(id,node,{dungeonId:arena?null:node.id,floor,ids,bossId,bountyId,arena});
};
for(const node of data.worldRoutes.nodes){
  for(const s of node.sections??[]){
    const patterns=s.formation?.patterns??[];
    for(const id of s.formation?.strong??[])grades.set(id,'strong');
    for(const floor of s.floorNumbers){
      for(const p of patterns){
        if(!(p.weight>0))continue;
        formation(node,p.enemies,floor);
        for(const v of Object.values(p.seasonal_variants??{})){
          if(!(v.chance>0))continue;
          const ids=[...p.enemies];ids[v.slot]=v.to;
          formation(node,ids,floor);
        }
      }
    }
    // A pool entry without an authored formation should be verified before activation.
    for(const id of s.pool??[])if(!sites.has(id))note(id,node,{dungeonId:node.id,floor:s.floorNumbers[0],ids:[id],poolOnly:true});
  }
  for(const [floor,f] of Object.entries(node.fixedBattles??{})){
    grades.set(f.boss,({'中ボス':'midboss','地域ボス':'regionalBoss','任意ボス':'optionalBoss'})[f.label]);
    formation(node,f.enemies,Number(floor),{bossId:f.boss});
  }
  for(const b of node.bounties??[]){
    grades.set(b.id,'bounty');
    for(const floor of b.floors)for(const season of (data.seasonCalendarRetired?['all']:['spring','summer','autumn','winter'])){
      for(const [size,weight] of Object.entries(b.escortCounts)){
        if(!(weight>0))continue;
        const candidates=source.bountyEscorts[[node.key,b.id,floor,season,size].join('|')];
        assert(candidates?.length,'missing authored escorts');
        for(const [ids,chance] of candidates)if(chance>0)formation(node,[b.id,...ids],floor,{bountyId:b.id});
      }
    }
  }
}
for(const m of data.monsters.values())if(m.arenaOnly){
  grades.set(m.id,'arena');formation({rank:m.rank},[m.id],null,{bossId:m.id,arena:true});
}

function skillSignals(id,contexts){
  // The live site-specific action overrides can differ between appearances of the same species.
  const signals={wideBasic:false,repeatableWide:false,charge:false,heal:false,control:false};
  for(const c of new Map(contexts.map(c=>[[c.dungeonId,c.floor,c.bossId,c.bountyId].join('|'),c])).values()){
    const e=makeEnemy(data,id,{dungeonId:c.dungeonId,boss:c.bossId===id});
    if(c.bountyId===id){e.bounty=true;e.boss=false;}
    const [enemy]=prepareBenchmarkEnemies([e],c.arena?null:{...currentRules,dungeonId:c.dungeonId,floor:c.floor});
    for(const a of enemy.skillProfile?.skills??[]){
      const wide=a.targets==='all'||Number(a.targets)>1||a.sweep;
      signals.wideBasic ||= Boolean(a.basic&&wide);
      signals.repeatableWide ||= Boolean(a.kind==='attack'&&wide&&!a.cooldown);
      signals.charge ||= a.kind==='charge';
      signals.heal ||= a.kind==='heal';
      signals.control ||= [a.status,...(a.ailments??[]).map(x=>x.id)].some(st=>['sleep','freeze','stun','petrify','paralysis','charm','confusion'].includes(st));
    }
  }
  return signals;
}
const rows=[];
for(const [id,stars] of sites){
  const m=data.monsters.get(id), contexts=encounters.get(id);
  const grade=grades.get(id)??source.enemies[id]?.grade??(m.season&&m.season!=='all'?'seasonal':'normal');
  const role=m.skillProfile?.role??source.enemies[id]?.role??m.role;
  const maxFormation=Math.max(...contexts.map(c=>c.ids.length));
  const minFormation=Math.min(...contexts.map(c=>c.ids.length));
  const maxStar=Math.max(...stars);
  const risk=skillSignals(id,contexts);
  const heavy=role==='重戦士';
  const support=role==='回復'||role==='護衛'||role==='支援';
  let candidate=1, reason='通常・季節敵：複数体で手数を確保';
  if(grade==='strong'){
    if(maxFormation<=2&&!risk.wideBasic&&!risk.repeatableWide&&!support&&(!heavy||maxFormation===1)){
      candidate=2;reason='少人数の特別戦：手数型の候補';
    }else reason='強敵：重い一撃・範囲技・複数体編成の圧力を優先';
  }else if(['midboss','regionalBoss','optionalBoss','bounty','arena'].includes(grade)){
    if(maxFormation>=3){
      reason='取り巻きを含めた行動数が多いので維持';
    }else if((heavy||support)&&grade!=='arena'&&['midboss','bounty'].includes(grade)){
      reason='重い一撃・補助の個性を優先';
    }else if((grade==='regionalBoss'||grade==='optionalBoss'||grade==='arena')&&maxStar>=4&&maxFormation===1&&!risk.wideBasic&&!risk.repeatableWide&&!risk.heal&&!heavy){
      candidate=3;reason='終盤の単独決戦：3枠まで比較測定';
    }else{
      candidate=2;reason='単独または少数の決戦：2枠で味方の対応機会を確保';
    }
  }
  // For the next phase, use a real maximum-size formation rather than a made-up solo opponent.
  const representative=contexts.filter(c=>!c.poolOnly).sort((a,b)=>b.ids.length-a.ids.length)[0]??contexts[0];
  const current=makeEnemy(historical,id,{dungeonId:representative.dungeonId,boss:representative.bossId===id}).actionCount;
  rows.push({id,name:m.name,grade,stars:[...stars].sort((a,b)=>a-b),role,minFormation,maxFormation,current,candidate,reason,risk,representative,
    verification:candidate>1?'要：同一編成・同一seedで1回対候補の勝率/消耗比較':'維持候補'});
}
rows.sort((a,b)=>Math.min(...a.stars)-Math.min(...b.stars)||a.grade.localeCompare(b.grade)||a.id.localeCompare(b.id));
const summary={};
for(const {grade,candidate} of rows){
  const group=summary[grade]??={total:0,1:0,2:0,3:0,4:0};
  group.total++;group[candidate]++;
}
const result={status:'design-only / spoiler-containing / not applied',worldRevision:data.worldRoutes.encounterRevision,
  total:rows.length,summary,rows};
assert(rows.every(r=>r.current===1),'historical baseline must use one action');
if(process.argv.includes('--write'))writeFileSync(new URL('../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({total:result.total,summary},null,2));
