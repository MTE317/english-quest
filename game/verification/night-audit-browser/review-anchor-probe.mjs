// Single known item, all answers correct. Compare due-only and daily practice;
// candidate elapsed anchor is diagnostic, not a release change.
import {Scheduler,STAGE} from '../../js/srs.js';
import {readJson,T0,DAY} from '../../tests/helpers.js';
const s=new Scheduler(readJson('srs.json'));
for(const mode of ['due_only','practice_daily']) for(const anchorWeight of [0,.5,1]){
 let rec=null,anchor=null,events=[],learnedDay=null,correct=0;
 for(let d=0;d<120;d++){
  const now=T0+d*DAY,t=s.dayOf(now),due=!rec||rec.due<=t;
  if(due||mode==='practice_daily'){
   const last=rec?.last, adjusted=last-Math.round((last-anchor)*anchorWeight);
   rec=s.review(rec&&due?{...rec,last:adjusted}:rec,true,now);correct++;
   if(due){anchor=t;events.push([d,rec.s,rec.due-s.dayOf(T0),rec.streak]);}
   if(s.stageOf(rec)===STAGE.LEARNED&&learnedDay==null)learnedDay=d;
  }
 }
 console.log(JSON.stringify({mode,anchorWeight,events,learnedDay,correct}));
}
