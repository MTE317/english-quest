// 賞金首単戦の粗い健全性確認。到達・装備更新・周回・消耗品運用を評価する試験ではない。
import { fight, loadData, rngFor } from '../../../sim/balance.mjs';
import { floorRow, makeWorldBountyOffer } from '../../js/encounter.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp } from '../../js/character.js';
import { learnBlock, learnSkill, equipBlock, equipSkill } from '../../js/growth.js';
import { worldNode } from '../../js/world-journey.js';

const data=loadData({worldLayout:'map2'});
const sample=8;
const accuracy=.8;
const cases=[
  ['05',[7,10]], ['09',[8,11]], ['17',[9,11]], ['11',[12,15]], ['18',[18,23]],
];
const actions={
  warrior:['A01','A03','A04','A09'], knight:['A03','A02','A06','A01'],
  white_mage:['A01','A07','A03','A02'], thief:['A01','A04','A07','A03'],
  hunter:['A01','A03','A05','A06'], black_mage:['A03','A01','A02','A06'],
};
function party(level){
  const result=createNewGame(data,defaultPartySpecs(data));
  for(const member of result.party){
    member.lv=level;
    member.ap=80; // 固定AP予算。実際の到達時のAPを表す数字ではない。
    for(const suffix of actions[member.job]){
      const id=`${member.job}_${suffix}`;
      const skill=data.skills.get(id);
      if(learnBlock(data,member,skill)) continue;
      learnSkill(data,member,id);
      if(!equipBlock(data,member,skill)) equipSkill(data,member,id);
    }
    member.hp=maxHp(data,member);
    member.mp=maxMp(data,member);
  }
  return result;
}
for(const [key,levels] of cases){
  const node=worldNode(data,key), option=node.bounties[0];
  const row=floorRow(data,node.id,option.floors[0]);
  for(const level of levels){
    const outcomes=[];
    for(let i=1;i<=sample;i++){
      const seed=(Math.imul(i,2654435761)+Number(key))>>>0;
      const rng=rngFor(seed); let first=true;
      const offer=makeWorldBountyOffer(data,node.id,row,option,'spring',()=>{
        if(!first) return rng();
        first=false;
        return i%2===0 ? .90 : .05; // 単独／御供を同数比較。実際の出現確率ではない。
      });
      const game=party(level);
      const {win,questions}=fight(data,game,offer.enemies,seed,accuracy,true);
      outcomes.push({win,questions,escorts:offer.escortCount,dead:game.party.filter(m=>m.hp<=0).length});
    }
    const success=outcomes.filter(o=>o.win);
    console.log(JSON.stringify({key,id:option.id,level,accuracy,sample,won:success.length,
      winsQuestions:success.length ? +(success.reduce((sum,o)=>sum+o.questions,0)/success.length).toFixed(1):null,
      winsDead:success.length ? +(success.reduce((sum,o)=>sum+o.dead,0)/success.length).toFixed(2):null,
      samplesWithEscorts:outcomes.filter(o=>o.escorts>0).length}));
  }
}
