import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { loadSettings, saveSettings } from '../storage.js?v=learning-variety-1';
import { CARRY_CATEGORIES, CARRY_TOTAL, carryCategory, carrySummary, prepareCarrySelection, validateCarrySelection } from '../item-carry.js?v=item-carry-2';
import { loadCarryFavorites, saveCarryFavorite, restoreCarryFavorite } from '../item-carry-favorites.js?v=carry-favorites-1';
import { button, note, openSheet } from './expedition-ui.js?v=level-relative-playtest-5-star1-1';
import { itemIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';
import { sortItemShopStock } from './item-shop-order.js';

function remember(mode, selection) {
  const settings=loadSettings();
  saveSettings({...settings,itemCarryPresets:{...settings.itemCarryPresets,[mode]:{...selection}}});
}

export function remainingCarryPanel(data,game,mode='dungeon') {
  const {counts,total}=carrySummary(data,game.items,mode);
  return el('div',{class:'carry-remaining','aria-label':'持ち込み道具の残数'},
    CARRY_CATEGORIES.map(category=>el('span',{},itemIcon(data.items.get(category.icon)??category.icon),
      el('span',{class:'carry-sr-only'},category.label),el('strong',{},counts[category.id]))),
    el('span',{class:'carry-remaining-total'},'残り '+total+'個'));
}

export function carryPreparation(data, session, mode, refresh) {
  const stock=session.game.items;
  const previous=loadSettings().itemCarryPresets?.[mode];
  const plan=prepareCarrySelection(data,stock,previous,mode);
  const summary=carrySummary(data,plan.selection,mode);
  const missing=Object.entries(plan.missing).map(([id,n])=>data.items.get(id).name+' ×'+n);
  const panel=el('section',{class:'ex-box item-carry-panel'},
    el('div',{class:'ex-title'},el('h3',{},uiIcon('storage'),'持ち込み道具'),
      button('変更する ›',()=>editCarry(data,session,mode,plan.selection,refresh),{class:'ex-link',disabled:session.readOnly})),
    el('div',{class:'carry-total'},el('strong',{},summary.total+' / '+CARRY_TOTAL+'個'),
      el('progress',{value:summary.total,max:CARRY_TOTAL,'aria-label':'持ち込み道具の個数'})),
    el('div',{class:'carry-category-grid'},CARRY_CATEGORIES.map(category=>{
      const icon=mode==='arena'&&category.id==='other'?'smoke_ball':category.icon;
      return el('span',{},itemIcon(data.items.get(icon)??icon),
        el('span',{},category.label),el('strong',{},summary.counts[category.id]+'個'));
    })),
    mode==='arena'?note('帰還の羽は闘技場に持ち込めません。'):null,
    missing.length?el('p',{class:'carry-missing',role:'status'},'在庫不足（自動補充できない道具）：'+missing.join('・')):null);
  return {panel,selection:plan.selection,remember:()=>{if(plan.first)remember(mode,plan.selection);}};
}

function editCarry(data,session,mode,selection,refresh) {
  if(session.run||session.readOnly)return;
  const stock=session.game.items;
  const entries=sortItemShopStock(data,[...data.items.values()].filter(item=>
    stock[item.id]>0&&carryCategory(item,mode)).map(item=>({item,price:item.price??0})));
  const previous={...selection};
  let draft={...selection},category=CARRY_CATEGORIES[0].id,saved=false,activeFavorite=null,favoriteMessage='';
  const sheet=openSheet('持ち込み道具の設定',()=>{if(saved)refresh();});
  function show(){
    const total=el('strong',{'aria-live':'polite'});
    const progress=el('progress',{max:CARRY_TOTAL,'aria-label':'持ち込み道具の個数'});
    const status=el('p',{class:'ex-note','aria-live':'polite'});
    const favoriteDetail=el('div',{class:'carry-favorite-detail',hidden:true});
    const favoriteStatus=el('p',{class:'carry-favorite-status','role':'status',hidden:true});
    const favoriteButtons=loadCarryFavorites(data).map((_,index)=>{
      const label='お気に入り'+(index+1);
      const star=el('span',{class:'carry-favorite-star','aria-hidden':'true'},'★');
      const tab=button('',()=>{
        activeFavorite=activeFavorite===index?null:index;
        favoriteMessage='';
        updateFavorites();
      },{'aria-label':label});
      tab.append(star,el('span',{},label));
      return {tab,star};
    });
    function describe(items){
      return Object.entries(items).map(([id,n])=>data.items.get(id).name+' ×'+n).join('・')||'0個';
    }
    function updateFavorites(){
      const slots=loadCarryFavorites(data);
      favoriteButtons.forEach(({tab,star},index)=>{
        const registered=slots[index]!==null;
        star.classList.toggle('registered',registered);
        tab.title=registered?'登録済み':'未登録';
        tab.setAttribute('aria-description',tab.title);
        tab.setAttribute('aria-expanded',String(activeFavorite===index));
      });
      favoriteStatus.textContent=favoriteMessage;
      favoriteStatus.hidden=!favoriteMessage;
      favoriteDetail.hidden=activeFavorite===null;
      if(activeFavorite===null){render(favoriteDetail);return;}
      const index=activeFavorite,favorite=slots[index],label='お気に入り'+(index+1);
      const registered=favorite!==null;
      const register=()=>{
        if(session.run||session.readOnly)return;
        try{
          if(!saveCarryFavorite(data,session.game.items,index,draft,mode)){
            favoriteMessage=label+'を保存できませんでした。';
            updateFavorites();
            return;
          }
          favoriteMessage=label+'を'+(registered?'上書き':'登録')+'しました。';
          activeFavorite=null;
          updateFavorites();
        }catch(error){
          favoriteMessage=error.message;
          updateFavorites();
        }
      };
      render(favoriteDetail,el('strong',{},label),
        note(registered?describe(favorite):'未登録'),
        registered?button('呼び出す',()=>{
          if(session.run||session.readOnly)return;
          const current=loadCarryFavorites(data)[index];
          if(current===null){favoriteMessage=label+'は未登録です。';updateFavorites();return;}
          const result=restoreCarryFavorite(data,session.game.items,current,mode);
          draft=result.selection;
          const notices=[];
          if(Object.keys(result.missing).length)notices.push('在庫不足：'+describe(result.missing));
          if(Object.keys(result.excluded).length)notices.push('この挑戦では持ち込めないため除外：'+describe(result.excluded));
          favoriteMessage=label+'を呼び出しました。'+(notices.length?' '+notices.join('／'):'');
          activeFavorite=null;
          update();
          updateFavorites();
        }):null,
        button(registered?'現在の設定で上書き':'現在の設定を登録',register),
        button('とじる',()=>{activeFavorite=null;updateFavorites();}));
    }
    const tabs=CARRY_CATEGORIES.map(cat=>({cat,tab:button('',()=>{category=cat.id;show();},
      {'aria-pressed':String(cat.id===category)})}));
    const rows=entries.filter(({item})=>carryCategory(item,mode)===category).map(({item})=>{
      const minus=button('−',()=>change(item.id,-1),{'aria-label':item.name+'を1個減らす'});
      const plus=button('＋',()=>change(item.id,1),{'aria-label':item.name+'を1個増やす'});
      const numeric=el('strong',{class:'carry-number','aria-label':item.name+'の持ち込み数'});
      return {item,minus,plus,numeric,row:el('div',{class:'carry-item-row'},itemIcon(item),
        el('div',{},el('strong',{},item.name),note(item.description),note('所持 '+stock[item.id]+'個')),
        el('div',{class:'carry-stepper'},minus,numeric,plus))};
    });
    function update(){
      const summary=carrySummary(data,draft,mode);
      total.textContent=summary.total+' / '+CARRY_TOTAL+'個';
      progress.value=summary.total;
      status.textContent=summary.total===CARRY_TOTAL?'持ち込み上限に達しました。':'合計'+CARRY_TOTAL+'個まで自由に選択できます。';
      for(const {cat,tab} of tabs)tab.textContent=cat.label+' '+summary.counts[cat.id]+'個';
      for(const {item,minus,plus,numeric} of rows){
        const n=draft[item.id]??0;
        numeric.textContent=String(n);
        minus.disabled=!n;
        plus.disabled=n>=stock[item.id]||summary.total>=CARRY_TOTAL;
      }
    }
    function change(id,delta){
      const next={...draft,[id]:(draft[id]??0)+delta};
      if(!next[id])delete next[id];
      draft=validateCarrySelection(data,stock,next,mode);
      update();
    }
    sheet.show([el('div',{class:'carry-total'},total,progress),
      el('div',{class:'carry-tabs',role:'group','aria-label':'道具の種類'},tabs.map(({tab})=>tab)),
      rows.length?rows.map(({row})=>row):note('この種類の道具を持っていません。'),
      status,
      el('div',{class:'carry-edit-actions'},
        button('全解除',()=>{draft={};favoriteMessage='';activeFavorite=null;update();updateFavorites();}),
        button('前回の設定',()=>{draft={...previous};favoriteMessage='';activeFavorite=null;update();updateFavorites();})),
      el('div',{class:'carry-favorites',role:'group','aria-label':'お気に入り'},favoriteButtons.map(({tab})=>tab)),
      favoriteDetail,favoriteStatus],
      [button('キャンセル',sheet.close),button('設定する',()=>{
        if(session.run||session.readOnly)return;
        remember(mode,validateCarrySelection(data,session.game.items,draft,mode));
        saved=true;sheet.close();
      },{class:'primary'})]);
    update();
    updateFavorites();
  }
  show();
}
