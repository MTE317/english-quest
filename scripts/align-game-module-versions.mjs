// Align browser ESM URLs by resolved path. A changed dependency also requires
// its importing module, transitively, to receive a fresh URL in opening HTML.
import {readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../game/',import.meta.url));
const jsRef=/(?:\bfrom|\bimport)\s*\(?\s*(['"])(\.{1,2}\/[^'"\n]+?\.js)(\?[^'"\n]*)?\1/g;
const htmlRef=/<script[^>]*\bsrc=(["'])(js\/[^"'\n]+?\.js)(\?[^"'\n]*)?\1/g;
const args=process.argv.slice(2), write=args.includes('--write');
const revision=args.find(x=>x.startsWith('--revision='))?.slice(11);
if(!revision||!/^[-\w]+$/.test(revision))throw Error('--revision=<cache token> required');
const files=[];
const walk=dir=>{
 for(const n of readdirSync(dir)){
  const fp=join(dir,n);
  if(/^(tests|verification|node_modules)\b/.test(relative(root,fp)))continue;
  if(statSync(fp).isDirectory())walk(fp);
  else if(/\.(js|html)$/.test(fp))files.push(fp);
 }
};
walk(root);
const types=f=>f.endsWith('.html')?[jsRef,htmlRef]:[jsRef];
const source=new Map(files.map(path=>[path,readFileSync(path,'utf8')]));
const lookup=new Map();
for(const [path,content] of source)for(const re of types(path))for(const m of content.matchAll(re)){
 const target=resolve(dirname(path),m[2]);
 if(!lookup.has(target))lookup.set(target,{imports:new Set(),versions:new Set()});
 const item=lookup.get(target);item.imports.add(path);item.versions.add(m[3]??'');
}
const mismatches=[...lookup].filter(([,entry])=>entry.versions.size>1).map(([path])=>path);
const manual=args.filter(x=>!x.startsWith('--')).map(x=>resolve(root,x));
for(const path of manual)if(!source.has(path))throw Error('Unknown module: '+path);
const affected=new Set([...mismatches,...manual]);
for(const target of affected)for(const parent of lookup.get(target)?.imports??[])if(parent.endsWith('.js'))affected.add(parent);
let changes=0;
for(const [path,content] of source){
 let next=content;
 for(const re of types(path))next=next.replace(re,(full,quote,spec,old='')=>{
  if(!affected.has(resolve(dirname(path),spec)))return full;
  // Preserve the syntax and any attributes preceding the path.
  const at=full.lastIndexOf(quote+spec+old+quote);
  return full.slice(0,at+1)+spec+'?v='+revision+quote;
 });
 if(next===content)continue;
 changes++;
 if(write)writeFileSync(path,next);
}
console.log(`${mismatches.length} inconsistent URLs; ${affected.size} refreshed module URLs across ${changes} files${write?'':' (dry run)'}`);
