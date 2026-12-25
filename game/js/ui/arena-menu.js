import {el} from '../dom.js?v=skill-growth-2';
import {sectionTabs} from './section-tabs.js?v=facility-tabs-1';
import {JOB_ARENA_TIERS,arenaCleared,arenaCanChallenge} from '../arena-jobs.js?v=champion-arena-1';
import {CHAMPION_TIERS,championCleared,championCanChallenge} from '../arena-champions.js?v=champion-arena-1';

export function arenaMenu({data,game,active='jobs',disabled=false,onSelect,onStart}){
  const champion=active==='champion',tiers=champion?CHAMPION_TIERS:JOB_ARENA_TIERS;
  const cleared=t=>champion?championCleared(game,t.id):arenaCleared(game,t.id);
  const available=t=>champion?championCanChallenge(data,game,t.id):arenaCanChallenge(game,t.id);
  const count=tiers.filter(cleared).length;
  return el('div',{class:'arena-menu'},
    sectionTabs({id:'arena-tab',label:'闘技場のメニュー',tabs:[['jobs','ジョブ解放'],['champion','覇者への挑戦']],active,panelId:'arena-panel',onSelect}),
    el('section',{id:'arena-panel',role:'tabpanel','aria-labelledby':'arena-tab-'+active,class:'arena-panel'},
      el('div',{class:'arena-summary'},
        el('div',{class:'arena-heading'},el('h2',{},champion?'覇者への挑戦':'ジョブ解放戦'),
          el('strong',{class:'arena-count'},count+' / '+tiers.length)),
        el('progress',{max:tiers.length,value:count,'aria-label':'制覇状況'}),
        el('p',{class:'muted small'},champion?'地域ボスを倒すと、その★の最終試練が解放されます。初回のみ報酬あり。':'前の階級を制覇すると次の階級が解放されます。初回勝利で新たなジョブを解放。'),
        el('p',{class:'muted small arena-free'},'挑戦無料・敗北時は挑戦前の状態に復元')),
      el('div',{class:'arena-list'},tiers.map(tier=>{
        const done=cleared(tier),locked=!available(tier);
        const status=done?'制覇済み':locked?'未解放':'挑戦可能';
        return el('section',{class:'arena-tier'+(done?' is-cleared':locked?' is-locked':'')},
          el('div',{class:'arena-tier-badge','aria-hidden':'true'},'★',el('strong',{},tier.rank)),
          el('div',{class:'arena-tier-body'},el('div',{class:'arena-tier-title'},el('h3',{},tier.name),
            el('span',{class:'arena-state'},status)),
            el('p',{class:'small muted'},locked?(champion?'該当★の地域ボス討伐で解放':'前階級のクリアが必要'):'推奨Lv '+tier.recommendedLevel),
            champion?null:el('details',{class:'small'},el('summary',{},done?'解放済みジョブ':'初回報酬：'+tier.jobs.length+'職'),
              el('p',{},tier.jobs.map(id=>data.jobsById.get(id).name).join('・')))),
          el('button',{type:'button',class:done?'':'primary',disabled:locked||disabled,
            onclick:()=>onStart(tier)},locked?'未解放':done?'再挑戦':'挑戦する'));
      }))));
}
