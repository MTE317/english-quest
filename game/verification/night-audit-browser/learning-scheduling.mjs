// Quiz scheduling only (not a natural RPG campaign): actual catalog, picker, review receipts and SRS.
// Assumptions: 18 sec/question inclusive of simplified overhead; one new picker per 40 answers;
// choose largest remaining main category each day, or fixed main 00. Constant iid correctness.
import assert from 'node:assert/strict';
import {Scheduler} from '../../js/srs.js';
import {LearningStore} from '../../js/storage.js';
import {QuestionPicker} from '../../js/picker.js';
import {SingleWriterLearningStore} from '../step8-natural/single-writer.mjs';
import {realLearningCatalog, readJson, seededRng, MemoryStorage, T0, DAY} from '../../tests/helpers.js';

const catalog=realLearningCatalog(), lex=catalog.lexicon, scheduler=new Scheduler(readJson('srs.json'));
const days=Number(process.env.DAYS||90), seconds=Number(process.env.SECONDS_PER_QUESTION||18);
const batch = process.env.BATCHED === '1', Store = batch ? SingleWriterLearningStore : LearningStore;
const anchorCandidate = process.env.SCHEDULED_ANCHOR === '1';
const anchorWeight=anchorCandidate?Number(process.env.ANCHOR_WEIGHT??1):0;
assert.ok(anchorWeight>=0&&anchorWeight<=1);
// Candidate only: preserve answer date and current wrong/retry rules, but evaluate
// due successful growth using elapsed since previous scheduled review (or lapse)
// rather than since intervening voluntary practice. No save schema / production code changes.
for (const minutes of (process.env.MINUTES||'30,60,90').split(',').map(Number)) for (const accuracy of (process.env.ACCURACIES||'1,.8').split(',').map(Number)) {
  const seed=941000+minutes+Math.round(accuracy*100)+Number(process.env.SEED_OFFSET||0), rng=seededRng(seed), memory=new MemoryStorage();
  let store=new Store(memory), count=0, firstAll=null, firstAllEver=null, firstAllCurrent=null;
  const anchors=new Map();
  let currentId;
  const reviewScheduler=anchorCandidate ? Object.create(scheduler) : scheduler;
  if(anchorCandidate) reviewScheduler.review=(rec,correct,now)=>{
    const today=scheduler.dayOf(now), due=Boolean(rec&&rec.due<=today&&rec.last<today);
    const anchor=anchors.get(currentId)??rec?.last;
    const adjustedLast=rec?.last-Math.round((rec?.last-anchor)*anchorWeight);
    const result=scheduler.review((rec&&correct&&due)?{...rec,last:adjustedLast}:rec,correct,now);
    if(!rec||!correct||due) anchors.set(currentId,today);
    return result;
  };
  let reasons={}, correctCount=0, delayedWrong=0, milestone=[], perDay=[], askedById=new Map();
  for (let day=0;day<days;day++) {
    const now=T0+DAY*day;
    const activeDay=scheduler.dayOf(now);
    const introduced=store.introducedIds();
    const remaining=lex.stones.map(s=>({id:s.id,remaining:(lex.wordsByStone.get(s.id)||[]).filter(w=>!introduced.has(w.id)).length})).sort((a,b)=>b.remaining-a.remaining);
    let stoneId=remaining[0].id;
    for(let i=0, picker;i<Math.floor(minutes*60/seconds);i++){
      if(i%40===0) {if(batch) assert(store.flush());store=new Store(memory);picker=new QuestionPicker({lex,store,scheduler,stoneId,nowMs:now});}
      const q=picker.next(now);
      if(!q) throw Error('No question '+day+' '+i);
      const correct=rng()<accuracy;
      if(q.reason==='retry'){
        const rec=store.get(q.word.id);
        if(rec?.retryDay===activeDay && rec.retryAfter>store.dailyTotal(activeDay).answered) delayedWrong++;
      }
      currentId=q.word.id;
      store.reviewAnswer(q.word.id,reviewScheduler,{id:'sim-'+count,correct,time:now+i*seconds*1000,index:count});
      picker.report(q.word.id,correct);
      count++;correctCount+=Number(correct);
      reasons[q.reason]=(reasons[q.reason]||0)+1;
      askedById.set(q.word.id,(askedById.get(q.word.id)||0)+1);
    }
    const touched=store.introducedIds().size, learned=[...store.entries()].filter(([,rec])=>scheduler.stageOf(rec)==='learned').length;
    const row={day:day+1,touched,everLearned:store.everLearned.size,currentLearned:learned,due:[...store.entries()].filter(([,rec])=>scheduler.isDue(rec,activeDay)).length,stoneId,dailyNew:store.introducedCount(activeDay)};
    assert.ok(row.dailyNew<=scheduler.newDailyDefault);
    if(touched===lex.words.length && firstAll===null) firstAll=day+1;
    if(row.everLearned===lex.words.length && firstAllEver===null) firstAllEver=day+1;
    if(learned===lex.words.length && firstAllCurrent===null) firstAllCurrent=day+1;
    perDay.push(row); if([7,14,21,30,60,90,days].includes(day+1)) milestone.push(row);
    if((day+1)%7===0) console.error(JSON.stringify({progress:true,minutes,accuracy,seed,questions:count,...row}));
  }
  const answers=Object.fromEntries([...askedById.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3));
  if(batch) assert(store.flush());
  console.log(JSON.stringify({batch,anchorCandidate,anchorWeight,minutes,accuracy,seed,days,seconds,count,correctCount,reasons,firstAll,firstAllEver,firstAllCurrent,earlyRetryCount:delayedWrong,mostAskedCounts:Object.values(answers),milestone,perDay,bytes:store.byteSize()}));
}
