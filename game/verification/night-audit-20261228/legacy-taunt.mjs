// Exact PR #938 battle.js source from git history; no checkout of unrelated UI.
// Loading same current main with only taunt battle logic reverted. The current additional key is unused.
import {registerHooks} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('../../../',import.meta.url));
const source=execFileSync('git',['show','7f69977:game/js/battle.js'],{cwd,encoding:'utf8',maxBuffer:8*1024*1024});
registerHooks({load(url,context,next){
 const r=next(url,context);return new URL(url).pathname.endsWith('/game/js/battle.js')?{...r,source}:r;
}});
