import pathlib as L,json,sys,subprocess,re,shutil,os
p=L.Path(sys.argv[1]).resolve(); repo=L.Path(sys.argv[2]).resolve(); root=L.Path(sys.argv[3]).resolve(); arm=sys.argv[4]
assert arm in ['main','c8','c11','c11-entry85','c11-late85','c11-no-level']
c11=json.loads((p/'source1.json').read_text()); c8=json.loads((p/'source2.json').read_text()); conc=json.loads((p/'source5.json').read_text()); 
assert c11['sourceCommit']==c8['sourceCommit']==conc['sourceMain']==subprocess.check_output(['git','-C',repo,'rev-parse','HEAD'],text=True).strip()
root.mkdir(parents=True,exist_ok=False)
if arm!='main':
 src=c8['reproduction']['prepareC3']
 src=src[src.index("def read(f)"):src.index("f=tmp/'game/js/battle.js'")]
 src="import json,pathlib,shutil,csv\nsrc=pathlib.Path("+repr(str(repo))+")\ntmp=pathlib.Path("+repr(str(root))+")\nfor f in ['data','game','sim']:shutil.copytree(src/f,tmp/f)\np=json.load(open("+repr(str(p/'source5.json'))+"))\n"+src
 exec(compile(src,'audited-master-overlay.py','exec'),{})
else:
 for sub in ['data','game','sim']: shutil.copytree(repo/sub,root/sub)
R=c11['reproduction']; armConfig={'c3-enemy':'c3-enemy','c5-tuning':'c5-tuning','c8-tuning':'c8-tuning'} 
# Use exact archived keys, not re-inferred values.
for name,config in R['candidateBaseConfigs'].items():
 (root/(name+'.json')).write_text(json.dumps(config))
(root/'concrete.json').write_text(json.dumps({'placementBefore':conc['placementBefore']}))
private=c11['individualTuning']['c11']
if isinstance(private,dict) and 'individual' in private: private=private['individual']
(root/'c11-tuning.json').write_text(json.dumps(private))
if arm!='main':
 b=c8['reproduction']['battlePatchAgainstMain'].splitlines(keepends=True); b[0]='--- game/js/battle.js\n'; b[1]='+++ game/js/battle.js\n';
 subprocess.run(['patch','-p0','--batch','--fuzz=0'],input=''.join(b).rstrip()+'\n',text=True,cwd=root,check=True)
d=root/'game/js/dungeon.js'; s=d.read_text(); old='  const battle = createBattle(data, session.game, { enemies,'
assert s.count(old)==1
d.write_text(s.replace(old,'  if(data.pilotTune) data.pilotTune(data,enemies,data.dungeons.get(run.dungeonId).rank);\n'+old))
s=R['transientTuneModule']
for name in ['c3-enemy','c5-tuning','c8-tuning','c11-tuning']:
 assert '/tmp/eq-'+name+'.json' in s, name
 s=s.replace('/tmp/eq-'+name+'.json','./'+name+'.json')
s=s.replace('/tmp/eq-concrete-candidate.json','./concrete.json')
s=s.replace('if(e.pilotC8Adjusted)continue;',"""if(e.pilotC8Adjusted)continue;
        if(process.env.EQ_ARM==='main'){e.pilotC8Adjusted=true;continue;}""")
# Narrow single-variable challenger, applied only to the intended role/scoped star.
end='        // phase refresh uses baseStats'
assert s.count(end)==1
s=s.replace(end,"""        if((process.env.EQ_ARM==='c11-entry85'&&c.star===2&&role==='normal')||
           (process.env.EQ_ARM==='c11-late85'&&c.star===3&&role==='normal')) {
          e.str=Math.round(e.str*.85); e.mag=Math.round(e.mag*.85);
        }
"""+end)
(root/'campaign-tune.mjs').write_text(s)
r=root/'game/verification/difficulty-step5/replay-combat-c9.mjs'; r.write_text(R['replayCombatQuizAdapter'])
s=R['campaignAdapter']; s=s.replace("d.pilotLevelCorrection=true;d.pilotC3={stat:.45,weapon:.83,armorExtra:.35};d.pilotRecovery={single:.70,group:.55};d.pilotTune=tune;","if(process.env.EQ_ARM!=='main'){d.pilotLevelCorrection=process.env.EQ_ARM!=='c11-no-level';d.pilotC3={stat:.45,weapon:.83,armorExtra:.35};d.pilotRecovery={single:.70,group:.55};}d.pilotTune=tune;")
s=s.replace("const progressFile='/tmp/eq-campaign-'+arm+'-'+seed+'.json';","const progressFile=process.env.EQ_RESULT??('/tmp/eq-campaign-'+arm+'-'+seed+'.json');")
s=s.replace("const attempts={},lost={},clears={},wins={},lastFailed={},targetVisits={};", """const route=process.env.EQ_ROUTE??'primary';
assert(['archive','primary','alternate'].includes(route));
out.route=route;
if(route==='alternate'){
 for(const star of [2,3]){
   const list=goalLists[star], protectedGoal=stages[star].boss;
   const before=list.filter(id=>id!==protectedGoal);
   goalLists[star]=[before[1],before[0],...before.slice(2),protectedGoal];
 }
}
const attempts={},lost={},clears={},wins={},lastFailed={},targetVisits={};""")
s=s.replace("(g.cleared[st.boss]||(attempts[st.boss]??0)>=2)","(g.cleared[st.boss]||((stage!==3||route==='archive')&&(attempts[st.boss]??0)>=2))")
s=s.replace("out.halt??=out.battleRows.length>=cap?", """out.designatedFinalClear=Boolean(s.game.cleared[stages[3].boss]);
out.minLevel=level(s.game);
out.halt??=out.battleRows.length>=cap?""")

(root/'campaign-adaptive.mjs').write_text(s)
