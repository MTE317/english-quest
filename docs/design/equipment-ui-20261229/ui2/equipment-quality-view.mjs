// 新仕様UIの表示専用契約。正式な装備/魔石エンジンとは未接続。
// 呼び出し元が開示済みの行・実性能・装備可否を渡す。旧 enh/rarity は品質に変換しない。
import { el, render } from '../../../../game/js/dom.js?v=step9-debug-cleanup-1';

export const QUALITY_VALUES = Object.freeze([0, 1, 2, 3]);
export const QUALITY_PAGE_SIZE = 24;
export const INVENTORY_PAGE_SIZE = 48;
const collator = new Intl.Collator('ja', { numeric: true });
const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
const selectable = item => item.available === true && !item.reason;
const valid = item => item && item.id != null && typeof item.name === 'string'
  && Number.isInteger(item.star) && item.star >= 1 && item.star <= 12 && QUALITY_VALUES.includes(item.quality);

export function qualityLabel(quality) {
  if (!QUALITY_VALUES.includes(quality)) throw new RangeError('装備品質は0〜3の整数のみです。');
  return '+'+quality;
}
export function qualityEquipmentPage(entries, state = {}, pageSize = QUALITY_PAGE_SIZE) {
  if (![QUALITY_PAGE_SIZE,INVENTORY_PAGE_SIZE].includes(pageSize)) throw new RangeError('未対応の一覧件数です。');
  const query=normalize(state.query);
  // 旧形式を0品質として見せない。個体ID・銘柄・同品質個体も集約しない。
  const matching=entries.filter(e=>valid(e) && (!query || normalize(e.name).includes(query))
    && (!state.star || String(e.star)===String(state.star))
    && (state.quality == null || state.quality === '' || String(e.quality)===String(state.quality))
    && (!state.slot || e.slot===state.slot) && (!state.type || e.type===state.type)
    && (!state.protection || (state.protection==='locked' ? e.locked===true : e.locked!==true))
    && (!state.onlyAvailable || selectable(e)));
  matching.sort((a,b)=>{
    const sort=state.sort ?? 'star';
    const main=sort==='quality'?b.quality-a.quality
      : sort==='name'?collator.compare(a.name,b.name)
      : sort==='type'?collator.compare(a.typeLabel??'',b.typeLabel??'')
      : b.star-a.star;
    return main || b.star-a.star || b.quality-a.quality || collator.compare(a.name,b.name) || collator.compare(String(a.id),String(b.id));
  });
  const pages=Math.max(1,Math.ceil(matching.length/pageSize));
  const requested=Number(state.page);
  const page=Number.isFinite(requested)?Math.min(pages-1,Math.max(0,Math.floor(requested))):0;
  return {entries:matching.slice(page*pageSize,(page+1)*pageSize),total:matching.length,page,pages,start:page*pageSize};
}
export function qualityGearHeading(item) {
  if (!valid(item)) return el('span',{class:'muted'},item?'品質を確認できません':'未装備');
  return el('div',{class:'quality-gear-heading'},el('strong',{},item.name),
    el('span',{class:'quality-gear-mark'},el('span',{},'★'+item.star),el('span',{},qualityLabel(item.quality))),
    item.locked?el('span',{class:'small'},'保護中'):null);
}
const options = values => [['','すべて'],...values];
const choice = (label,key,choices,state,refresh) => el('label',{},label,el('select',{'aria-label':label,onchange:event=>{
  state[key]=event.target.value;state.page=0;refresh();
}},choices.map(([value,name])=>el('option',{value:String(value),selected:String(state[key]??'')===String(value)},name))));
function pageNav(p, state, refresh, label) {
  const goto=page=>{state.page=page;refresh();};
  return el('nav',{class:'equipment-pagination','aria-label':label},
    el('button',{type:'button',disabled:p.page===0,onclick:()=>goto(0)},'最初'),
    el('button',{type:'button',disabled:p.page===0,onclick:()=>goto(p.page-1)},'前へ'),
    el('span',{},(p.page+1)+' / '+p.pages),
    el('button',{type:'button',disabled:p.page+1===p.pages,onclick:()=>goto(p.page+1)},'次へ'),
    el('button',{type:'button',disabled:p.page+1===p.pages,onclick:()=>goto(p.pages-1)},'最後'));
}
export function qualityEquipmentView({entries,state={},mode='picker',onSelect,icon}) {
  const size=mode==='storage'?INVENTORY_PAGE_SIZE:QUALITY_PAGE_SIZE;
  const root=el('section',{'aria-label':mode==='storage'?'品質別所持品':'品質別装備候補'});
  const controls=el('div',{class:'equipment-filters'});
  const list=el('div',{class:'quality-results'});
  const known=entries.filter(valid);
  const slots=[...new Map(known.map(e=>[e.slot,e.slotLabel??e.slot])).entries()].filter(([v])=>v);
  const types=()=>[...new Map(known.filter(e=>!state.slot||e.slot===state.slot)
    .filter(e=>e.type).map(e=>[e.type,e.typeLabel??e.type])).entries()];
  if(state.slot&&!slots.some(([v])=>v===state.slot))state.slot='';
  if(state.type&&!types().some(([v])=>v===state.type))state.type='';
  if(state.selected!=null&&!known.some(e=>e.id===state.selected))delete state.selected;
  function draw() {
    const p=qualityEquipmentPage(known,state,size);state.page=p.page;
    const grid=el('div',{class:'shop-grid storage-grid equipment-items',role:'group','aria-label':'装備一覧'},
      p.entries.map(item=>el('button',{type:'button',class:'shop-slot','data-quality':item.quality,
        'aria-pressed':String(state.selected===item.id),
        onclick:()=>{state.selected=item.id;draw();list.querySelector?.('[aria-pressed="true"]')?.focus({preventScroll:true});onSelect?.(item.id);}},
        icon?.(item),qualityGearHeading(item),el('span',{class:'shop-slot-count'},item.typeLabel??''),
        item.reason?el('span',{class:'equipment-unavailable'},item.reason):null)));
    render(list,el('p',{class:'small muted','aria-live':'polite'},'全'+known.length+'件 ／ 該当'+p.total+'件'),
      p.total?pageNav(p,state,draw,'装備ページ'):null,p.total?grid:el('p',{class:'muted'},'条件に合う装備がありません。'));
  }
  function drawControls() {
    render(controls,el('label',{class:'equipment-search'},'名前検索',el('input',{type:'search','aria-label':'品質装備の名前検索',value:state.query??'',oninput:e=>{state.query=e.target.value;state.page=0;draw();}})),
      choice('装備の★','star',options(Array.from({length:12},(_,i)=>[i+1,'★'+(i+1)])),state,draw),
      choice('品質','quality',options(QUALITY_VALUES.map(n=>[n,qualityLabel(n)])),state,draw),
      choice('部位','slot',options(slots),state,()=>{state.type='';drawControls();draw();}),
      choice('種別','type',options(types()),state,draw),
      choice('保護状態','protection',options([['locked','保護中'],['unlocked','未保護']]),state,draw),
      choice('並べ替え','sort',[['star','★順'],['quality','品質順'],['name','名前順'],['type','種類順']],state,draw),
      mode==='picker'?el('label',{class:'equipment-unavailable-toggle'},el('input',{type:'checkbox',checked:!!state.onlyAvailable,onchange:e=>{state.onlyAvailable=e.target.checked;state.page=0;draw();}}),'装備できる候補だけ'):null,
      el('button',{type:'button',class:'equipment-reset',onclick:()=>{
        for(const key of ['query','star','quality','slot','type','protection','onlyAvailable','selected'])delete state[key];state.page=0;drawControls();draw();
        controls.querySelector?.('.equipment-reset')?.focus({preventScroll:true});
      }},'絞り込み解除'));
  }
  state.sort??='star';
  drawControls();draw();render(root,controls,list);return root;
}

// rows は能力の最終表示値と差分をエンジン側で作る。重量/速度を品質の値から推測しない。
export function qualityComparisonView({current,candidate,rows=[],returns=[],reason='',readOnly=false,onConfirm}) {
  const permitted=valid(candidate)&&selectable(candidate)&&!reason&&!readOnly&&typeof onConfirm==='function';
  const error=el('p',{class:'error',role:'alert'});
  return el('section',{class:'panel','aria-label':'品質別装備比較'},
    el('h2',{},'装備比較'),el('div',{class:'quality-comparison-head'},el('div',{},el('h3',{},'装備中'),qualityGearHeading(current)),
      el('div',{},el('h3',{},'候補'),qualityGearHeading(candidate))),
    rows.length?el('table',{class:'equipment-compare-table'},
      el('thead',{},el('tr',{},['能力','装備中','候補'].map(t=>el('th',{scope:'col'},t)))),
      el('tbody',{},rows.map(r=>el('tr',{},el('th',{scope:'row'},r.label),
        el('td',{},r.from??'—'),el('td',{class:r.tone==='gain'||r.tone==='loss'?r.tone:''},r.to??'—',
        r.delta?el('small',{class:'equipment-delta'},r.delta):null))))):el('p',{class:'muted'},'比較できる能力値がありません。'),
    returns.length?el('section',{class:'equipment-warning'},el('strong',{},'交換時に所持品へ戻る魔石'),
      el('ul',{},returns.map(s=>el('li',{},s.name)))):null,
    reason||candidate?.reason?el('p',{class:'error'},reason||candidate.reason):null,
    readOnly?el('p',{class:'muted'},'現在は装備を変更できません。'):null,error,
    el('button',{type:'button',class:'primary',disabled:!permitted,onclick:()=>{
      if(!permitted)return;
      try{onConfirm(candidate.id);}catch(e){error.textContent=e.message;}
    }},'この装備に替える'));
}

// 装着可否・容量・排他グループ等は確定エンジンの判定を渡す。UIは保存しない。
export function magicStoneEquipmentView({members,memberId,stones,capacity,used,state={},readOnly=false,onMember,onEquip,onRemove,icon}) {
  const root=el('section',{class:'magic-loadout-view','aria-label':'仲間の魔石'});
  const selected=members.find(m=>m.id===memberId);
  if(!selected)return el('p',{class:'muted'},'仲間を選択してください。');
  const equipped=stones.filter(s=>s.equipped===true);
  const stock=stones.filter(s=>!s.equipped&&s.owned>0);
  const validCapacity=Number.isInteger(capacity)&&capacity>=2&&capacity<=4&&Number.isInteger(used)&&used>=0&&used<=capacity;
  const controls=el('div',{class:'equipment-filters'}), list=el('div',{'aria-label':'所持魔石'});
  const error=el('p',{class:'error',role:'alert'});
  const row=(s,active)=>{
    const permitted=validCapacity&&!readOnly&&(active?typeof onRemove==='function':
      selectable(s)&&Number.isInteger(s.cost)&&s.cost>=1&&s.cost<=3&&used+s.cost<=capacity&&typeof onEquip==='function');
    const reason=readOnly?'現在は変更できません。':s.reason||(!active&&validCapacity&&used+s.cost>capacity?'容量不足':'');
    return el('article',{class:'panel magic-stone-row'},
      el('div',{},el('div',{class:'gear-with-icon'},icon?.(s),el('strong',{},s.name)),el('p',{class:'small muted'},s.rankLabel+' ／ '+s.groupLabel+' ／ 容量 '+s.cost),
        el('p',{class:'small'},s.effect??''),!active?el('p',{class:'small'},'所持 '+s.owned):null,
        reason?el('p',{class:'small error'},reason):null),
      el('button',{type:'button',disabled:!permitted,onclick:()=>{
        if(!permitted)return;try{(active?onRemove:onEquip)(memberId,s.id);}catch(e){error.textContent=e.message;}
      }},active?'外す':'装着'));
  };
  function draw(){
    const query=normalize(state.query);
    const matching=stock.filter(s=>(!query||normalize(s.name).includes(query))
      && (!state.rank||state.rank===s.rank) && (!state.group||state.group===s.group)
      && (!state.category||state.category===s.category) && (!state.onlyAvailable||(validCapacity&&selectable(s)&&used+s.cost<=capacity)));
    matching.sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(String(a.id),String(b.id)));
    const pages=Math.max(1,Math.ceil(matching.length/QUALITY_PAGE_SIZE));
    const requested=Number(state.page);
    const page=Number.isFinite(requested)?Math.max(0,Math.min(pages-1,Math.floor(requested))):0;
    state.page=page;
    render(list,el('p',{class:'muted small','aria-live':'polite'},'該当'+matching.length+'件'),
      matching.length?pageNav({page,pages},state,draw,'魔石ページ'):null,
      matching.slice(page*QUALITY_PAGE_SIZE,(page+1)*QUALITY_PAGE_SIZE).map(s=>row(s,false)),
      matching.length?null:el('p',{class:'muted'},'条件に合う魔石がありません。'));
  }
  const choices=key=>options([...new Map(stones.map(s=>[s[key],s[key+'Label']??s[key]])).entries()].filter(([v])=>v!=null));
  for(const key of ['rank','group','category']) if(state[key]&&!choices(key).some(([v])=>v===state[key]))state[key]='';
  render(controls,el('label',{class:'equipment-search'},'名前検索',el('input',{type:'search','aria-label':'魔石の名前検索',value:state.query??'',
      oninput:e=>{state.query=e.target.value;state.page=0;draw();}})),
    choice('等級','rank',choices('rank'),state,draw),choice('武器系統','group',choices('group'),state,draw),
    choice('効果分類','category',choices('category'),state,draw),
    el('label',{class:'equipment-unavailable-toggle'},el('input',{type:'checkbox',checked:!!state.onlyAvailable,onchange:e=>{state.onlyAvailable=e.target.checked;state.page=0;draw();}}),'装着できる魔石だけ'));
  draw();
  render(root,el('div',{class:'party-member-switch',role:'group','aria-label':'仲間を選択'},members.map(m=>
    el('button',{type:'button','aria-pressed':String(m.id===memberId),onclick:()=>onMember?.(m.id)},m.avatar?el('img',{class:'equipment-icon',src:m.avatar,alt:''}):null,el('span',{},m.name)))),
    el('section',{class:'panel'},el('h2',{},selected.name+'の魔石'),el('p',{},'主武器：'+selected.weaponGroupLabel),
      validCapacity?el('p',{class:'quality-capacity',role:'status','aria-label':'使用容量 '+used+' / '+capacity},
        el('strong',{},used+' / '+capacity),Array.from({length:capacity},(_,i)=>el('span',{class:i<used?'used':'','aria-hidden':'true'},i<used?'■':'□'))):el('p',{class:'error'},'装着容量を確認できません。'),
      el('h3',{},'装着中'),equipped.length?equipped.map(s=>row(s,true)):el('p',{class:'muted'},'未装着')),
    el('h2',{},'所持魔石'),controls,list,error);
  return root;
}

// 所持品タブの独立集計。空在庫は表示しない。装着個体と未装着在庫の数は呼び出し元が区別する。
export function magicStoneInventoryView({stones,state={},icon}) {
  const stock=stones.filter(s=>s.owned>0||s.equippedCount>0);
  const root=el('section',{'aria-label':'所持品の魔石'});
  const controls=el('div',{class:'equipment-filters'}),list=el('div');
  const choices=key=>options([...new Map(stock.map(s=>[s[key],s[key+'Label']??s[key]])).entries()].filter(([v])=>v!=null));
  for(const key of ['rank','group','category'])if(state[key]&&!choices(key).some(([v])=>v===state[key]))state[key]='';
  function draw(){
    const query=normalize(state.query);
    const matching=stock.filter(s=>(!query||normalize(s.name).includes(query))
      && (!state.rank||state.rank===s.rank)&&(!state.group||state.group===s.group)&&(!state.category||state.category===s.category));
    matching.sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(String(a.id),String(b.id)));
    const pages=Math.max(1,Math.ceil(matching.length/INVENTORY_PAGE_SIZE)),requested=Number(state.page);
    const page=Number.isFinite(requested)?Math.max(0,Math.min(pages-1,Math.floor(requested))):0;state.page=page;
    render(list,el('p',{class:'muted small','aria-live':'polite'},'全'+stock.length+'種類 ／ 該当'+matching.length+'種類'),
      matching.length?pageNav({page,pages},state,draw,'所持魔石ページ'):null,
      matching.slice(page*INVENTORY_PAGE_SIZE,(page+1)*INVENTORY_PAGE_SIZE).map(s=>el('article',{class:'panel'},
        el('div',{class:'gear-with-icon'},icon?.(s),el('strong',{},s.name)),
        el('p',{class:'small'},s.effect??''),
        el('p',{class:'small muted'},'所持 '+(s.owned??0)+'個 ／ 装着中 '+(s.equippedCount??0)+'個'))),
      matching.length?null:el('p',{class:'muted'},'条件に合う魔石がありません。'));
  }
  render(controls,el('label',{class:'equipment-search'},'名前検索',el('input',{type:'search','aria-label':'所持魔石の名前検索',value:state.query??'',oninput:e=>{state.query=e.target.value;state.page=0;draw();}})),
      choice('等級','rank',choices('rank'),state,draw),choice('武器系統','group',choices('group'),state,draw),
      choice('効果分類','category',choices('category'),state,draw));
  draw();render(root,controls,list);return root;
}
