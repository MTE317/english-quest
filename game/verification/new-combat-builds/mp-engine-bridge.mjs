import { bindBattleMpBudget, createBattleMpBudget } from '../../js/battle-mp-budget.js';
export const loadMpBudgetEngine=()=>import('../../js/battle.js');

export function createEngineMpBudget(maxima,{ratio}) {
  if (!Array.isArray(maxima) || !maxima.every(n=>Number.isSafeInteger(n)&&n>=0) ||
      !Number.isFinite(ratio) || ratio<0 || ratio>1)
    throw new RangeError('invalid verification ratio or party MP');
  const ledger=createBattleMpBudget(Math.floor(maxima.reduce((a,b)=>a+b,0)*ratio));
  const events=[];
  let sequence=0;
  return {
    get initial(){return ledger.initial;},
    get remaining(){return ledger.initial-ledger.spent;},
    get events(){return events.map(e=>({...e}));},
    attach(battle){
      const battleNumber=sequence+1;
      let event=0;
      bindBattleMpBudget(battle,ledger,{onDelivery:e=>events.push({eventId:`${battleNumber}:${++event}`,...e})});
      sequence=battleNumber;
    }
  };
}
