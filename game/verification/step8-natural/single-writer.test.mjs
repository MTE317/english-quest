import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {LearningStore} from '../../js/storage.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {Scheduler} from '../../js/srs.js';
import {QuestionPicker} from '../../js/picker.js';
import {loadLiveLearning} from '../difficulty-design/live-data.mjs';
import {SingleWriterLearningStore} from './single-writer.mjs';

test('single-writer battle flush preserves live picker and FSRS results', async()=>{
  const lex=(await loadLiveLearning()).lexicon;
  const scheduler=new Scheduler(JSON.parse(await readFile(new URL('../../../data/srs.json',import.meta.url),'utf8')));
  const ordinary=new LearningStore(new MemoryStorage()), batched=new SingleWriterLearningStore(new MemoryStorage());
  const start=Date.UTC(2026,0,1,12);let ps=null,bs=null;
  for(let i=0;i<480;i++){
    const time=start+Math.floor(i/160)*86400000+(i%160)*30000;
    if(i%24===0){ps=new QuestionPicker({lex,store:ordinary,scheduler,stoneId:'00',nowMs:time,state:ps?.toState()});bs=new QuestionPicker({lex,store:batched,scheduler,stoneId:'00',nowMs:time,state:bs?.toState()});}
    const p=ps.next(time), b=bs.next(time);
    assert.deepEqual({id:p.word.id,reason:p.reason},{id:b.word.id,reason:b.reason});
    const correct=i%5!==0;
    const answer={id:`answer-${i}`,correct,time,index:correct?0:1};
    ordinary.reviewAnswer(p.word.id,scheduler,answer);batched.reviewAnswer(b.word.id,scheduler,answer);
    ps.report(p.word.id,correct);bs.report(b.word.id,correct);
    if(i%24===23) assert(batched.flush());
  }
  assert(batched.flush());
  assert.deepEqual(batched.words,ordinary.words);
  assert.deepEqual(batched.daily,ordinary.daily);
  assert.deepEqual(batched.introduced,ordinary.introduced);
  assert.deepEqual(batched.everLearned,ordinary.everLearned);
  assert.deepEqual(new LearningStore(batched.storage).words,new LearningStore(ordinary.storage).words);
});
