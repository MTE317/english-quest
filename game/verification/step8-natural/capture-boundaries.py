"""Capture actual atomic town checkpoints immediately after each completed star.
Usage: python capture-boundaries.py /path/to/campaign-working-directory
Does not alter saves. Historical boundaries cannot be reconstructed from later states.
"""
import pathlib,json,time,os,sys
ROOT=pathlib.Path(sys.argv[1]).resolve() if len(sys.argv)>1 else pathlib.Path.cwd(); NAMES=('1','0.9','0.8','none'); out=ROOT/'step8-phase-boundaries.json';seen={}; records=json.loads(out.read_text()) if out.exists() else {}
while True:
    finished=0
    for name in NAMES:
        p=ROOT/f'step8-adaptive-{name}.state.json'
        try:
            mt=p.stat().st_mtime_ns
            if seen.get(name)==mt:
                if int(records.get(name,{}).get('12',{}).get('nextStar',0))==13:finished+=1
                continue
            r=json.loads(p.read_text());seen[name]=mt
            if r['row'] is not None:continue
            star=r['star']-1
            if star<1:continue
            g=json.loads(dict(r['gameStorage'])['englishQuest.save.v5'])['game']
            learn=json.loads(dict(r['learningStorage'])['englishQuest.learning.v2'])
            record={'nextStar':r['star'],'questions':r['totalQuestions'],'correct':r['totalCorrect'],'gold':g['gold'],'materials':g['storage']['materials'],'items':g['items'],'storageGearCount':len(g['storage']['gear']),'unlockedJobs':g['unlockedJobs'],'jobArenaClears':g.get('jobArenaClears',{}),'championArenaClears':g.get('championArenaClears',{}),'party':[{'lv':m['lv'],'xp':m['xp'],'ap':m['ap'],'job':m['job'],'equipment':{k:{'id':v['id'],'enh':v['enh'],'rarity':v['rarity']} for k,v in m['equip'].items() if v}} for m in g['party']], 'stones':g['worldJourney']['stones'],'learningDays':len(learn.get('daily',{}))}
            if str(star) not in records.setdefault(name,{}):
                records[name][str(star)]=record
                tmp=out.with_suffix('.tmp');tmp.write_text(json.dumps(records,ensure_ascii=False,separators=(',',':')));os.replace(tmp,out)
                print(name,'completed',star,'Q',r['totalQuestions'],'G',g['gold'],flush=True)
            if r['star']==13:finished+=1
        except (OSError,ValueError,KeyError) as e:print(name,type(e).__name__,str(e),flush=True)
    if finished==len(NAMES):break
    time.sleep(.24)
