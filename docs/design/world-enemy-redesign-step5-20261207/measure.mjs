// STEP5 design-only comparison model. Not the production combat engine.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export function measure(F,M,N,options={}){
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),sum=a=>a.reduce((v,x)=>v+x,0),mean=a=>a.length?sum(a)/a.length:0,rnd=(x,n=3)=>Math.round(x*10**n)/10**n;
 const byId=Object.fromEntries(N.map(n=>[n.key,n])),oldNodes=Object.fromEntries(F.legacyNodes.map(n=>[n.key,n])),jobs=Object.fromEntries(F.basicJobs.map(j=>[j.id,j])),weapon=Object.fromEntries(F.weapons.map(w=>[w.id,w])),tiers=Object.fromEntries(F.tiers.map(x=>[x.star,x])),grade={A:4,B:3,C:2,D:1},seasons=['spring','summer','autumn','winter'];
 const bossGrades=new Set(['midboss','regionalBoss','optionalBoss']),controls=new Set(['sleep','freeze','stun','petrify','paralysis','confusion','charm','fear','silence','seal']),hardControls=new Set(['sleep','freeze','stun','petrify','confusion','charm','paralysis']),durations={poison:3,toxic:3,burn:3,bleed:3,curse:99,sleep:2,freeze:2,stun:1,petrify:99,paralysis:3,confusion:2,charm:2,fear:3,silence:3,seal:3,blind:3,bind:2,weaken:3,doom:3};
 const parties={default:F.defaultParty,martial:['warrior','knight','monk','thief','hunter','white_mage'],arcane:['knight','white_mage','black_mage','black_mage','bard','hunter']};
 const optional=new Set(['15','18','27','36','45']),originalStats={},oldSkills={};
 for(const [id,p] of Object.entries(M)){const s=p.statsBasis.currentFixed??p.stats;originalStats[id]=s;let m=F.monsters[id];if(!m)continue;let ss=m.skills.map((a,i)=>({id:a.id??'old'+i,name:a.name,kind:a.kind,type:a.magic?'magic':'physical',element:a.element??'none',targets:a.kind==='attack'?(a.sweep?'all':1):a.target==='ally'?'otherEnemy':a.kind==='heal'?'otherEnemy':'self',power:a.power??1,weight:a.weight??60,mp:a.mp??0,cooldown:a.cooldown??0,rate:a.rate,stat:a.stat,basic:a.basic,sweep:a.sweep,maxUses:a.maxUses,ailments:a.status?[{id:a.status,rate:a.statusRate??.3}]:[]}));
  if(!ss.length){ss=[{id:'basic',kind:'attack',type:'physical',element:m.element??'none',targets:1,power:1,weight:1,mp:0,cooldown:0,basic:true,ailments:m.status?[{id:m.status,rate:m.statusRate}]:[],legacyMagicRate:m.magicRate}];if(m.tactics==='heal')ss.push({id:'heal',kind:'heal',type:'magic',targets:'otherEnemy',rate:.2,weight:1,mp:3,cooldown:1});}
  oldSkills[id]=ss;
 }
 function rng(seed){let v=seed>>>0;return()=>{v=(v+0x6D2B79F5)>>>0;let t=Math.imul(v^(v>>>15),v|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;}}
 function pick(a,r,w=x=>1){if(!a.length)return null;let z=r()*sum(a.map(w));for(let x of a){z-=w(x);if(z<=0)return x;}return a.at(-1)}
 function quantile(a,q){let b=a.slice().sort((x,y)=>x-y);return b.length?b[Math.floor((b.length-1)*q)]:0}
 function levelFor(n){let range=n.plannedLevels??[n.level,n.level];return Math.max(1,Math.round(mean(range))+(n.key==='01'?0:1));}
 function bossLevelFor(n,entry){return Math.max(levelFor(n),M[entry[1].boss].level-1);}
 function kit(n,party,enh,prepared,lvOffset=0){
  let lv=clamp(levelFor(n)+lvOffset,1,99),star=n.rank,t=tiers[star],mult=1+F.enhancePerLevel*enh;
  return parties[party].map((id,i)=>{let j=jobs[id],g=j.grades,s={};for(let k of ['str','dex','mag','def','res','spd','luk'])s[k]=8+6*grade[g[k]]+(lv-1)*1.6*grade[g[k]];s.hp=70+30*grade[g.hp]+(lv-1)*9*grade[g.hp];s.mp=12+6*grade[g.mp]+(lv-1)*2;
   // Same-star generic head/body/arm and starting weapon, proficiency S=1.2; no item rarity/affix advantage except stated preparation.
   for(let [k,v] of Object.entries(F.gearArmor[star][j.armor]))s[k]=(s[k]??0)+v*1.2*mult;
   let wt=weapon[j.weapon],hands=['bow','fist','tome'].includes(j.weapon)?2:1,ap=1.2,scale=hands===2?F.twoHandBase:1;
   let wp=+t.weapon_base*wt.power*scale*ap*mult,spell=(3+1.8*+t.spell_level_base)*wt.spell*scale*ap*mult;
   s.res+=spell*(wt.resFromSpell??0);s.mp+=spell*(wt.mpFromSpell??0);
   let shield=j.weapon==='sword'&&id==='knight'&&star>=2; if(shield)s.def+=+t.armor_base*1.6/3*.75*1.2*mult;
   s.spd*=clamp(1+({heavy:-.15,medium:0,light:.05}[j.armor])+wt.spd-(shield?.05:0),.65,1.3);
   let els=({sword:['slash'],dagger:['slash','pierce'],bow:['pierce'],fist:['blunt'],staff:['none'],tome:['none'],instrument:['none']})[j.weapon]??['none'];
   let focus=n.resistFocus??n.theme.elements.filter(e=>e!=='none').slice(0,2);let resist=prepared?Object.fromEntries(focus.map(e=>[e,.25])):{};
   let ability=sum(Object.entries(F.weaponWeights[j.weapon]??{}).map(([k,v])=>(s[k]??0)*v));
   return {side:'a',i,id,lv,star,s,wp,spell,ability,weapon:wt,els,shield,prepared,resist,maxHp:Math.round(s.hp),hp:Math.round(s.hp),maxMp:Math.round(s.mp),mp:Math.round(s.mp),st:{},buff:{},cover:null,guard:false,crit:clamp(.05+s.luk*.0015+(wt.crit??0),.05,.5),eva:clamp(.035+s.spd*.0008+(j.armor==='light'?.02:0),0,.3),statusRes:clamp(.03+s.luk*.001+(prepared?.20:0),0,.65)};
  });
 }
 function skillFor(a,id){let row=F.playerSkills[a.id+'_'+id];if(!row)return null;let level=a.lv<5?1:a.lv<12?2:a.lv<22?3:a.lv<34?4:5;let v=row.levels[Math.min(level-2,row.levels.length-1)]??row;return {...v.effect,mp:Math.ceil((v.mp??row.mp)*(1+.015*(a.lv-1))),id:row.name,kind:row.kind};}
 function active(x){return x.hp>0&&!x.st.petrify;}
 function living(a){return a.filter(active)}
 function ratio(a){return a.hp/a.maxHp}
 function val(a,k){return a.s[k]*(1+(a.buff[k]?.rate??0))*(k==='str'&&a.st.burn?.turns>0?.8:1);}
 function affinity(e,els){return Math.max(...els.map(el=>el==='none'?1:e.immune?.includes(el)?0:e.strongWeak?.includes(el)?2:e.weak?.includes(el)?1.5:e.resist?.includes(el)?.5:1));}
 function selectTargets(a,selector,count,r){let x=a.filter(active);if(!x.length)return [];if(count==='all')return x;if(selector==='lowestHpRatio')x.sort((a,b)=>ratio(a)-ratio(b)||a.i-b.i);else if(selector==='highestHpRatio')x.sort((a,b)=>ratio(b)-ratio(a)||a.i-b.i);else if(selector==='highestAttack')x.sort((a,b)=>Math.max(val(b,'str'),val(b,'mag'))-Math.max(val(a,'str'),val(a,'mag'))||a.i-b.i);else {for(let i=x.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[x[i],x[j]]=[x[j],x[i]];}}return x.slice(0,count??1)}
 function statusChance(t,id,p,boss,r){let mul=t.side==='a'?1-t.statusRes:({'★':2,'◎':1.5,'〇':1,'○':1,'△':.5,'×':0}[t.aff?.[id]]??1);if(boss){if(['petrify','doom'].includes(id))return false;mul*=hardControls.has(id)?.45*.5**(t.statusHits[id]??0):.75;if(hardControls.has(id)&&t.controlGuard>0)return false;}return r()<clamp(p*mul,0,.95);}
 function inflict(t,id,p,r,clock,turns){if(!active(t)||!durations[id]||!statusChance(t,id,p,t.boss,r))return false;t.st[id]={turns:turns??durations[id],clock,rising:1};if(t.boss)t.statusHits[id]=(t.statusHits[id]??0)+1;return true}
 function heal(t,amt){if(t.st.curse||!active(t))return 0;let h=Math.min(t.maxHp-t.hp,Math.max(0,Math.round(amt)));t.hp+=h;return h}
 function hurt(t,amt){let d=Math.min(t.hp,Math.max(0,Math.round(amt)));t.hp-=d;if(d>0){delete t.st.sleep;delete t.st.freeze;}return d}
 function tickStart(u,r){let dot=0;for(let [id,z] of Object.entries(u.st)){if(['poison','toxic','burn','bleed'].includes(id)){let v=id==='bleed'?.07:.05;if(id==='toxic')v*=z.rising++;dot+=u.maxHp*v*(u.boss?.65:1)}else if(id==='weaken')u.mp=Math.max(0,u.mp-Math.round(u.maxMp*.1));else if(id==='doom'&&z.turns===1)u.hp=0;}let d=Math.min(u.hp,Math.round(Math.min(u.maxHp*.12,dot)));u.hp-=d;return d}
 function end(u){for(let [k,v] of Object.entries(u.st))if(--v.turns<=0)delete u.st[k];for(let [k,v] of Object.entries(u.buff))if(--v.turns<=0)delete u.buff[k];if(u.controlGuard>0)u.controlGuard--;}
 function blocked(u,r){return ['sleep','freeze','stun','petrify'].some(k=>u.st[k])||!!u.st.paralysis&&r()<.3;}
 function setBuff(u,k,rate,turns){if(!k)return;u.buff[k]={rate:Math.max(rate,u.buff[k]?.rate??0),turns:turns+1};}
 function enemy(id,n,variant,fixedBoss,adjust,fixedFight=false){let p=M[id],old=variant==='old',boss=!!fixedBoss,base=old?originalStats[id]:p.stats,s={...base},sc=old?(boss?F.worldCombat.bosses[id]??{}:fixedFight?{}:F.worldCombat.ordinary[n.region]??{}):null;if(sc){s.hp*=sc.hp??1;s.str*=sc.power??1;s.mag*=sc.magicPower??sc.power??1;s.mp*=sc.mp??1;}let tune=(!old?adjust?.enemies?.[id]:null)??{};for(let k of ['hp','str','mag','def','res','spd','mp'])if(tune[k]!=null)s[k]*=tune[k];
   let m=old?F.monsters[id]??p:p,skills=old?oldSkills[id]:[p.basic,...p.skills];skills=(skills??[p.basic,...p.skills]).map(x=>({...x,power:(x.power??1)*(tune.skillPower?.[x.id]??1),weight:x.weight*(tune.skillWeight?.[x.id]??1),...(tune.skillPatch?.[x.id]??{})}));
   if(old&&boss){let sweep=skills.find(x=>x.sweep);let every=sc?.sweepEvery??F.bossPatterns.sweep_every??3;if(!sweep&&sc?.sweepEvery)sweep={id:'old-sweep',kind:'attack',targets:'all',power:F.bossPatterns.sweep_power??.65,type:m.magicRate>.5?'magic':'physical',element:m.element??'none',weight:1,mp:4,cooldown:0};if(sweep)sweep={...sweep,every,maxUses:sc?.sweepUses??sweep.maxUses??99};skills=skills.filter(x=>!x.sweep);if(sweep)skills.push({...sweep,sweep:true});}
   return {side:'e',id,p,s,skills,old,boss,grade:p.grade,i:0,hp:Math.round(s.hp),maxHp:Math.round(s.hp),mp:Math.round(s.mp),maxMp:Math.round(s.mp),st:{},buff:{},cool:{},used:{},cover:null,charge:null,statusHits:{},controlGuard:0,weak:m.weak??[],resist:m.resist??[],strongWeak:m.strongWeak??[],immune:m.immune??[],aff:m.statusAffinity??{},sc};
 }
 function formation(s,season,r,old,n,adjust){if(s.formation?.patterns?.length){let f=s.formation,ps=f.patterns;
   let selected;if(old){let c=+pick(Object.keys(f.counts),r,c=>f.counts[c]);selected=pick(ps.filter(p=>p.count===c),r,p=>p.weight);}else selected=pick(ps,r,p=>(p.probability??p.weight/100)*(adjust?.formations?.[p.id]??1));let ids=selected.enemies.slice(),v=selected.seasonal_variants?.[season];if(v&&r()<v.chance)ids[v.slot]=v.to;return ids;}
  let count=s.counts[0]+Math.floor(r()*(s.counts[1]-s.counts[0]+1)),p=s.pool.filter(id=>M[id].season==='all'||M[id].season===season),a=[];for(let i=0;i<count;i++){let id=pick(p,r,id=>(M[id].season===season?3:1)*(a.includes(id)?.35:1));if(id)a.push(id)}return a;
 }
 function bag(n,enh,prepared){let rank=n.rank,pot=rank>=6?'x_potion':rank>=3?'hi_potion':'potion',mp=rank>=4?'hi_ether':'ether';return {pot,mp,rev:'revive_salts',counts:{[pot]:6,[mp]:4,revive_salts:2,antidote:2,blood_salve:2,numb_remedy:2,eye_drops:2,wake_herb:rank>=2?2:0,throat_drop:rank>=2?2:0,courage_nut:rank>=2?2:0,panacea:rank>=5?2:0},spent:{}}}
 const cureItems={poison:'antidote',toxic:'antidote',burn:'blood_salve',bleed:'blood_salve',paralysis:'numb_remedy',bind:'numb_remedy',blind:'eye_drops',confusion:'eye_drops',sleep:'wake_herb',freeze:'wake_herb',silence:'throat_drop',seal:'throat_drop',fear:'courage_nut',curse:'panacea',petrify:'panacea',doom:'panacea',charm:'panacea',weaken:'panacea'};
 function availableCure(t,bg){let ids=Object.keys(t.st).sort((a,b)=>Number(b==='curse'||hardControls.has(b))-Number(a==='curse'||hardControls.has(a)));for(let st of ids){let id=cureItems[st];if(bg.counts[id]>0)return {id,st};}return null;}
 function spend(bg,id){if(!(bg.counts[id]>0))return false;bg.counts[id]--;bg.spent[id]=(bg.spent[id]??0)+1;return true;}
 function cure(t,id){let z=F.items[id]?.value;if(z==='all')t.st={};else if(id==='antidote'){delete t.st.poison;delete t.st.toxic;}else for(let st of String(z).split('|'))delete t.st[st];}
 function matchPartyTargets(a,sk){return sk.targets==='all'?living(a):a.filter(active);}
 function battle(A,ids,n,variant,fixedBoss,bg,acc,seed,adjust,metrics){
  let r=rng(seed),q=rng(seed^0x92a7c321),E=ids.map((id,i)=>({...enemy(id,n,variant,fixedBoss===id,adjust,!!fixedBoss),i}));let round=0,clock=0,playerDamage=0,enemyDamage=0,questions=0,heals=0,skipTurns=0,maxHitShare=0,maxUnwarnedHitShare=0,maxTelegraphedHitShare=0,fullHpLethal=0,chargeCount=0,chargeInterrupt=0,chargeReleased=0,poisonPursuits=0,allyDeaths=0;const R=()=>.9+.2*r(),answer=()=>{questions++;return q()<acc?1:.1+.4*q();};
  for(let a of A){a.buff={};a.cover=null;a.guard=false;}
  function allyHit(a,t,sk,cm,mul=1){if(!active(t))return;let original=t,cover=E.find(e=>active(e)&&e.cover?.target===t.i&&!blocked(e,()=>1)&&!e.st.confusion&&!e.st.charm);if(cover&&sk.targets!== 'all'&&!(sk.targets>1)){t=cover;cover.cover=null;}
   let magic=sk.base==='mag'||(sk.base==='weapon'||!sk.base)&&['staff','tome','instrument'].includes(jobs[a.id].weapon);let els=sk.element?[sk.element]:a.els;let attack=sk.base==='def'?val(a,'def'):sk.base==='phys'?val(a,'str'):sk.base==='mag'?val(a,'mag')+a.spell: a.ability*(magic?1+(a.buff.mag?.rate??0):1+(a.buff.str?.rate??0))+a.wp;
   let h=sk.hits??(sk.normal?a.weapon.hits:[1]),pierce=magic?0:clamp((sk.normal||sk.base==='weapon'?a.weapon.pierce??0:0)+(sk.defign??0),0,.7);
   let d=0,em=affinity(t,els);if(sk.element==='none')em=1;
   for(let mult of h){if(!magic&&a.st.blind&&r()<.5)continue;let crit=r()<a.crit?1.5:1;d+=attack*(sk.m??1)*mult*cm*mul*em*100/(100+Math.max(0,val(t,magic?'res':'def')*(1-pierce)))*crit*(.95+.1*r());}
   let actual=hurt(t,d);playerDamage+=actual;if(sk.st&&actual>0)inflict(t,sk.st[0],sk.st[1]*cm,r,clock,sk.status_turns);return actual;
  }
  function priority(e){return (e.skills.some(s=>s.kind==='heal')?1.8:1)*(e.charge?2.5:1)*(e.skills.some(s=>s.kind==='cover')?1.13:1)/(Math.max(.10,ratio(e))*.65+.35)*1000/(500+e.hp)}
  function targetFor(a,sk){let pool=living(E);if(!pool.length)return null;return pool.sort((x,y)=>{let ex=affinity(x,sk.element?[sk.element]:a.els),ey=affinity(y,sk.element?[sk.element]:a.els);return priority(y)*Math.max(.15,ey)-priority(x)*Math.max(.15,ex)||x.i-y.i})[0];}
  function playerAction(a){clock++;if(!active(a))return;let tDamage=tickStart(a,r);enemyDamage+=tDamage;if(!active(a))return;
   if(blocked(a,r)){skipTurns++;end(a);return;}
   if(a.st.confusion&&r()<.5||a.st.charm){let victim=pick(living(A).filter(x=>x!==a),r);if(victim){let d=hurt(victim,val(a,'str')*.5*100/(100+val(victim,'def')));enemyDamage+=d;}skipTurns++;end(a);return;}
   let alive=living(A),es=living(E),low=alive.slice().sort((x,y)=>ratio(x)-ratio(y))[0];let dead=A.find(x=>x.hp<=0),charged=es.filter(e=>e.charge&&e.charge.round===round);
   let heavyCharge=charged.some(e=>e.charge.sk.targets==='all'||e.charge.target===a.i);
   // A charge always offers a defense opportunity: guard only at release round, no English question.
   if(heavyCharge&&!(a.id==='white_mage'&&low&&ratio(low)<.35)&&!a.st.fear){a.guard=true;end(a);return;}
   let healer=a.id==='white_mage'&&!a.st.silence&&!a.st.fear;
   let cureTarget=alive.filter(x=>x.st.curse||x.st.petrify||x.st.doom||x.st.sleep||x.st.freeze||x.st.silence||x.st.seal||x.st.paralysis||x.st.poison||x.st.bleed||x.st.burn).sort((x,y)=>Number(!!y.st.curse||!!y.st.sleep||!!y.st.freeze)-Number(!!x.st.curse||!!x.st.sleep||!!x.st.freeze))[0];
   let use=false,skill;
   if(dead&&alive.length<=5&&healer&&(skill=skillFor(a,'A04'))&&a.mp>=skill.mp){let cm=answer();a.mp-=skill.mp;dead.hp=Math.max(1,Math.round(dead.maxHp*.3*cm));dead.st={};heals++;use=true;}
   if(!use&&dead&&alive.length<=3&&spend(bg,bg.rev)){let cm=answer();dead.hp=Math.max(1,Math.round(dead.maxHp*.3*cm));dead.st={};heals++;use=true;}
   if(!use&&cureTarget&&((cureTarget.st.curse||cureTarget.st.doom||cureTarget.st.sleep||cureTarget.st.freeze||cureTarget.st.silence||cureTarget.st.seal)||es.some(e=>e.skills.some(s=>s.when?.targetHas||s.when?.targetHasAny)))){
    let c=availableCure(cureTarget,bg);let sk=healer?skillFor(a,'A03'):null;let cures=sk?.rules?.cure_statuses??[];if(sk&&a.mp>=sk.mp&&cures.some(x=>cureTarget.st[x])&&!cureTarget.st.curse){let cm=answer();a.mp-=sk.mp;if(cm===1)for(let st of cures)delete cureTarget.st[st];use=true;}else if(c&&spend(bg,c.id)){if(answer()===1)cure(cureTarget,c.id);use=true;}
   }
   if(!use&&healer&&alive.filter(x=>ratio(x)<.68&&!x.st.curse).length>=3&&(skill=skillFor(a,'A02'))&&a.mp>=skill.mp){let cm=answer();a.mp-=skill.mp;for(let t of alive)heal(t,(val(a,'mag')+a.spell)*skill.m*1.15*cm);heals++;use=true;}
   if(!use&&healer&&low&&ratio(low)<.74&&!low.st.curse&&(skill=skillFor(a,'A01'))&&a.mp>=skill.mp){let cm=answer();a.mp-=skill.mp;heal(low,(val(a,'mag')+a.spell)*skill.m*1.15*cm);heals++;use=true;}
   if(!use&&low&&ratio(low)<.30&&!low.st.curse&&spend(bg,bg.pot)){heal(low,+F.items[bg.pot].value*answer());heals++;use=true;}
   if(!use&&a.mp/a.maxMp<.16&&(a.id==='white_mage'||a.id==='black_mage')&&bg.counts[bg.mp]>0){spend(bg,bg.mp);a.mp=Math.min(a.maxMp,a.mp+Math.round(+F.items[bg.mp].value*answer()));use=true;}
   if(!use&&a.id==='bard'&&!a.st.silence&&!a.st.fear&&es.length>=2&&(skill=skillFor(a,'A02'))&&a.mp>=skill.mp&&!alive.some(x=>x.buff.str)){let cm=answer();a.mp-=skill.mp;for(let t of alive)for(let [k,v] of Object.entries(skill.buff??{}))setBuff(t,k,v*cm,skill.turns??3);use=true;}
   if(!use&&a.id==='knight'&&a.mp>=3&&es.some(e=>e.charge?.sk.targets===1&&e.charge.round===round)&&!a.st.seal&&!a.st.fear){let threat=charged.find(e=>e.charge.target!==a.i);if(threat){a.cover={target:threat.charge.target};a.mp-=3;answer();use=true}}
   if(!use&&es.length){let normal={id:'normal',m:1,base:'weapon',mp:0,normal:true,targets:1},candidates=[normal];if(!a.st.fear){
     let ids=a.id==='warrior'?['A01','A02']:a.id==='knight'?a.shield?['A03']:[]:a.id==='monk'?['A02']:a.id==='thief'?['A01','A04']:a.id==='hunter'?['A01','A05']:a.id==='black_mage'?['A01','A02','A03','A04','A05','A06']:[];
     for(let id of ids){let s=skillFor(a,id);if(!s||a.mp<s.mp)continue;let mag=s.base==='mag';if(mag&&a.st.silence||!mag&&a.st.seal)continue;let targets=a.id==='black_mage'&&['A04','A05','A06'].includes(id)?'all':a.id==='warrior'&&id==='A02'?(a.lv>=22?'all':a.lv>=12?3:2):1;if(targets==='all'&&es.length<3||targets>1&&es.length<2)continue;candidates.push({...s,targets});}
    }
    let score=s=>{let ts=s.targets==='all'?es:s.targets>1?es.slice(0,s.targets):[targetFor(a,s)].filter(Boolean);let value=sum(ts.map(t=>{let em=affinity(t,s.element?[s.element]:a.els);let magic=s.base==='mag',ab=s.base==='def'?val(a,'def'):magic?val(a,'mag')+a.spell:a.ability+a.wp;let v=ab*(s.m??1)*sum(s.hits??(s.normal?a.weapon.hits:[1]))*em*100/(100+val(t,magic?'res':'def'));if(s.st?.[0]==='poison'&&!t.st.poison)v+=Math.min(t.hp,t.maxHp*(t.boss?.065:.09))*s.st[1]*.7;if(s.st?.[0]==='stun'&&t.charge)v+=150*s.st[1];return Math.min(v,t.hp*1.15); }));return value-(s.mp??0)*(a.mp/a.maxMp<.30?2.6:.8);};
    let sk=candidates.sort((x,y)=>score(y)-score(x))[0];let cm=answer();a.mp-=sk.mp;let ts=sk.targets==='all'?es:sk.targets>1?es.slice().sort((x,y)=>priority(y)-priority(x)).slice(0,sk.targets):[targetFor(a,sk)].filter(Boolean);for(let t of ts)allyHit(a,t,sk,cm);if(sk.normal&&cm===1)a.mp=Math.min(a.maxMp,a.mp+Math.round(a.maxMp*.1));
   }
   end(a);
  }
  function conditionTargets(e,sk){let w=sk.when??{};if(w.fromRound&&round<w.fromRound||w.selfHpAtMost!=null&&ratio(e)*100>w.selfHpAtMost||w.minPlayerTargets&&living(A).length<w.minPlayerTargets||w.minOtherEnemies&&living(E).filter(x=>x!==e).length<w.minOtherEnemies)return [];
   let pool=['heal','cover','buff'].includes(sk.kind)?sk.targets==='self'?[e]:living(E).filter(x=>x!==e):living(A);
   if(sk.kind==='heal')pool=pool.filter(t=>ratio(t)<=.55&&!t.st.curse);
   if(w.excludeEnemyIds)pool=pool.filter(t=>!w.excludeEnemyIds.includes(t.id));
   if(w.uncoveredTarget)pool=pool.filter(t=>!E.some(x=>x.cover?.target===t.i));
   let bs=w.unbuffedStat??w.targetNotBuffed??(sk.kind==='buff'?sk.stat??sk.effect?.stat:null);if(bs)pool=pool.filter(t=>!t.buff[bs]);
   if(w.targetHpAtMost!=null)pool=pool.filter(t=>ratio(t)*100<=w.targetHpAtMost);
   if(w.targetLacks)pool=pool.filter(t=>!t.st[w.targetLacks]);
   let sts=w.targetHasAny??(w.targetHas?[w.targetHas]:null);if(sts)pool=pool.filter(t=>sts.some(s=>t.st[s]&&(!(w.afterPlayerCommandSinceAilment||w.afterPlayerActionSinceStatus)||clock>t.st[s].clock)));
   return pool;
  }
  function enemyStrike(e,sk,ts){let magic=sk.type==='magic',element=sk.element??'none',power=sk.power??1;
   for(let orig of ts){if(!active(orig))continue;let t=orig,cover=1;if(ts.length===1&&sk.targets!=='all'){let k=A.find(a=>active(a)&&a.cover?.target===orig.i);if(k){t=k;k.cover=null;cover=.8;}}
    let status=sk.conditionalPower?.status,conditional=status&&t.st[status]?sk.conditionalPower.multiplier:1;if(!status&&sk.when?.targetHasAny&&sk.when.targetHasAny.some(s=>t.st[s]))conditional=sk.effect?.conditionalMultiplier??1.5;if(conditional>1)poisonPursuits++;
    if((e.st.blind&&!magic&&r()<.5)||(!t.st.bind&&r()<t.eva))continue;
    let base=val(e,magic?'mag':'str')*1.62*power*conditional*100/(100+val(t,magic?'res':'def'))*R();let cut=(t.guard?.6:1)*(1-(t.resist[element]??0))*cover;
    let damage=Math.min(t.hp,Math.max(0,Math.round(base*Math.max(.08,cut))));let share=Math.round(base*Math.max(.08,cut))/t.maxHp;maxHitShare=Math.max(maxHitShare,share);if(sk.kind==='charge')maxTelegraphedHitShare=Math.max(maxTelegraphedHitShare,share);else maxUnwarnedHitShare=Math.max(maxUnwarnedHitShare,share);if(share>=1&&t.hp===t.maxHp)fullHpLethal++;let before=t.hp;enemyDamage+=hurt(t,damage);if(before>0&&t.hp<=0)allyDeaths++;
    if(active(t)&&damage>0)for(let s of sk.ailments??[])inflict(t,s.id,s.rate,r,clock,s.turns);
   }
  }
  function enemyAction(e){if(!active(e)||e.charge)return;playerDamage+=tickStart(e,r);if(!active(e))return;if(blocked(e,r)){if(e.boss)e.controlGuard=2;end(e);return;}
   if(e.st.confusion&&r()<.5||e.st.charm){let t=pick(living(E).filter(t=>t!==e),r);if(t)playerDamage+=hurt(t,val(e,'str')*.5*100/(100+val(t,'def')));end(e);return;}
   let candidates=e.skills.filter(s=>e.mp>=s.mp&&(e.cool[s.id]??0)<=round&&(!s.maxUses||(e.used[s.id]??0)<s.maxUses)&&!(s.type==='magic'&&e.st.silence)&&!(s.mp>0&&s.type==='physical'&&e.st.seal)&&!(s.mp>0&&e.st.fear)&&(!s.sweep||round%s.every===0)&&conditionTargets(e,s).length);
   if(e.old&&candidates.some(s=>s.sweep))candidates=candidates.filter(s=>s.sweep);else if(e.old&&candidates.some(s=>s.kind==='heal'))candidates=candidates.filter(s=>s.kind==='heal');
   let sk=pick(candidates,r,s=>s.weight??1);if(!sk){end(e);return;}if(sk.legacyMagicRate&&r()<sk.legacyMagicRate&&e.mp>=2&&!e.st.silence){sk={...sk,type:'magic',mp:2}}
   let pool=conditionTargets(e,sk);e.mp-=sk.mp;e.used[sk.id]=(e.used[sk.id]??0)+1;e.cool[sk.id]=round+sk.cooldown+1;
   let ts=selectTargets(pool,sk.selector,typeof sk.targets==='number'||sk.targets==='all'?sk.targets:1,r);
   if(sk.kind==='heal'){let t=ts[0];if(t)heal(t,t.maxHp*(sk.rate??sk.effect?.maxHpRate??.25));}
   else if(sk.kind==='cover'){let t=ts[0];if(t)e.cover={target:t.i};}
   else if(sk.kind==='buff'){let t=ts[0];if(t)setBuff(t,sk.stat??sk.effect?.stat,sk.rate??sk.effect?.rate??.2,sk.turns??sk.effect?.duration??3);}
   else if(sk.kind==='charge'){e.charge={sk,round:round+1,target:ts[0]?.i};chargeCount++;if(sk.chargeGroup)for(let x of e.skills)if(x.chargeGroup===sk.chargeGroup)e.cool[x.id]=Math.max(e.cool[x.id]??0,round+sk.cooldown+1);}
   else enemyStrike(e,sk,ts);end(e);
  }
  for(round=1;round<=30&&living(A).length&&living(E).length;round++){
   for(let a of A)a.guard=false;
   let order=[...living(A),...living(E)].filter(x=>!x.charge).map(x=>({x,s:val(x,'spd')*R()})).sort((a,b)=>b.s-a.s);
   for(let {x} of order){if(!living(A).length||!living(E).length)break;if(x.side==='a'){x.cover=null;playerAction(x)}else{x.cover=null;enemyAction(x)}}
   if(living(A).length)for(let e of E){let c=e.charge;if(!c||c.round!==round)continue;e.charge=null;if(!active(e)){chargeInterrupt++;continue;}playerDamage+=tickStart(e,r);if(!active(e)||blocked(e,r)||e.st.fear||e.st.confusion||e.st.charm||(c.sk.type==='magic'?e.st.silence:e.st.seal)){chargeInterrupt++;end(e);continue;}let ts=c.sk.targets==='all'?living(A):A.filter(a=>a.i===c.target&&active(a));if(ts.length){enemyStrike(e,c.sk,ts);chargeReleased++;}else chargeInterrupt++;end(e);}
  }
  let won=!living(E).length&&living(A).length>0;let turns=Math.min(30,round-1);return {won,questions,turns,enemyDamage,playerDamage,heals,skipTurns,maxHitShare,maxUnwarnedHitShare,maxTelegraphedHitShare,fullHpLethal,chargeCount,chargeInterrupt,chargeReleased,poisonPursuits,allyDeaths,enemyCount:ids.length,ids,remainingHP:sum(A.map(a=>a.hp))/sum(A.map(a=>a.maxHp)),remainingMP:sum(A.map(a=>a.mp))/sum(A.map(a=>a.maxMp)),dead:A.filter(a=>!active(a)).length};
 }
 function rewards(ids,n,variant,fixedBoss,adjust){let old=variant==='old',source=oldNodes[n.key].source,rate=F.drops[source].materialRate,out={exp:0,ap:0,materials:0,gear:0,weightedGold:0};
  for(let id of ids){let p=M[id],m=F.monsters[id],boss=fixedBoss===id;out.exp+=(!old?adjust?.rewards?.[id]?.exp:null)??m?.baseExp??Math.round(6+3.2*p.level)*(boss?5:1);out.ap+=(!old?adjust?.rewards?.[id]?.ap:null)??m?.baseAp??(boss?4:2);let r=Object.values(p.material.existingRewardProfiles??{}).filter(r=>r.role==='normal').at(-1)?.rare;let bonus=r?.type==='common'?r.chance*(r.min+r.max)/2:0;if(p.material.commonId)out.materials+=boss?1.5:rate+bonus;out.gear+=boss?13/6:5/6;out.weightedGold+=boss?F.drops[source].bossGoldMul:1;}
  return out;
 }
 function rest(A,bg,beforeBoss=false){for(let a of A){a.buff={};a.guard=false;a.cover=null;for(let id of Object.keys(a.st))if(id!=='curse'&&id!=='petrify')delete a.st[id];}let dead=A.filter(x=>x.hp<=0);for(let a of dead){if(!spend(bg,bg.rev))break;a.hp=Math.round(a.maxHp*.3);a.st={};}for(let a of A.filter(active).sort((a,b)=>ratio(a)-ratio(b))){if(a.st.curse&&bg.counts.panacea>0){spend(bg,'panacea');cure(a,'panacea')}if(beforeBoss){while(ratio(a)<.80&&!a.st.curse&&spend(bg,bg.pot))heal(a,+F.items[bg.pot].value);while(a.mp/a.maxMp<.75&&spend(bg,bg.mp))a.mp=Math.min(a.maxMp,a.mp+(+F.items[bg.mp].value));}else{if(ratio(a)<.48&&!a.st.curse&&spend(bg,bg.pot))heal(a,+F.items[bg.pot].value);if(a.mp/a.maxMp<.2&&spend(bg,bg.mp))a.mp=Math.min(a.maxMp,a.mp+(+F.items[bg.mp].value));}}}
 function routeFocus(n,adjust){let threat={};for(let f of Object.values(n.fixedBattles??{})){let p=M[f.boss],delta=adjust?.enemies?.[p.id]??{};for(let skill of [p.basic,...p.skills]){let a={...skill,...(delta.skillPatch?.[skill.id]??{})};if(!['attack','charge'].includes(a.kind)||a.element==='none'||!a.element)continue;let k=a.type==='magic'?'mag':'str';threat[a.element]=(threat[a.element]??0)+a.weight*a.power*(a.targets==='all'?6:typeof a.targets==='number'?a.targets:1)*p.stats[k]*(delta[k]??1);}}let boss=Object.entries(threat).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);return [...new Set([...boss,...n.theme.elements.filter(e=>e!=='none')])].slice(0,2);}
 function expedition(n,variant,kitSpec,season,acc,seed,adjust){let A=kit(kitSpec.prepared?{...n,resistFocus:routeFocus(n,adjust)}:n,kitSpec.party,kitSpec.enh,kitSpec.prepared,kitSpec.lvOffset??0),bg=bag(n,kitSpec.enh,kitSpec.prepared),src=variant==='old'?oldNodes[n.key]:n,rr=rng(seed^0x1238ee4),all=[],gross={exp:0,ap:0,materials:0,gear:0,weightedGold:0};let old=variant==='old',planned=[];if(kitSpec.fullSupplies){for(let id of Object.keys(bg.counts))if(bg.counts[id]>0)bg.counts[id]=id===bg.pot||id===bg.mp?10:id===bg.rev?6:5;}
   for(let floor=1;floor<=n.battles;floor++){let fixed=src.fixedBattles?.[floor],s=src.sections.find(x=>x.floorNumbers.includes(floor));let ids=fixed?fixed.enemies:formation(s,season,rr,old,n,adjust);planned.push({floor,ids,boss:fixed?.boss??null});}
   let budget=sum(planned.map(p=>p.ids.length+(p.boss?F.drops[oldNodes[n.key].source].bossGoldMul-1:0)));let clear=true;
   for(let p of planned){let x=battle(A,p.ids,n,variant,p.boss,bg,acc,(seed+Math.imul(p.floor,0x9e3779b1))>>>0,adjust);all.push({...x,floor:p.floor,boss:p.boss});if(!x.won){clear=false;break;}let out=rewards(p.ids,n,variant,p.boss,adjust);for(let k of Object.keys(gross))gross[k]+=out[k];if(p.floor<n.battles)rest(A,bg,kitSpec.fullSupplies&&!!planned[p.floor]?.boss);}
   let itemCost=sum(Object.entries(bg.spent).map(([id,c])=>(F.items[id]?.price??0)*F.goldScale*c));let goldBudget=+F.economy[n.rank].run_income*F.goldScale*(F.dungeons[oldNodes[n.key].source]?.incomeMul??1)*F.loot.battle_gold_multiplier*(F.drops[oldNodes[n.key].source]?.goldShare??1);
   // Budget-normalized expected gross G, before town/revival/selling. All retained loot set to zero on defeat.
   let grossGold=gross.weightedGold/budget*goldBudget;return {clear,all,questions:sum(all.map(x=>x.questions)),hp:sum(A.map(x=>x.hp))/sum(A.map(x=>x.maxHp)),mp:sum(A.map(x=>x.mp))/sum(A.map(x=>x.maxMp)),dead:A.filter(a=>!active(a)).length,itemCost,grossGold:clear?grossGold:0,netGold:(clear?grossGold:0)-itemCost,exp:gross.exp,ap:gross.ap,materials:clear?gross.materials:0,gear:clear?gross.gear:0,budgetGold:goldBudget,items:sum(Object.values(bg.spent))};
 }
 function aggregate(runs){let w=runs.filter(r=>r.clear),b=runs.flatMap(r=>r.all),normal=b.filter(x=>!x.boss),fixed=b.filter(x=>x.boss);return {n:runs.length,clears:w.length,clearRate:rnd(w.length/runs.length),normalFights:normal.length,normalWin:rnd(mean(normal.map(x=>+x.won))),fixedFights:fixed.length,fixedWin:rnd(mean(fixed.map(x=>+x.won))),normalQuestions:rnd(mean(normal.filter(x=>x.won).map(x=>x.questions)),1),fixedQuestions:rnd(mean(fixed.filter(x=>x.won).map(x=>x.questions)),1),questions:rnd(mean(w.map(x=>x.questions)),1),hp:rnd(mean(w.map(x=>x.hp))),mp:rnd(mean(w.map(x=>x.mp))),dead:rnd(mean(w.map(x=>x.dead))),meanDeaths:rnd(mean(b.map(x=>x.allyDeaths))),p95Hit:rnd(quantile(b.map(x=>x.maxHitShare),.95)),p95Unwarned:rnd(quantile(b.map(x=>x.maxUnwarnedHitShare),.95)),p95Telegraphed:rnd(quantile(b.map(x=>x.maxTelegraphedHitShare),.95)),fullHpLethal:sum(b.map(x=>x.fullHpLethal)),itemCost:rnd(mean(runs.map(x=>x.itemCost)),1),grossGold:rnd(mean(runs.map(x=>x.grossGold)),1),netGold:rnd(mean(runs.map(x=>x.netGold)),1),exp:rnd(mean(runs.map(x=>x.exp)),1),ap:rnd(mean(runs.map(x=>x.ap)),1),materials:rnd(mean(runs.map(x=>x.materials)),2),gear:rnd(mean(runs.map(x=>x.gear)),2),items:rnd(mean(runs.map(x=>x.items)),2),skipped:rnd(mean(b.map(x=>x.skipTurns)),2),charges:sum(b.map(x=>x.chargeCount)),chargeReleased:sum(b.map(x=>x.chargeReleased)),chargeInterrupt:sum(b.map(x=>x.chargeInterrupt))};}
 const variants=[{key:'old0',v:'old',enh:0,prepared:false},{key:'new0',v:'new',enh:0,prepared:false},{key:'new3',v:'new',enh:3,prepared:false},{key:'new5',v:'new',enh:5,prepared:false},{key:'prepared',v:'new',enh:5,prepared:true}];
 let adj=options.adjust??{},samples=options.samples??8,seedBase=options.seedBase??20261207,accuracy=options.accuracy??.8,nodes=options.keys?N.filter(n=>options.keys.includes(n.key)):N,mode=options.mode??'main',rows=[],bossRows=[],sens=[],bossDetail=[];
 function runRows(spec,accuracy,party,samples,ss=seasons,lvOffset=0){let out=[];for(let n of nodes){let runs=[];for(let s of ss)for(let k=0;k<samples;k++){let seed=(seedBase+Number(n.key)*7727+seasons.indexOf(s)*99109+k*7919)>>>0;runs.push(expedition(n,spec.v,{party,enh:spec.enh,prepared:spec.prepared,lvOffset},s,accuracy,seed,adj));}out.push({node:n.key,name:n.name,map:n.region,star:n.rank,level:clamp(levelFor(n)+lvOffset,1,99),party,accuracy,scenario:spec.key,...aggregate(runs)});}return out;}
 if(mode==='ready'){
  for(let n of nodes.filter(x=>Object.keys(x.fixedBattles??{}).length)){let arr=Object.entries(n.fixedBattles),offset=Math.max(0,...arr.map(e=>bossLevelFor(n,e)-levelFor(n)));
   for(let spec of [{key:'sameLvPreparedFullBag',enh:5,prepared:true,lvOffset:0},{key:'arrivalUnenhancedFullBag',enh:0,prepared:false,lvOffset:offset},{key:'arrivalPreparedFullBag',enh:5,prepared:true,lvOffset:offset}]){
    let runs=[];for(let season of seasons)for(let k=0;k<samples;k++){let seed=(seedBase+Number(n.key)*7727+seasons.indexOf(season)*99109+k*7919)>>>0;runs.push(expedition(n,'new',{party:'default',...spec,fullSupplies:true},season,accuracy,seed,adj));}
    rows.push({node:n.key,name:n.name,map:n.region,star:n.rank,level:levelFor(n)+spec.lvOffset,party:'default',accuracy,scenario:spec.key,...aggregate(runs)});
   }
  }
 }
 if(mode==='main'||mode==='all'){for(let v of variants.filter(v=>!options.variants||options.variants.includes(v.key)))rows.push(...runRows(v,accuracy,'default',samples));}
 if(mode==='sensitivity'||mode==='all'){for(let party of ['martial','arcane'])for(let acc of [.65,.95])for(let v of variants.filter(v=>['new0','prepared'].includes(v.key)))sens.push(...runRows(v,acc,party,Math.max(2,Math.floor(samples/2)),['spring','autumn']));}
 function bossProbe(n,entry,spec,party,acc,num,tune,lvOffset=0){let rs=[];for(let k=0;k<num;k++){let p=M[entry[1].boss],threat={};for(let s of [p.basic,...p.skills])if(s.kind==='attack'||s.kind==='charge')if(s.element!=='none')threat[s.element]=(threat[s.element]??0)+s.weight*(s.power??1)*(s.targets==='all'?6:typeof s.targets==='number'?s.targets:1)*(s.type==='magic'?p.stats.mag:p.stats.str);let focus=Object.entries(threat).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]);let A=kit({...n,resistFocus:focus},party,spec.enh,spec.prepared,bossLevelFor(n,entry)-levelFor(n)+lvOffset),bg=bag(n,spec.enh,spec.prepared),seed=(seedBase+Number(n.key)*7727+Number(entry[0])*10709+k*7919)>>>0;let x=battle(A,entry[1].enemies,n,spec.v,entry[1].boss,bg,acc,seed,tune);rs.push(x);}let wins=rs.filter(x=>x.won);return {n:num,wins:wins.length,win:rnd(wins.length/num),questions:rnd(mean(wins.map(x=>x.questions)),1),meanQuestions:rnd(mean(rs.map(x=>x.questions)),1),hp:rnd(mean(wins.map(x=>x.remainingHP))),dead:rnd(mean(rs.map(x=>x.dead))),p95Hit:rnd(quantile(rs.map(x=>x.maxHitShare),.95)),p95Unwarned:rnd(quantile(rs.map(x=>x.maxUnwarnedHitShare),.95)),p95Telegraphed:rnd(quantile(rs.map(x=>x.maxTelegraphedHitShare),.95)),fullHpLethal:sum(rs.map(x=>x.fullHpLethal)),charges:sum(rs.map(x=>x.chargeCount)),released:sum(rs.map(x=>x.chargeReleased))};}
 if(['boss','all','main'].includes(mode)){for(let n of nodes)for(let e of Object.entries(n.fixedBattles??{}))for(let v of variants.filter(v=>!options.variants||options.variants.includes(v.key))){let x=bossProbe(n,e,v,'default',accuracy,options.bossSamples??32,adj);bossRows.push({node:n.key,star:n.rank,level:levelFor(n),floor:+e[0],bossLevel:bossLevelFor(n,e),boss:e[1].boss,name:M[e[1].boss].name,grade:M[e[1].boss].grade,scenario:v.key,...x})}}
 if(mode==='patterns'){
  for(let n of nodes)for(let s of n.sections)for(let p of s.formation.patterns.flatMap(p=>[p,...Object.entries(p.seasonal_variants??{}).map(([season,v])=>({...p,id:p.id+'-'+season,enemies:p.enemies.map((id,i)=>i===v.slot?v.to:id),probability:p.probability*v.chance,seasonVariant:season}))])){
   let out={node:n.key,star:n.rank,section:s.id,pattern:p.id,ids:p.enemies,seasonVariant:p.seasonVariant??null,probability:p.probability};
   for(let spec of variants.filter(v=>['new0','prepared'].includes(v.key))){
    let rs=[];for(let k=0;k<(options.patternSamples??8);k++){let A=kit(n,'default',spec.enh,spec.prepared),bg=bag(n,spec.enh,spec.prepared),seed=(seedBase+Number(n.key)*7727+p.id.split('').reduce((s,c)=>Math.imul(s,31)+c.charCodeAt(0),0)+k*7919)>>>0;rs.push(battle(A,p.enemies,n,'new',null,bg,.8,seed,adj));}
    out[spec.key]={n:rs.length,win:rnd(mean(rs.map(x=>+x.won))),questions:rnd(mean(rs.filter(x=>x.won).map(x=>x.questions)),1),hp:rnd(mean(rs.map(x=>x.remainingHP))),deaths:rnd(mean(rs.map(x=>x.allyDeaths))),p95Hit:rnd(quantile(rs.map(x=>x.maxHitShare),.95)),skip:rnd(mean(rs.map(x=>x.skipTurns)))};
   }
   bossDetail.push(out);
  }
 }
 if(mode==='bounty'){
  for(let n of nodes)for(let b of n.bounties??[]){let out={node:n.key,bounty:b.id,name:M[b.id].name,star:n.rank};for(let spec of variants.filter(v=>['new0','prepared'].includes(v.key))){let rs=[];for(let k=0;k<(options.bountySamples??16);k++){let seed=(seedBase+Number(n.key)*7727+k*7919)>>>0,r=rng(seed^0x72812),season=seasons[k%4],floor=+pick(b.floors,r),ct=+pick(Object.keys(b.escortCounts),r,c=>b.escortCounts[c]),eligible=options.bountyCandidates?.filter(c=>c.node===n.key&&c.bountyId===b.id&&c.floor===floor&&c.season===season&&c.escortCount===ct)??[],set=pick(eligible[0]?.candidates??[],r,c=>c.weight),ids=[b.id,...(set?.escorts??[])];if(ids.length!==ct+1)throw Error('missing bounty escort '+b.id);let A=kit(n,'default',spec.enh,spec.prepared),bg=bag(n,spec.enh,spec.prepared);rs.push(battle(A,ids,n,'new',null,bg,.8,seed,adj));}out[spec.key]={n:rs.length,win:rnd(mean(rs.map(x=>+x.won))),questions:rnd(mean(rs.filter(x=>x.won).map(x=>x.questions)),1),hp:rnd(mean(rs.map(x=>x.remainingHP))),deaths:rnd(mean(rs.map(x=>x.allyDeaths))),p95Hit:rnd(quantile(rs.map(x=>x.maxHitShare),.95))};}bossDetail.push(out);}
 }
 if(mode==='tune3'||mode==='tune4'){
  // Design-time attack budget, based on a transparent fixed kit. No adaptive damage or in-game scaling.
  const prep=variants.find(v=>v.key==='prepared'),bare=variants.find(v=>v.key==='new0');
  const candidates=[];
  for(let style of ['single','mixed','wide'])for(let hit of [.40,.50,.60,.70,.80])candidates.push({style,hit,h:1});
  for(let style of ['mixed','wide'])for(let hit of [.50,.65,.80])candidates.push({style,hit,h:1.2});
  if(mode==='tune4'){candidates.length=0;for(let style of ['signature','mixed','wide','wave'])for(let hit of [.85,.98,1.12,1.25])candidates.push({style,hit,h:1});for(let style of ['mixed','wide','wave'])for(let hit of [.90,1.10,1.25])candidates.push({style,hit,h:1.25});}
  for(let n of nodes)for(let e of Object.entries(n.fixedBattles??{})){
   let id=e[1].boss,p=M[id],g=p.grade;if(n.rank===1)continue;
   let grid=[],best=null;let ref=kit(n,'default',0,false,bossLevelFor(n,e)-levelFor(n)),refPrep=kit(n,'default',5,true,bossLevelFor(n,e)-levelFor(n));let primary=p.role,ss=[p.basic,...p.skills],area=ss.find(s=>s.id!==p.basic.id&&s.kind==='attack'&&(s.targets==='all'||s.targets>1)),charge=ss.find(s=>s.kind==='charge');
   // Calibrate the stats once, from median reference HP/defense. Keep all numbers fixed for all parties/levels.
   const hpRef=quantile(ref.map(x=>x.maxHp),.5),defRef=quantile(ref.map(x=>x.s.def),.5),resRef=quantile(ref.map(x=>x.s.res),.5);
   for(let c of candidates){
    let skillPatch={},stat={};
    // Normalize one unit of attack power to roughly 65% of reference HP (before target mitigation).
    for(let [key,df] of [['str',defRef],['mag',resRef]])stat[key]=Math.min(6,Math.max(.75,(hpRef*(mode==='tune4'?.90:.65)*(100+df)/100/1.62)/p.stats[key]));
    let powers={physical:p.stats.str*stat.str*1.62*100/(100+defRef)/hpRef,magic:p.stats.mag*stat.mag*1.62*100/(100+resRef)/hpRef};
    const powerFor=(a,f)=>Math.round(clamp(f/powers[a.type??'physical'],.18,1.65)*1000)/1000;
    let sks=ss.filter(x=>x.kind==='attack'||x.kind==='charge');
    for(let a of sks){
      if(a.kind==='charge'){
        let frac=a.targets==='all'?Math.min(.95,c.hit+.26):Math.min(1.35,c.hit+.55);
        skillPatch[a.id]={power:powerFor(a,frac),weight:Math.max(24,Math.min(a.weight,42)),cooldown:Math.max(2,a.cooldown??3)};
      }else if(a.id===p.basic.id){
        let t=c.style==='signature'?(a.targets==='all'?'all':Math.max(1,a.targets??1)):c.style==='single'?2:c.style==='mixed'?3:c.style==='wave'?'all':(primary==='heavy'||primary==='guard'?3:'all');
        let frac=t==='all'?Math.min(.91,c.hit*.68):t===1?Math.min(1.05,c.hit+.08):t===2?Math.min(.97,c.hit+.08):Math.min(1.05,c.hit);
        skillPatch[a.id]={targets:t,power:powerFor(a,frac),weight:65,mp:0,cooldown:0};
      }else if(a===area){
        let t=c.style==='single'?3:'all',frac=t==='all'?Math.min(.95,c.hit*.72):Math.min(1.05,c.hit+.05);
        skillPatch[a.id]={targets:t,power:powerFor(a,frac),weight:60,mp:Math.min(a.mp??3,4),cooldown:1};
      }else{
        let t=a.targets==='all'?'all':a.targets>1?a.targets:1,frac=t==='all'?c.hit*.68:t>1?c.hit:Math.min(.9,c.hit+.12);
        skillPatch[a.id]={power:powerFor(a,frac),weight:Math.min(35,a.weight),cooldown:Math.max(1,a.cooldown??1)};
      }
    }
    // Bosses without an area skill get pressure only through their named basic; no invented hidden action or phase.
    let delta={hp:c.h,str:stat.str,mag:stat.mag,skillPatch};
    let tune={...adj,enemies:{...adj.enemies,[id]:delta}},a=bossProbe(n,e,bare,'default',.8,options.tuneSamples??12,tune),b=bossProbe(n,e,prep,'default',.8,options.tuneSamples??12,tune);
    let target=g==='midboss'?.35:g==='optionalBoss'?.10:.20,targetP=g==='optionalBoss'?.70:.85;
    let score=7*Math.max(0,targetP-b.win)+3.5*Math.max(0,a.win-target)+.014*Math.max(0,b.questions-55)+.007*Math.max(0,18-b.questions)+1.2*Math.max(0,b.p95Hit-1.05)+.035*Math.abs(Math.log(c.h))+(c.style==='wave'?.18:c.style==='wide'?.09:c.style==='mixed'?.04:0);
    let row={...c,delta,unprepared:a,prepared:b,score:rnd(score,4)};grid.push(row);if(!best||score<best.score)best={...row,score};
   }
   bossDetail.push({node:n.key,star:n.rank,boss:id,grade:g,reference:{hp:hpRef,def:defRef,res:resRef,baseLevel:bossLevelFor(n,e),preparedHp:quantile(refPrep.map(x=>x.maxHp),.5)},selected:best,grid});
  }
 }
 if(mode==='select'){
  const bare=variants.find(x=>x.key==='new0'),prep=variants.find(x=>x.key==='prepared');
  for(let n of nodes)for(let e of Object.entries(n.fixedBattles??{})){let id=e[1].boss,p=M[id],g=p.grade;if(n.rank===1)continue;
   const shortlist=options.shortlist?.[id]??[{label:'unchanged',delta:{}}];let grid=[],best=null;
   for(let c of shortlist){let tune={...adj,enemies:{...adj.enemies,[id]:c.delta}},a=bossProbe(n,e,bare,'default',.8,options.tuneSamples??20,tune),b=bossProbe(n,e,prep,'default',.8,options.tuneSamples??20,tune);
    let target=g==='midboss'?.35:g==='optionalBoss'?.10:.20,targetP=g==='optionalBoss'?.70:.85;
    let score=9*Math.max(0,targetP-b.win)+3.5*Math.max(0,a.win-target)+.018*Math.max(0,b.questions-60)+.010*Math.max(0,18-b.questions)+2.0*Math.max(0,b.p95Hit-1.10)+(c.label==='unchanged'?0:.025);
    let row={...c,unprepared:a,prepared:b,score:rnd(score,4)};grid.push(row);if(!best||score<best.score)best={...row,score};
   }bossDetail.push({node:n.key,star:n.rank,boss:id,grade:g,selected:best,grid});
  }
 }
 if(mode==='tune2'){
  const prep=variants.find(v=>v.key==='prepared'),bare=variants.find(v=>v.key==='new0');
  // Pressure changes target the already defined signature, rather than add hidden turns.
  const candidates=[
   {h:1,p:1,style:'original'},{h:.8,p:1.1,style:'original'},{h:1.0,p:1.35,style:'original'},
   {h:1.0,p:1.35,style:'range'},{h:1.05,p:1.65,style:'range'},{h:1.1,p:1.9,style:'range'},{h:.9,p:2.05,style:'range'},
   {h:1.0,p:1.3,style:'surge'},{h:1.0,p:1.55,style:'surge'},{h:1.05,p:1.8,style:'surge'},{h:1.1,p:2.05,style:'surge'},
   {h:.9,p:1.45,style:'wide'},{h:1.0,p:1.7,style:'wide'},{h:1.1,p:1.9,style:'wide'},
   {h:1.25,p:1.7,style:'range'},{h:1.4,p:1.9,style:'range'}
  ];
  for(let n of nodes)for(let e of Object.entries(n.fixedBattles??{})){
   let id=e[1].boss,p=M[id],g=p.grade;if(n.rank===1)continue;let grid=[],best=null;
   for(let c of candidates){let skillPatch={},skills=[p.basic,...p.skills],damageSkills=skills.filter(s=>s.kind==='attack'&&!s.basic&&s.id!==p.basic.id),area=damageSkills.find(s=>s.targets==='all'||s.targets===3||s.targets===2),charge=skills.find(s=>s.kind==='charge');
    if(c.style!=='original'){
     // Prefer a named existing multi-target strike; preserve all named charge signatures and their release timing.
     if(area){let targets=c.style==='wide'?'all':c.style==='surge'?3:Math.max(2,typeof area.targets==='number'?area.targets:3);skillPatch[area.id]={targets,power:c.style==='wide'?.61:c.style==='surge'?.86:.76,weight:c.style==='wide'?56:48,mp:Math.min(area.mp??3,4),cooldown:c.style==='surge'?0:1};}
     if(c.style==='surge'||!area){let b=p.basic;skillPatch[b.id]={targets:c.style==='wide'?3:2,power:c.style==='wide'?.68:.82,weight:Math.max(45,b.weight),mp:0};}
     if(charge)skillPatch[charge.id]={weight:Math.max(charge.weight,48),cooldown:Math.max(1,(charge.cooldown??3)-1)};
    }
    let delta={hp:c.h,str:c.p,mag:c.p,skillPatch};let tune={...adj,enemies:{...adj.enemies,[id]:delta}},a=bossProbe(n,e,bare,'default',.8,options.tuneSamples??12,tune),b=bossProbe(n,e,prep,'default',.8,options.tuneSamples??12,tune);
    let target=g==='midboss'?.50:g==='optionalBoss'?.10:.20,targetP=g==='optionalBoss'?.70:.85;
    let score=6*Math.max(0,targetP-b.win)+3*Math.max(0,a.win-target)+.014*Math.max(0,b.questions-55)+.007*Math.max(0,18-b.questions)+.55*Math.max(0,b.p95Hit-1.0)+.13*(Math.abs(Math.log(c.h))+Math.abs(Math.log(c.p)))+(c.style==='original'?0:.03);
    let row={...c,delta,unprepared:a,prepared:b,score:rnd(score,4)};grid.push(row);if(!best||score<best.score)best={...row,score};
   }
   bossDetail.push({node:n.key,star:n.rank,boss:id,grade:g,selected:best,grid});
  }
 }
 if(mode==='tune'){
  // Small predeclared grid; select candidates on a training seed, then verify on independent seeds.
  const prep=variants.find(v=>v.key==='prepared'),bare=variants.find(v=>v.key==='new0');
  const candidates=options.bossGrid??[[1,1],[1.15,1.25],[1.3,1.45],[1.0,1.5],[1.2,1.65],[1.0,1.9],[1.1,2.15],[.9,2.4],[1.25,2.0],[1.35,2.4],[.88,.90],[.75,.8],[.8,1.15],[1.5,1.5]];
  for(let n of nodes)for(let e of Object.entries(n.fixedBattles??{})){let id=e[1].boss,grade=M[id].grade;if(grade==='midboss'&&n.rank===1)continue;let best=null,grid=[];for(let [h,p] of candidates){let tune={...adj,enemies:{...adj.enemies,[id]:{hp:h,str:p,mag:p}}},a=bossProbe(n,e,bare,'default',.8,options.tuneSamples??16,tune),b=bossProbe(n,e,prep,'default',.8,options.tuneSamples??16,tune);
   let target=grade==='midboss'?.35:grade==='optionalBoss'?.10:.20,targetP=grade==='optionalBoss'?.70:.85;
   // No automatic hidden difficulty; choose an explicit candidate to review. Favor reaching prepared target, then low unprepared, moderate length and smallest change.
   let score=5*Math.max(0,targetP-b.win)+3*Math.max(0,a.win-target)+.012*Math.max(0,b.questions-55)+.008*Math.max(0,18-b.questions)+.20*Math.max(0,b.p95Hit-1.10)+.16*(Math.abs(Math.log(h))+Math.abs(Math.log(p)));
   grid.push({h,p,unprepared:a,prepared:b,score:rnd(score,4)});if(!best||score<best.score)best={h,p,score,unprepared:a,prepared:b};}
   bossDetail.push({node:n.key,star:n.rank,boss:id,grade,selected:best,grid});
  }
 }
 return {meta:{source:F.sourceCommit,designOnly:true,mode,samples,bossSamples:options.bossSamples??32,seedBase,model:'isolated STEP5 prototype; not live engine',levels:N.map(n=>({node:n.key,level:levelFor(n),star:n.rank})),variants,party:parties,limitations:['full live job/ultimate/affix/loot/level-up/elite/bounty/route mechanics not executed','fixed synthetic level/gear and skill levels; rank assumed sufficient for gear/items','baseline legacy profile/fallback and old unauthored formations approximated','basic physical damage and enemy skills/conditions implemented for comparative screening; no real questions or time','petrification, cure and other status details simplified; no player-side full passives']},rows,bossRows,sensitivity:sens,bossTuning:bossDetail};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'..'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const F=read(path.join(here,'baseline-input.json')),M=Object.assign({},...Array.from({length:5},(_,i)=>read(path.join(root,'world-enemy-redesign-step3-20261207','enemy-master-map'+(i+1)+'.json')).monsters)),N=Array.from({length:5},(_,i)=>read(path.join(root,'world-enemy-redesign-step4-20261207','encounters-map'+(i+1)+'.json')).nodes).flat();
 const opts=process.argv[2]?read(process.argv[2]):{};if(opts.mode==='bounty')opts.bountyCandidates=read(path.join(root,'world-enemy-redesign-step4-20261207','bounty-escorts.json'));const res=measure(F,M,N,opts);if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(res,null,2)+'\n');else console.log(JSON.stringify(res,null,2));
}
