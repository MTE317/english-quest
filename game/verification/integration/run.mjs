// Run from a clean checkout. No player saves, browser profiles or runtime edits.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync,readFileSync,writeFileSync,openSync,closeSync} from 'node:fs';
import {loadPublicAdventureData} from '../difficulty-design/live-data.mjs';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {defaultPartySpecs} from '../../js/game-state.js';
import {substitutes} from './jobs.mjs';
import {pinEnemyBehaviorRelease} from '../../js/enemy-redesign-runtime.js';
import {rates,summarizeBattles,summarizeTrips} from './summary.mjs';

const [stage,output,count,star,job] = process.argv.slice(2);
const smoke = stage === 'smoke';
const limit = Number(count ?? (stage==='campaign' ? 220 : 1));
assert(['smoke','battle','roles','pressure','campaign','jobs'].includes(stage) && output &&
  Number.isSafeInteger(limit) && limit > 0 && (!smoke || !count) && (stage==='jobs' ? Number.isInteger(+star) && +star>=1 && +star<=12 && process.argv.length<=7 : process.argv.length<=5),
  'node game/verification/integration/run.mjs smoke|battle|roles|pressure|campaign NEW_DIR [draws or trip limit] or jobs NEW_DIR draws star [jobId]');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const git = (...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const sha = git('rev-parse','HEAD');
assert.equal(git('status','--porcelain','--','data','game/js','game/tests','game/verification','sim'),'',
  '未コミットの差分があります。検証コードとデータを同じ版に固定してください');
const {data:d,catalog} = await loadPublicAdventureData();
const sites = d.worldRoutes.nodes.filter(n=>!n.pending);
const gems = magicStoneCatalog.listItems();
const jobs = substitutes(d,defaultPartySpecs(d));
if(job)assert(jobs.includes(job),job);
const enemyRelease={};pinEnemyBehaviorRelease(enemyRelease);
const manifest = {...enemyRelease,job,star:star?+star:undefined,sha,node:process.version,stage,limit,rates,jobs:d.jobs.length,
  skills:d.skills.size,sites:sites.length,gear:d.fixedEquipmentCatalog.models.length,
  gems:gems.length,recipes:gems.reduce((n,g)=>n+d.magicStoneRecipesV1.get(g.itemId).options.length,0),
  words:catalog.lexicon.words.length};
assert.deepEqual(catalog.activeLearningTypes,['words']);
assert.deepEqual([manifest.jobs,manifest.sites,manifest.gear,manifest.gems,manifest.recipes,manifest.words],
  [50,123,1457,738,738,1600]);
assert(d.currentBattleOnly && d.fixedEquipmentPublicRelease && d.currentSkillCatalogOnly);
if (manifest.skills===850) console.warn('850技能の版です。ジョブ再設計後の最終結果には使えません。');
const out = resolve(output);
mkdirSync(out);
const save = (name,obj)=>writeFileSync(join(out,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
save('manifest.json',manifest);
console.log(manifest);
const read = path=>readFileSync(path,'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
function run(script,args,settings,file) {
  // Ignore stale fixture/resume and policy overrides inherited from earlier runs.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(PATH|SystemRoot|HOME|TEMP|TMP|TMPDIR|USERPROFILE|LANG|PATHEXT|ComSpec)$/i.test(k)));
  const fd = file ? openSync(file,'wx') : null;
  try {
    execFileSync(process.execPath,['game/verification/'+script,...args.map(String)],
      {cwd:root,env:{...env,...settings},stdio:['ignore',fd??'inherit','inherit']});
  } finally { if(fd!==null)closeSync(fd); }
}
let anomalies = 0;
if (smoke || stage==='campaign') {
  const trips = [];
  for (const tag of (smoke ? ['a'] : ['a','b','c'])) for (const accuracy of (smoke ? [.9] : rates)) {
    const path = join(out,'campaign-'+tag+'-'+accuracy+'.jsonl');
    run('magic-b7/campaign.mjs',[accuracy,tag],{BASE_SHA:sha,PUBLIC_CAMPAIGN:'1',FIXED_RELEASE:'1',
      NEW_MAGIC:'1',MAX_TRIPS:String(smoke?2:limit),STOP_TARGET:'map20-main',EFFECTS:'none',FOCUS:'auto',
      ...(!smoke?{CHECKPOINT:join(out,'checkpoint-'+tag+'-'+accuracy+'.json'),ARENA_CHECKPOINT_DIR:join(out,'arena-checkpoints-'+tag+'-'+accuracy)}:{})},path);
    const result = summarizeTrips(read(path),sha,accuracy);
    trips.push(result);
    console.log(result);
  }
  save('progress.json',trips);
}
if (stage!=='campaign') {
  const stars = star ? [+star] : smoke ? [1,6,12] : Array.from({length:12},(_,i)=>i+1);
  const mode = ['roles','pressure','jobs'].includes(stage) ? stage : 'matched';
  const modes = mode==='jobs' ? ['balanced',...(job?[job]:jobs)] : mode==='roles' ? ['none','physical','magic','defense','healing','status']
    : [mode==='pressure'?'pressure':'balanced'];
  const path = join(out,'battles.jsonl');
  run('phase-bf/native-comparison.mjs',stars,{OUT:path,KITS:join(out,'teams.jsonl'),
    ...(job?{PROBE_JOB:job}:{}),MODE:mode,ACCURACIES:rates.join(','),DRAWS:String(limit),REPRESENTATIVE:smoke?'1':'0',ROLE_SITES:smoke?'1':'2'});
  if(mode==='jobs') {
    const [base,...variants]=read(join(out,'teams.jsonl'));
    assert.deepEqual([base,...variants].map(x=>x.mode),modes);
    for(const variant of variants) {
      const changed = variant.fixture.filter((m,i)=>{
        if(m.job!==base.fixture[i].job)return true;
        assert.deepEqual(m,base.fixture[i]);
        return false;
      });
      assert.deepEqual(changed.map(x=>x.job),[variant.mode]);
    }
  }
  const result = summarizeBattles(read(path),stars,modes,stage==='battle'?sites.map(n=>n.id):null);
  save('battle-summary.json',result);
  anomalies = result.anomalies.length;
  console.log({battles:result.battles,sites:result.sites,emptyCells:result.cells.filter(x=>!x.n).length,anomalies});
}
assert.equal(git('rev-parse','HEAD'),sha,'実行中に版が変わりました');
assert.equal(anomalies,0,'時間切れ・行動拒否の詳細を確認してください');
save('finished.json',{sha,stage});
