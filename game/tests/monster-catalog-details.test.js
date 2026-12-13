import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { catalogSites, catalogEnemyProfiles, catalogAction, catalogAffinityGroups } from '../js/monster-catalog-details.js';
import { makeEnemy } from '../js/battle.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { monsterCatalogDetail } from '../js/ui/monster-catalog-view.js';

test('図鑑の行動・能力は公開遠征の現行値と一致し、未遭遇地点を追加しない',async()=>{
  const data=await loadLiveData(), monster=data.monsters.get('pollen_bug');
  const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  assert.ok(monster&&node);
  const game={catalog:{monsters:[monster.id],encounterSites:{[monster.id]:{[node.id]:[1]}}},
    worldJourney:{seen:data.worldRoutes.nodes.map(n=>n.key)}};
  const sites=catalogSites(data,game,monster);
  assert.deepEqual(sites.map(s=>s.id),[node.id]);
  assert.equal(sites[0].observed,true);
  const p=catalogEnemyProfiles(data,monster,sites[0])[0];
  const pin={};pinEnemyStatPreview(data,pin);
  const live=encounterStatsForRun(data,pin);
  const actual=makeEnemy(live,monster.id,{dungeonId:node.id});
  assert.equal(p.enemy.maxHp,actual.maxHp);
  assert.equal(p.enemy.lv,actual.lv);
  const basic=catalogAction(data,p.skills.find(s=>s.basic));
  assert.equal(basic.name,'花羽の風');
  assert.equal(basic.type,'魔法');
  assert.equal(basic.element,'風');
  assert.ok(p.skills.some(s=>catalogAction(data,s).statuses.includes('麻痺')));
  const old={catalog:{monsters:[monster.id]},worldJourney:{seen:[node.key]}};
  assert.equal(catalogSites(data,old,monster)[0].observed,false);
  assert.deepEqual(monsterCatalogDetail(data,{catalog:{monsters:[]}},monster),[]);
});

test('属性耐性の通常は集約し、弱点・耐性だけを種類別に列挙する',()=>{
  assert.deepEqual(catalogAffinityGroups([{name:'毒',symbol:'〇'},{name:'睡眠',symbol:'〇'}]),
    [{symbol:'〇',label:'通常',names:[],summary:'すべて通常'}]);
  assert.deepEqual(catalogAffinityGroups([{name:'炎',symbol:'◎'},{name:'氷',symbol:'△'},{name:'風',symbol:'〇'}]),
    [{symbol:'◎',label:'弱点',names:['炎']},{symbol:'△',label:'耐性',names:['氷']},{symbol:'〇',label:'通常',names:[],summary:'その他：通常'}]);
});
