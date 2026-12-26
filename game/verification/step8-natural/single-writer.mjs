import {LearningStore} from '../../js/storage.js';

// Verification-only optimization. One uninterrupted simulation owns this
// storage; there is no tab, competing writer, reload, or failed write between
// flushes. Production LearningStore and per-answer FSRS operations stay intact.
export class SingleWriterLearningStore extends LearningStore {
  refresh() {}
  save() { return true; }
  flush() { return super.save(); }
}
