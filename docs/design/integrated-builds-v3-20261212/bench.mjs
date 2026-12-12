// Reproduce static-benchmarks.csv from checked-in source tables; not a game simulator.
import {readFileSync} from 'node:fs';
function parse(s){let a=[],r=[],v="",q=false;for(let i=0;i<s.length;i++){let c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){v+='"';i++;}else if(c==='"')q=false;else v+=c;}else if(c==='"')q=true;else if(c===','){r.push(v);v="";}else if(c==='\n'){r.push(v.replace(/\r$/,""));a.push(r);r=[];v="";}else v+=c;}if(r.length||v){r.push(v);a.push(r);}return a;}
function bench(profiles,rows){
const P=new Map(profiles.map(p=>[p.id,p]));
let output=[];
for(const r of rows)for(const sample of [false,true]){
 let p=P.get(r.build_id),lv=+r.level_assumed,s=+r.star,fx={};
 function readFx(x,stripSlot=false){for(let f of x.split(";")){if(stripSlot)f=f.replace(/^[^:]+:/,"");let z=f.match(/^(.+?)([+-]\d+(?:\.\d+)?)(?:%|pt)?$/);if(z)fx[z[1]]=(fx[z[1]]||0)+ +z[2];}}
 for(let k of ["main","off","head","body","arm","cloak","acc1","acc2"])readFx(r[k+"_fixed"]);
 if(sample)readFx(r.sample_affixes_workshop_lv1,true);
 let F=k=> (fx[k]||0)/100, stat=k=>+r[(sample?"affix_flat_only_":"base_")+k], W=+r[sample?"affix_flat_only_W":"W"], M=+r[sample?"affix_flat_only_M":"M"], H=+r[sample?"affix_flat_only_H":"H"], MP=stat("MP"), DEF=stat("DEF");
 let off=+r.off_W+(sample&&p.off==="same"?(W- +r.W):0);
 let cap=(x,c)=>Math.min(c,Math.max(0,x));
 let direct=(base,ratio,attack=0,element=0,condition=0)=>base*ratio*(1+cap(attack,1))*(1+cap(element,1.5))*(1+cap(condition,1))/2; // neutral comparison DEF=RES=100
 let magic=x=>cap(x+F("MAGIC_DMG"),.40), weapon=x=>cap(x+F("WEAPON_SKILL_DMG"),.40), normal=x=>cap(x+F("NORMAL_DMG"),1);
 let physStatBoost=(str,dex)=>{let w={sword:[.8,.2],greatsword:[1,0],katana:[.5,.5],dagger:[.2,.8],scythe:[.6,.4]}[p.kind]||[0,0];W+=w[0]*stat("STR")*str+w[1]*stat("DEX")*dex;};
 let magicStatBoost=x=>M+=stat("MAG")*x;
 let mndBoost=x=>{let m=stat("MND")*(1+x);H=m+Math.min(+r.spell_support*.5,m*.35);};
 let value0,value1,label,condition,unit,mpCost="",detail="";
 switch(p.id){
 case "normal": label="通常攻撃";unit="damage";condition="追加追撃あり";value0=direct(W,1,normal(.9)+.225,.30+F("ELEM_DMG:slash"));value1=value0+W*.375/2;detail="剣・斬撃、通常90%と剣術22.5%は攻撃群上限100%。追撃は親倍率なしの0.375倍を加算。";break;
 case "dual":label="二刀流通常攻撃";unit="damage";condition="未行動敵（短剣術・先制の刃）";value0=direct(W+.5*off,1,normal(.3));value1=direct(W+.5*off,1,normal(.3),0,.75);detail="同武器副手50%、両手命中を仮定。毒付与・通常攻撃MP回復は別。";break;
 case "twohand":case "shield":physStatBoost(.45,0);label="剛断ち";unit="damage";condition="DEF低下中（条件特効のみ、敵DEFは固定）";let w=weapon(0)+(p.id==="twohand"?.30:.225);value0=direct(W,1.8,w,.30+F("ELEM_DMG:slash"));value1=direct(W,1.8,w,.30+F("ELEM_DMG:slash"),.375);mpCost=Math.max(1,Math.ceil(Math.ceil(6*(1+.015*(lv-1)))*(1-cap(.19+F("MP_SAVE"),.5))));detail="STR+45%。両手と片手で武器専用パッシブのみ差し替え。";break;
 case "crit":label="居合斬・会心期待値（命中した場合）";unit="damage";condition="会心特化（非会心代償込み）";let baseCrit=cap(.03+.15*stat("LUK")/(20+6*lv),.85), crit=cap(.03+.15*stat("LUK")*1.3/(20+6*lv)+.125+.075+.15+F("CRT"),.85), cm=cap(1.5+.75+.60+F("CRIT_DMG"),3);let base=direct(W,2.1,weapon(0),F("ELEM_DMG:slash"));value0=base*(1+baseCrit*.5);value1=base*((1-crit)*.75+crit*cm);detail="対照は基礎会心のみ。特化はLUK+30%、会心+35pt、会心倍率+1.35、非会心×0.75。命中-10ptはこの条件付き値に未反映。";break;
 case "fire":magicStatBoost(.30);label="灼熱火球";unit="damage";condition="追加MP選択・火傷/凍結/麻痺対象";value0=direct(M,2.4,magic(.225),.525+F("ELEM_DMG:fire"));value1=direct(M,2.4,magic(.225+.35),.525+F("ELEM_DMG:fire"),.45);mpCost=Math.ceil(Math.max(1,Math.ceil(Math.ceil(16*(1+.015*(lv-1)))*(1-cap(F("MP_SAVE"),.5))))*1.2);detail="MAG+30%、炎30%+三属性22.5%、魔導書22.5%、魔力集中35%は魔法個別40%上限に合算。条件特効45%。実MP追加20%。";break;
 case "mixed":magicStatBoost(.15);label="複合詠唱";unit="damage";condition="有効な2属性・異属性履歴";value0=direct(M,2.4,magic(.30+.35));value1=direct(M,2.4,magic(.30+.35),0,.375);mpCost=Math.max(1,Math.ceil(Math.ceil(12*(1+.015*(lv-1)))*(1-cap(.19+F("MP_SAVE"),.5))));detail="2属性各50%、MAG+15%。複合の定理30%+傾倒35%は魔法個別40%上限に入れる比較。単属性代償は複合なので非該当。";break;
 case "first":label="早業";unit="damage";condition="初撃かつ敵未行動";value0=direct(W,1.8,weapon(0));value1=direct(W,1.8*1.5,weapon(0),0,.75+F("FIRST_HIT"))+.75*W/2;detail="先制の刃37.5%+短剣術37.5%、固有条件1.5倍、追撃0.75倍。先制確率と敵SPDは未計算。";break;
 case "bleed":label="首断ち";unit="damage";condition="出血かつ敵HP30%以下";value0=direct(W,2.4,weapon(0));value1=direct(W,2.4*1.5,weapon(0),0,.45+cap(.45+F("VS_STATUS:bleed"),.60))+.6*W/2;detail="終末45%、出血45%＋装備出血特効は個別60%、条件群100%。追撃0.6倍。";break;
 case "toxic":label="猛毒処方の初回付与率";unit="percent";condition="ボス一般異常（中立相性）";let t=.60*(1+cap(.75+.225+F("STATUS_RATE:toxic"),1));value0=cap(t,.95)*100;value1=cap(t*.75,.95)*100;detail="毒・猛毒付与75%、全異常22.5%、装備付与率。敵最大HP・DoT上限・猛毒成長は未算定。";break;
 case "highmagic":label="覇道の断罪";unit="damage";condition="禁断の権能の追加MP支払あり";value0=direct(M,4.8,magic(.225),.375+F("ELEM_DMG:dark"),.375);value1=direct(M,4.8,magic(.225+.40),.375+F("ELEM_DMG:dark"),.375);MP*=1.375;mpCost=Math.ceil(Math.max(1,Math.ceil(Math.ceil(30*(1+.015*(lv-1)))*(1-cap(F("MP_SAVE"),.5))))*1.3);detail="魔導書22.5%、高位詠唱37.5%は条件群として比較、闇37.5%。禁断40%は魔法強化個別40%上限、実MP追加30%。魔王化は含めない。";break;
 case "evade":label="基礎回避率";unit="percent";condition="装着済み回避パッシブ込み";let spd=stat("SPD")*1.2;let e=.02+.08*spd/(20+6*lv)+.08+F("EVA");value0=cap(e,.6)*100;let boosted=.02+.08*(spd*1.25)/(20+6*lv)+.08+F("EVA")+.05+.125+.0625+.05;value1=cap(boosted,.6)*100;detail="短剣SPD+15%、軽装+5%、小盾0、回避+8pt。忍者/道化師SPD各12.5%、回避合計28.75pt。分身・命中・反撃確率は別。";break;
 case "guard":label="物理基礎威力100の被害";unit="damage_received";condition="護衛成立（大盾30%＋救援30%）";DEF*=1.15;value0=100*100/(100+DEF)*(1-cap(.30+F("PHYS_CUT"),.70));value1=100*100/(100+DEF)*(1-cap(.60+F("PHYS_CUT"),.70));detail="守備の心得DEF+15%、大盾30%・救援30%。最低8%は防御後の値に対する下限なのでこの比較では非拘束。守勢バフ、防御コマンド、属性耐性を除く。";break;
 case "counter":label="回避反撃1回の威力";unit="damage";condition="反撃強化2種装着";value0=direct(W,1.05);value1=direct(W,1.05,0,0,0)*(1+.375+.60);detail="身かわし返し1.05倍、反撃の手並み37.5%＋執着60%。反撃上限・回避確率・1巡1回・自発攻撃-30%は別。";break;
 case "heal":mndBoost(.15);label="癒しの光1人回復量";unit="HP";condition="対象HP30%以下";let h=cap(.65+.225+.225+F("HEAL_POWER"),1);value0=H*1.5*(1+h);value1=H*1.5*(1+cap(h+.45,1.5));detail="MND+15%、回復強化65+22.5+22.5%と装備回復は常時100%上限、瀕死+45%。対象の被回復・過剰回復除外。";break;
 case "regen":label="生命の森・1人総回復量";unit="HP";condition="若葉の息吹+2回を完走";let rh=cap(.75+.375+.225+F("HEAL_POWER"),1);value0=H*.75*(1+rh)*3;value1=H*.75*(1+rh)*5;detail="継続回復75+37.5+22.5%は常時100%上限の比較。3回→5回、全回有効・死亡なし、即時回復-30%は別。";break;
 case "mp":label="一斉補給・6人純増MP";unit="MP";condition="徹底節約適用・支援効果20%減";let raw=Math.ceil(16*(1+.015*(lv-1)));let g0=Math.floor(MP*.12*1.225)*6,g1=Math.floor(MP*.12*1.225*.8)*6;let c0=Math.max(1,Math.ceil(raw*(1-cap(.25+.0625+F("MP_SAVE"),.5)))),c1=Math.max(1,Math.ceil(raw*(1-cap(.25+.0625+.375+F("MP_SAVE"),.5))));value0=g0-c0;value1=g1-c1;mpCost=c1;detail="6人全員が術者と同じ最大MPで十分な空き、生成予算残ありの感度。補給心得22.5%、配送25%・兵站6.25%、節約37.5%と効果-20%を仮適用。";break;
 case "control":label="霜縛の術・初回凍結率";unit="percent";condition="ボス行動不能補正（中立相性）";let z=.60*(1+cap(.375+.60+.225+F("STATUS_RATE:freeze"),1));value0=cap(z,.95)*100;value1=cap(z*.45,.95)*100;detail="魔法異常37.5%、禁忌60%、全異常22.5%、装備付与補正、最終95%。ボス連続拘束減衰なしの初回。";break;
 default:throw Error(p.id);
 }
 output.push([p.id,s,lv,sample?"affix_sensitivity":"common_plus0",label,unit,condition,Math.round(value0*100)/100,Math.round(value1*100)/100,mpCost,Math.round(MP),detail]);
}
return output;
}
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const t=parse(read('./equipment-cases.csv')),h=t.shift(),rows=t.map(r=>Object.fromEntries(h.map((v,i)=>[v,r[i]])));
const header=["build_id","star","level_assumed","scenario","metric","unit","condition_case","reference_value","condition_value","example_mp_cost","max_mp_assumed","scope"];
const q=x=>'"'+String(x).replace(/"/g,'""')+'"';
const results=bench(JSON.parse(read('./build-profiles.json')),rows);
process.stdout.write([header,...results].map(r=>r.map(q).join(',')).join('\n')+'\n');
