"""Spoiler-free, terminal independent shared-policy campaign charts."""
import argparse,csv,json,math
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
def num(v):return float(v) if v not in ('',None,'None') else math.nan
def main(folder,out):
 summary=json.loads((folder/'shared-summary.json').read_text())['groups']
 rows=list(csv.DictReader((folder/'shared-by-star-summary.csv').open()))
 colors=['#1864ab','#0b7285','#e67700','#c92a2a']
 fig,axs=plt.subplots(2,2,figsize=(12,8.8),layout='constrained')
 fig.suptitle('English Quest — earned progression, shared verification policy',fontsize=16,fontweight='semibold')
 ax=axs[0,0];y=range(len(summary));labels=[f"{round(g['accuracy']*100)}% (n={g['n_independent']})" for g in summary]
 clear=[g['map20_clear'] for g in summary];censor=[g['battle_censored'] for g in summary]
 ax.barh(y,clear,color='#25855a',label='Actual final map clear')
 ax.barh(y,censor,left=clear,color='#b9bdc5',label='Battle-cap censored')
 for i,(a,b) in enumerate(zip(clear,censor)):
  if a:ax.text(a/2,i,str(a),ha='center',va='center',color='white',weight='bold')
  if b:ax.text(a+b/2,i,str(b),ha='center',va='center',color='#343a40',weight='bold')
 ax.set_yticks(list(y),labels);ax.invert_yaxis();ax.set_xlabel('Independent starts / terminal within cap');ax.set_title('Observed completion, not eventual win probability');ax.legend(fontsize=9,loc='lower right')
 for panel,key,title,ylabel in [(axs[0,1],'before_first_questions_median','Median questions before first entry','Questions'),(axs[1,0],'gear_retention_median','Median retained / drawn gear by star','Fraction retained'),(axs[1,1],'actual_wipe_true_median','Median actual wipes by visited star','Wipes across all visits')]:
  for g,color in zip(summary,colors):
   selected=[r for r in rows if float(r['accuracy'])==g['accuracy']]
   x=[int(r['star']) for r in selected]; vals=[num(r[key]) for r in selected]
   panel.plot(x,vals,marker='o',markersize=4,linewidth=2,color=color,label=f"{round(g['accuracy']*100)}%")
   known=[(int(r['star']),num(r[key]),int(r['entered_star_observed_n'])) for r in selected if not math.isnan(num(r[key]))]
   if known:
    star,val,n=known[-1]; panel.annotate(f'n={n}',(star,val),xytext=(5,4),textcoords='offset points',color=color,fontsize=8)
  panel.set_title(title);panel.set_ylabel(ylabel);panel.set_xlabel('Dungeon star');panel.set_xticks(range(1,13));panel.set_xlim(.75,12.7);panel.grid(axis='y',alpha=.23)
  if key=='gear_retention_median':panel.set_ylim(-.03,1.05)
  if key=='before_first_questions_median':panel.legend(fontsize=9,loc='upper left')
  panel.spines[['top','right']].set_visible(False)
 axs[0,0].spines[['top','right']].set_visible(False)
 fig.supxlabel('Each line includes only terminal independent shared-policy starts; per-star median uses only series that entered that star. 100% cases target regional then final. Censored runs and dependent forks are not treated as wins.',fontsize=8.5,color='#495057')
 fig.savefig(out,dpi=160,bbox_inches='tight',metadata={'Software':'Reproducible audit chart'});plt.close(fig)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('folder',type=Path);p.add_argument('out',type=Path);a=p.parse_args();main(a.folder,a.out)
