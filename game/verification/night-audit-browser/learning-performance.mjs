// CPU-only picker/review/serialization microbenchmark; not UI or phone timings.
import {performance} from 'node:perf_hooks';
import {Scheduler} from '../../js/srs.js';
import {LearningStore} from '../../js/storage.js';
import {QuestionPicker} from '../../js/picker.js';
import {realLexicon, readJson, MemoryStorage,T0,DAY} from '../../tests/helpers.js';
const lex=realLexicon(),scheduler=new Scheduler(readJson('srs.json'));
const stats=x=>{x.sort((a,b)=>a-b);return {median:x[Math.floor(x.length*.5)],p90:x[Math.floor(x.length*.9)],max:x.at(-1)}}
for(const size of [0,800,1600]) {
 const m=new MemoryStorage(), store=new LearningStore(m);
 const initial=scheduler.review(null,true,T0-10*DAY);
 for(const w of lex.words.slice(0,size))store.words.set(w.id,initial);
 store.save();
 const picker=new QuestionPicker({lex,store,scheduler,stoneId:'00',nowMs:T0});
 let times=[],bytesBefore=store.byteSize(),heapBefore=process.memoryUsage().heapUsed;
 for(let i=0;i<100;i++){
  const start=performance.now();
  const q=picker.next(T0);
  store.reviewAnswer(q.word.id,scheduler,{id:'micro-'+i,correct:true,time:T0,index:i});
  picker.report(q.word.id,true);
  times.push(performance.now()-start);
 }
 console.log(JSON.stringify({size,iterations:100,...stats(times),bytesBefore,bytesAfter:store.byteSize(),heapBefore,heapAfter:process.memoryUsage().heapUsed}));
}
