import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=process.argv[2]?path.resolve(process.argv[2]):fs.mkdtempSync(path.join(os.tmpdir(),'eq-step5-'));
fs.mkdirSync(out,{recursive:true});
const read=n=>JSON.parse(fs.readFileSync(path.join(here,n),'utf8'));
const adjust=read('adjustment-proposal.json');
const config=[
  {
    "name": "main",
    "options": {
      "mode": "main",
      "samples": 6,
      "bossSamples": 48,
      "seedBase": 20262507
    }
  },
  {
    "name": "arrival",
    "options": {
      "mode": "ready",
      "samples": 12,
      "seedBase": 20262707
    }
  },
  {
    "name": "patterns",
    "options": {
      "mode": "patterns",
      "patternSamples": 8,
      "seedBase": 20262907
    }
  },
  {
    "name": "bounty",
    "options": {
      "mode": "bounty",
      "bountySamples": 24,
      "seedBase": 20263107
    }
  },
  {
    "name": "sensitivity",
    "options": {
      "mode": "sensitivity",
      "samples": 8,
      "seedBase": 20263307
    }
  }
];
for(const c of config){const cfg=path.join(out,c.name+'.config.json'),dest=path.join(out,c.name+'.results.json');if(fs.existsSync(cfg)||fs.existsSync(dest))throw Error('output already exists: '+dest);fs.writeFileSync(cfg,JSON.stringify({...c.options,adjust},null,2));const p=spawnSync(process.execPath,[path.join(here,'measure.mjs'),cfg,dest],{stdio:'inherit'});if(p.status!==0)throw Error(c.name+' failed');}
console.log(out);
