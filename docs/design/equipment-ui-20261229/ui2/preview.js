// #957の設計JSONだけを使う独立UI。A-2の844銘柄・品質の正式数値はまだ接続しない。
import { el,render } from '../../../../game/js/dom.js';
import { qualityEquipmentView,qualityComparisonView,magicStoneEquipmentView,magicStoneInventoryView } from './equipment-quality-view.mjs';
import {stoneItems,capacityAt,stoneEquipReason,incompatibleStones} from '../ui7/stone-display-contract.mjs';
const view=document.querySelector('#view');
const message=document.querySelector('#message');
const say=text=>{message.textContent=text;};
try {
  const spec=await fetch('../../equipment-magic-stones-20261229/magic-stone-candidate.json').then(r=>{
    if(!r.ok)throw new Error('設計データを読み込めません。');return r.json();
  });
  const groupNames={...Object.fromEntries(Object.entries(spec.group_map).map(([id,g])=>[id,g.name])),all:'共通'};
  const stones=stoneItems(spec).map(s=>({...s,effect:s.description}));
  const species=new Set(stones.map(s=>s.species).filter(Boolean));
  const members=[
    {id:'a',name:'せんし',group:'blade'},{id:'b',name:'騎士',group:'blade'},{id:'c',name:'盗賊',group:'blade'},
    {id:'d',name:'僧侶',group:'focus'},{id:'e',name:'吟遊詩人',group:'focus'},{id:'f',name:'魔術師',group:'focus'},
  ].map((m,i)=>({...m,weaponGroupLabel:groupNames[m.group],avatar:'../../../../game/assets/jobs/'+['warrior','knight','thief','white_mage','bard','black_mage'][i]+'.png'}));
  // 表示・比較のための仮データ。A-2の候補数値は重複管理しない。
  const weaponNames=['剣','大剣','刀','短剣','斧','鎚','槍','弓','杖','魔導書'];
  const groups=['blade','blade','blade','blade','assault','assault','reach','ranged','focus','focus'];
  const gear=weaponNames.flatMap((name,i)=>[0,1,2,3].map(quality=>({
    id:'sample-'+i+'-'+quality,name:'試作 '+name,star:i%2?6:5,quality,slot:'weapon',slotLabel:'武器',type:name,typeLabel:name,iconKey:['sword','greatsword','katana','dagger','axe','hammer','spear','bow','staff','tome'][i],
    group:groups[i],locked:i===0&&quality===3,available:true,reason:'',
    power:[208,229,251,272][quality]+(i%2?71:0), weight:i%3+2,
  })));
  const slots=Object.fromEntries(members.map(m=>[m.id,[]]));const equippedGear=Object.fromEntries(members.map(m=>[m.id,null]));
  // Six actual mock weapon instances; a barehanded fixture has null mainGroup.
  [gear[0],gear[4],gear[8],gear[32],gear[33],gear[36]].forEach((g,i)=>{equippedGear[members[i].id]=g;});
  const stock=Object.fromEntries(stones.map(s=>[s.id,1])); // all 693 in stock, purely a UI load fixture
  let memberId='a',mode='gear',progress=5,storageTab='gear';
  const states={gear:{},storage:{},stones:{},stoneStock:{}};
  const stoneIcon=()=>el('span',{class:'quality-stone-placeholder','aria-hidden':'true'});
  const gearIcon=item=>el('img',{src:'../../../../game/art/weapons/'+item.iconKey+'.png',alt:'',class:'equipment-icon'});
  const cap=()=>capacityAt(spec,progress);
  const readOnly=()=>document.querySelector('#expedition').checked;
  const knownSpecies=()=>document.querySelector('#species').checked?species:new Set();
  const who=()=>members.find(m=>m.id===memberId);
  const equipped=()=>slots[memberId].map(id=>stones.find(s=>s.id===id));
  const used=()=>equipped().reduce((n,s)=>n+s.cost,0);
  const reason=s=>stoneEquipReason(s,{spec,progress,knownSpecies:knownSpecies(),mainGroup:who().group,active:equipped(),owned:stock[s.id],readOnly:readOnly()});
  const memberButtons=()=>el('div',{class:'party-member-switch',role:'group','aria-label':'仲間'},members.map(m=>el('button',{
    type:'button','aria-pressed':String(m.id===memberId),onclick:()=>{memberId=m.id;draw();}},el('img',{src:m.avatar,alt:'',class:'equipment-icon'}),el('span',{},m.name))));
  function drawGear(){
    const entries=gear.filter(g=>!Object.values(equippedGear).includes(g));
    const selected=entries.find(g=>g.id===states[mode].selected);
    const current=equippedGear[memberId];const compare=el('div');
    const compareWith=candidate=>{
      if(!candidate)return render(compare);
      if(mode==='storage')return render(compare, el('section',{class:'panel'},el('h2',{},candidate.name+' ★'+candidate.star+' +'+candidate.quality),
        el('p',{},'武器威力 '+candidate.power+' ／ 重量 '+candidate.weight),
        el('button',{type:'button',disabled:readOnly(),onclick:()=>{if(readOnly())return;candidate.locked=!candidate.locked;draw();}},candidate.locked?'保護を解除する':'売却・分解から保護する')));
      const returns=incompatibleStones(equipped(),candidate.group);
      const delta=(a,b)=>a==null?'':b-a===0?'変化なし':(b-a>0?'+':'')+(b-a);
      render(compare,qualityComparisonView({current,candidate,rows:[
        {label:'武器威力（仮）',from:current?.power,to:candidate.power,delta:delta(current?.power,candidate.power),tone:current&&candidate.power>current.power?'gain':current&&candidate.power<current.power?'loss':''},
        {label:'重量（仮）',from:current?.weight,to:candidate.weight,delta:delta(current?.weight,candidate.weight)},
      ],returns,readOnly:readOnly(),onConfirm:id=>{
        if(readOnly())return;
        const item=entries.find(g=>g.id===id);if(!item)return;
        slots[memberId]=slots[memberId].filter(id=>{if(returns.some(s=>s.id===id)){stock[id]++;return false;}return true;});
        equippedGear[memberId]=item;who().group=item.group;who().weaponGroupLabel=groupNames[item.group];
        say('試作内で装備を変更しました。');draw();
      }}));
    };
    const list=qualityEquipmentView({entries,state:states[mode],mode:mode==='storage'?'storage':'picker',
      icon:gearIcon,onSelect:id=>{compareWith(entries.find(g=>g.id===id));compare.scrollIntoView?.({block:'nearest'});}});compareWith(selected);
    return [mode==='gear'?memberButtons():null,list,compare];
  }
  function draw(){
    document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('on',b.dataset.view===mode);b.setAttribute('aria-pressed',String(b.dataset.view===mode));});
    if(mode==='storage'){
      const tabs=el('div',{class:'seg',role:'group','aria-label':'所持品の種類'},[['gear','装備'],['stones','魔石']].map(([id,label])=>
        el('button',{type:'button',class:storageTab===id?'on':'','aria-pressed':String(storageTab===id),onclick:()=>{storageTab=id;draw();}},label)));
      if(storageTab==='stones')return render(view,tabs,magicStoneInventoryView({stones:stones.map(s=>({...s,owned:stock[s.id],
        equippedCount:Object.values(slots).filter(list=>list.includes(s.id)).length})),state:states.stoneStock,icon:stoneIcon}));
      return render(view,tabs,...drawGear());
    }
    if(mode!=='stones')return render(view,...drawGear());
    const active=equipped().map(s=>({...s,equipped:true}));
    const items=stones.filter(s=>stock[s.id]>0).map(s=>({...s,owned:stock[s.id],available:!reason(s),reason:reason(s)}));
    render(view,magicStoneEquipmentView({members,memberId,stones:[...active,...items],capacity:cap(),used:used(),state:states.stones,icon:stoneIcon,readOnly:readOnly(),
      onMember:id=>{memberId=id;draw();},
      onEquip:(target,id)=>{const s=stones.find(s=>s.id===id);if(target!==memberId||!s||reason(s))return;stock[id]--;slots[memberId].push(id);say('試作内で魔石を装着しました。');draw();},
      onRemove:(target,id)=>{if(readOnly()||target!==memberId||!slots[memberId].includes(id))return;slots[memberId]=slots[memberId].filter(x=>x!==id);stock[id]++;say('試作内で魔石を外しました。');draw();}
    }));
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.view;say('');draw();}));
  for(const id of ['species','expedition'])document.querySelector('#'+id).addEventListener('change',()=>{
    document.querySelector('#progress').disabled=readOnly();
    document.querySelector('#species').disabled=readOnly();
    if(!readOnly()&&!document.querySelector('#species').checked){
      for(const m of members)slots[m.id]=slots[m.id].filter(id=>{
        if(!stones.find(s=>s.id===id).species)return true;stock[id]++;return false;
      });
    }
    draw();
  });
  document.querySelector('#progress').addEventListener('change',e=>{
    if(readOnly())return;
    progress=Number(e.target.value);
    for(const m of members){
      let total=0;
      slots[m.id]=slots[m.id].filter(id=>{const s=stones.find(x=>x.id===id);if(s.minStar>progress||total+s.cost>cap()){stock[id]++;return false;}total+=s.cost;return true;});
    }
    draw();
  });
  draw();
} catch(error) {render(view,el('p',{class:'error'},error.message));}
