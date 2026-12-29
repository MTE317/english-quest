// 独立した確認用fixture。戦闘・現行ゲーム状態・セーブには接続しない。
// #957/#959の例示数値のみ。装備名・比較値と所持数は画面確認用。
(() => {
  'use strict';
  const root = document.querySelector('#content');
  const $ = id => document.getElementById(id);
  const groups = {blade:'刀剣系',assault:'強襲系',reach:'間合い系',ranged:'射撃系',focus:'術具系',common:'共通'};
  const ranks = ['下級','中級','上級'];
  const prices = [500,15000,100000];
  const limit = [1,5,9];
  const team = [
    ['せんし','warrior','blade'],['騎士','knight','blade'],['盗賊','thief','blade'],
    ['僧侶','white_mage','focus'],['吟遊詩人','bard','focus'],['魔術師','black_mage','focus'],
  ];
  const assets = '../../../game/';
  const stone = (group, rank, effect='fire') => ({group,rank,effect,cost:rank+1});
  const key = s => [s.group,s.rank,s.effect].join(':');
  const name = s => ranks[s.rank]+'・'+groups[s.group]+'・'+(s.effect==='fire'?'炎':'節魔')+'の魔石';
  const description = s => s.effect==='fire'?'武器由来ダメージの'+[12,25,40][s.rank]+'%を炎に変換':'MP消費軽減 +'+[5,10,16][s.rank]+'pt';
  const allStones = [...Object.keys(groups).filter(g=>g!=='common').flatMap(g=>ranks.map((_,r)=>stone(g,r))),...ranks.map((_,r)=>stone('common',r,'mp'))];
  const el = (tag, props={}, ...children) => {
    const n = document.createElement(tag);
    Object.entries(props).forEach(([k,v])=>{if(k==='click')n.addEventListener('click',v);else if(k==='change')n.addEventListener('change',v);else if(k==='class')n.className=v;else if(k==='disabled')n.disabled=Boolean(v);else n.setAttribute(k,String(v));});
    n.append(...children.flat(Infinity).filter(v=>v!==null&&v!==undefined)); return n;
  };
  const button = (label,fn,disabled=false,props={}) => el('button',{type:'button',click:fn,disabled,...props},label);
  const panel = (...children) => el('section',{class:'panel'},children);
  const heading = (title,...right) => el('div',{class:'row-head'},el('h2',{},title),right);
  const fmt = n=>n.toLocaleString('ja-JP');
  let screen, progress, member, equipped, inventory, material, gold, rank, group, route, quality;
  function reset(){
    screen='equip'; progress=5; member=0; rank=1; group='blade'; route=0; quality=2; gold=75000;
    equipped=team.map(()=>[]); equipped[0]=[stone('blade',1)];
    inventory=Object.fromEntries(allStones.map(s=>[key(s),0]));
    for(const s of [stone('blade',0),stone('blade',1),stone('blade',2),stone('focus',0),stone('ranged',0),stone('common',0,'mp')])inventory[key(s)]=1;
    material={core0:4,core1:3,core2:5,imprint:9,blade:5,assault:2,reach:2,ranged:2,focus:4,ignel:1,ignia:1,beligana:1};
    $('progress').value='5'; draw('初期状態に戻しました。');
  }
  const capacity = ()=>progress>=9?4:progress>=5?3:2;
  const used = ()=>equipped[member].reduce((sum,s)=>sum+s.cost,0);
  const equipReason = s => s.rank>=0 && progress<limit[s.rank]?'★'+limit[s.rank]+'で解禁'
    : s.group!=='common'&&s.group!==team[member][2]?'武器系統が不適合'
    : equipped[member].some(x=>x.effect===s.effect)?'同じ効果を装着中'
    : used()+s.cost>capacity()?'容量不足'
    : inventory[key(s)]<1?'所持なし':'';
  function stoneRow(s,extra,action){
    return el('div',{class:'stone-row'},el('span',{class:'stone-icon','aria-hidden':'true'}),
      el('div',{},el('strong',{},name(s)),el('small',{},description(s)),el('small',{},'容量 '+s.cost+'　'+extra)),action);
  }
  function equipView(){
    const teamGrid=el('div',{class:'members'},team.map(([label,job,g],i)=>
      button([el('img',{src:assets+'assets/jobs/'+job+'.png',alt:''}),label,el('small',{},groups[g])],()=>{member=i;draw();},false,{'aria-pressed':member===i})));
    const cap=el('div',{class:'capacity','aria-label':'使用容量 '+used()+' / '+capacity()},[0,1,2,3].map(i=>el('span',{class:i>=capacity()?'locked':i<used()?'used':'', 'aria-hidden':'true'})));
    const active=equipped[member].map((s,i)=>stoneRow(s,'装着中',button('外す',()=>{equipped[member].splice(i,1);inventory[key(s)]++;draw('所持品に戻しました。');})));
    const choices=allStones.filter(s=>inventory[key(s)]>0).map(s=>{
      const reason=equipReason(s);
      return stoneRow(s,'所持 '+inventory[key(s)]+(reason?' ／ '+reason:''),button('装着',()=>{if(equipReason(s))return;inventory[key(s)]--;equipped[member].push(s);draw('魔石を装着しました。');},Boolean(reason)));
    });
    return [teamGrid,panel(heading(team[member][0]+'の魔石',el('strong',{},used()+' / '+capacity())),el('p',{class:'small muted'},'主武器：'+groups[team[member][2]]+'　町で無料着脱'),cap,el('div',{class:'stone-list'},active.length?active:el('p',{class:'muted'},'装着中の魔石はありません。'))),
      panel(heading('所持魔石'),el('div',{class:'stone-list'},choices.length?choices:el('p',{class:'muted'},'所持魔石はありません。')),button('工房で制作する',()=>{screen='craft';group=team[member][2];draw();}))];
  }
  const materialName={core0:'下級魔石原石',core1:'中級魔石原石',core2:'上級魔石原石',imprint:'魔導・炎の刻印石',blade:'刀剣の触媒',assault:'強襲の触媒',reach:'間合いの触媒',ranged:'射撃の触媒',focus:'術具の触媒',ignel:'イグネルの炎竜鱗',ignia:'イグニアの焔章',beligana:'ベリガナの焦蝕角'};
  const sources={ignel:'★5 灼熱の登山道（例：情報閲覧済み）',ignia:'未確認の入手先',beligana:'未確認の入手先'};
  function recipe(){
    const base=[['core'+rank,[1,3,8][rank]],['imprint',[1,3,5][rank]],[group,[1,2,3][rank]]];
    return rank===0?base:rank===1?[...base,['ignel',3]]:[...base,route===0?['ignia',2]:['beligana',1]];
  }
  function select(label,options,value,change){
    const s=el('select',{'aria-label':label,change:e=>change(e.target.value)},options.map(([v,t])=>el('option',{value:v},t)));s.value=value;
    return el('label',{},label,s);
  }
  function craftView(){
    const s=stone(group,rank); const rows=recipe();
    const shortage=rows.some(([id,n])=>material[id]<n);
    const reason=progress<limit[rank]?'攻略到達★'+limit[rank]+'で解禁':shortage?'素材が不足しています':gold<prices[rank]?'所持金が不足しています':'';
    return [
      panel(heading('炎の魔石'),el('p',{class:'small muted'},'例示：炎系統の3ランク × 5武器グループ。'),
        el('div',{class:'filters'},
          select('武器系統',Object.entries(groups).filter(([g])=>g!=='common'),group,v=>{group=v;draw();}),
          select('等級',ranks.map((r,i)=>[i,r]),rank,v=>{rank=Number(v);route=0;draw();}))),
      panel(heading(name(s)),stoneRow(s,'所持 '+inventory[key(s)],null),
        rank===2?el('div',{class:'filters'},button('レシピ A',()=>{route=0;draw();},false,{'aria-pressed':route===0}),button('レシピ B',()=>{route=1;draw();},false,{'aria-pressed':route===1})):null,
        el('h2',{},'必要素材'),el('ul',{class:'recipe-list'},rows.map(([id,n])=>el('li',{},el('span',{},materialName[id],sources[id]?el('small',{},sources[id]):null),el('strong',{class:material[id]<n?'error':'good'},material[id]+' / '+n)))),
        el('p',{},'制作費：'+fmt(prices[rank])+' G'),reason?el('p',{class:'error'},reason):el('p',{class:'good'},'制作可能'),
        button('魔石を1個制作',()=>{if(progress<limit[rank]||rows.some(([id,n])=>material[id]<n)||gold<prices[rank])return;rows.forEach(([id,n])=>material[id]-=n);gold-=prices[rank];inventory[key(s)]++;draw('魔石を1個制作しました。');},Boolean(reason),{class:'primary'}),
        button('装着画面へ戻る',()=>{screen='equip';draw();},false,{class:'ghost'}))];
  }
  function gearView(){
    // #957の品質説明の基礎威力例。重量・速度は表示レイアウトのみの仮値。
    const power=[208,229,251,272];
    return [panel(heading('武器の交換'),el('p',{class:'small muted'},'★と品質を別々に表示。品質はドロップ時に決まります。'),
      el('div',{class:'quality-title'},el('img',{src:assets+'art/weapons/sword.png',alt:''}),el('strong',{},'★5　剣 +'+quality)),
      el('div',{class:'quality-options'},power.map((_,i)=>button('+'+i,()=>{quality=i;draw();},false,{'aria-pressed':quality===i}))),
      el('table',{class:'comparison'},el('thead',{},el('tr',{},['能力','装備中 ★5 +1','候補 ★5 +'+quality,'差分'].map(t=>el('th',{scope:'col'},t)))),
        el('tbody',{},[['武器威力',229,power[quality]],['重量',3,3],['行動速度',100,100]].map(([label,b,a])=>el('tr',{},el('th',{scope:'row'},label),el('td',{},String(b)),el('td',{},String(a)),el('td',{class:a>b?'good':a<b?'error':''},a>b?'+'+(a-b):String(a-b)))))),
      el('p',{class:'small muted'},'刀剣系 → 刀剣系：装着中の専用魔石は維持。'),button('比較を確認',()=>draw('比較確認のみ。実際の装備は変更しません。'),false,{class:'primary'})),
      panel(heading('武器系統が変わる場合'),el('p',{},'例：剣 → 杖（術具系）'),el('p',{class:'small muted'},'不適合な専用魔石は確認後に所持品へ返却。共通魔石はそのまま。'))];
  }
  function draw(message=''){
    $('screen-title').textContent=screen==='craft'?'工房':screen==='gear'?'装備比較':'パーティー';
    $('gold').textContent=fmt(gold)+' G';
    Array.from(document.querySelectorAll('[data-screen]')).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.screen===screen)));
    $('notice').textContent=message;
    root.replaceChildren(...({equip:equipView,craft:craftView,gear:gearView}[screen]()));
  }
  document.querySelectorAll('[data-screen]').forEach(b=>b.addEventListener('click',()=>{screen=b.dataset.screen;draw();}));
  $('progress').addEventListener('change',e=>{
    progress=Number(e.target.value);
    for(const stones of equipped){
      let total=0;
      for(let i=0;i<stones.length;){
        const s=stones[i];if(progress<limit[s.rank]||total+s.cost>capacity()){inventory[key(s)]++;stones.splice(i,1);}else{total+=s.cost;i++;}
      }
    }
    draw('試作の攻略到達を切り替えました。');
  });
  $('reset').addEventListener('click',reset);
  reset();
})();
