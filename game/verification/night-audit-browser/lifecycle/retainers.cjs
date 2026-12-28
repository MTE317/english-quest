// Compact strong-retainer trace, excluding weak edges; no heap snapshot committed.
const fs=require('fs');
const path=process.argv[2];
const h=JSON.parse(fs.readFileSync(path,'utf8'));
const m=h.snapshot.meta,nf=m.node_fields,ef=m.edge_fields,n=h.nodes,e=h.edges,ss=h.strings;
const nw=nf.length,ew=ef.length,count=n.length/nw,ec=e.length/ew;
const ni=k=>nf.indexOf(k),ei=k=>ef.indexOf(k),nt=m.node_types[ni('type')],et=m.edge_types[ei('type')];
const name=i=>ss[n[i*nw+ni('name')]],type=i=>nt[n[i*nw+ni('type')]],id=i=>n[i*nw+ni('id')];
const etype=j=>et[e[j*ew+ei('type')]],target=j=>e[j*ew+ei('to_node')]/nw,label=j=>['element','hidden'].includes(etype(j))?e[j*ew+ei('name_or_index')]:ss[e[j*ew+ei('name_or_index')]];
const from=new Uint32Array(ec),offset=new Uint32Array(count+1);
let k=0;
for(let i=0;i<count;i++)for(let j=0;j<n[i*nw+ni('edge_count')];j++,k++){from[k]=i;if(etype(k)!=='weak')offset[target(k)+1]++;}
for(let i=1;i<=count;i++)offset[i]+=offset[i-1];
const slots=offset.slice(),incoming=new Uint32Array(offset[count]);
for(let j=0;j<ec;j++)if(etype(j)!=='weak')incoming[slots[target(j)]++]=j;
function node(i){return {i,id:id(i),name:name(i),type:type(i),detached:nf.includes('detachedness')?n[i*nw+ni('detachedness')]:null};}
const tags=[];
for(let j=0;j<ec;j++)if(etype(j)==='property'&&label(j)==='__auditTag')tags.push({obj:from[j],tag:name(target(j))});
console.log(JSON.stringify({nodeCount:count,edgeCount:ec,found:tags}));
function edgesIn(i){return Array.from(incoming.subarray(offset[i],offset[i+1]));}
for(const {obj,tag} of tags){
 const visited=new Uint8Array(count),parent=new Int32Array(count).fill(-1),via=new Int32Array(count).fill(-1),queue=new Uint32Array(count);
 queue[0]=obj;visited[obj]=1;let head=0,tail=1;const roots=[];
 while(head<tail){
  const cur=queue[head++];
  if(cur===0||type(cur)==='synthetic'&&name(cur)!=='(GC roots)'&&name(cur)!=='(Strong roots)'&&name(cur)!=='(Internalized strings)'&&/roots|handles|debugger|traced/i.test(name(cur))){roots.push(cur);if(roots.length>=4)break;}
  for(const j of edgesIn(cur)){
   const f=from[j];if(visited[f])continue;
   visited[f]=1;parent[f]=cur;via[f]=j;queue[tail++]=f;
  }
 }
 const paths=roots.map(r=>{const arr=[];let i=r;while(i>=0&&i!==obj){const j=via[i];if(j<0)break;arr.push({from:node(i),edge:label(j),edgeType:etype(j),to:node(parent[i])});i=parent[i];}return arr;});
 console.log(JSON.stringify({tag,obj:node(obj),immediate:edgesIn(obj).slice(0,40).map(j=>({from:node(from[j]),edge:label(j),type:etype(j)})),paths,visited:tail}));
}
