"""Take immutable, self-contained snapshot from live per-trip output.
Copies only completed town checkpoints and the raw rows through them.
Writes into a new directory (caller can upload/commit compressed outputs).
"""
import gzip,json,pathlib,sys
src=pathlib.Path(sys.argv[1]);dest=pathlib.Path(sys.argv[2])
dest.mkdir(parents=True,exist_ok=False)
tags=sys.argv[3:] or ['native-1-a','progressive-route-1-a']
checkpoints={}
with gzip.GzipFile(dest/'trips.jsonl.gz','wb',mtime=0) as raw:
 for tag in tags:
  cp=src/(tag+'.checkpoint.json')
  c=json.loads(cp.read_text());checkpoints[cp.name]=c
  rows={};terminal=None
  for line in (src/(tag+'.jsonl')).read_text().splitlines():
   try:r=json.loads(line)
   except json.JSONDecodeError:continue
   if r.get('type')=='trip' and r['trip']<=c['trip']:rows[r['trip']]=r
   elif r.get('type')=='summary' and r['trip']==c['trip']:terminal=r
   elif r.get('type')=='blocked' and r['trip']==c['trip']:terminal=r
  assert len(rows)==c['trip'],(tag,len(rows),c['trip'])
  assert sum(r['battles'] for r in rows.values())==c['totals']['battles']
  assert sum(r['q'] for r in rows.values())==c['totals']['questions']
  for i in sorted(rows):
   r=rows[i].copy();r['caseFile']=tag+'.jsonl'
   raw.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
  if terminal:
   r=terminal.copy();r['caseFile']=tag+'.jsonl'
   raw.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
  # Standalone summary builder reads these small, temporary evidence files.
  (dest/(tag+'.checkpoint.json')).write_text(json.dumps(c,ensure_ascii=False))
  (dest/(tag+'.jsonl')).write_text(''.join(json.dumps(rows[i],ensure_ascii=False)+'\n' for i in sorted(rows))+(json.dumps(terminal,ensure_ascii=False)+'\n' if terminal else ''))
with gzip.GzipFile(dest/'checkpoints.json.gz','wb',mtime=0) as cp:
 cp.write(json.dumps(checkpoints,ensure_ascii=False,separators=(',',':')).encode())
from summarize import aggregate
(dest/'summary.json').write_text(json.dumps([aggregate(dest/(t+'.jsonl')) for t in tags],ensure_ascii=False,indent=2)+'\n')
# Keep compressed originals and compact summary; remove generated expanded
# duplicates from the snapshot directory only (not working results).
for tag in tags:
 for n in [tag+'.jsonl',tag+'.checkpoint.json']:(dest/n).unlink()
print(dest)
for c in checkpoints.values():
 print(c['trip'],c['totals']['battles'],c['totals']['questions'],c['game']['party'][0]['lv'])
