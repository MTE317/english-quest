// Shared delivery rules. The caller must opt in and persist one ledger for an expedition;
// no default allowance, progression rule, save migration, or public activation is defined here.
const attached = new WeakMap();
const integer = n => Number.isSafeInteger(n) && n >= 0;
const exhausted = '遠征中のMP生成枠を使い切った';

export function createBattleMpBudget(initial) {
  if (!integer(initial)) throw new RangeError('invalid MP generation allowance');
  return { version: 1, initial, spent: 0, closed: false };
}

function validate(ledger) {
  if (!ledger || ledger.version !== 1 || !integer(ledger.initial) ||
      !integer(ledger.spent) || ledger.spent > ledger.initial || typeof ledger.closed !== 'boolean')
    throw new TypeError('invalid MP generation ledger');
  return ledger;
}

export function bindBattleMpBudget(battle, ledger, { onDelivery } = {}) {
  validate(ledger);
  if (ledger.closed || attached.has(battle)) throw new Error('closed ledger or already attached battle');
  if (onDelivery!=null && typeof onDelivery!=="function") throw new TypeError("invalid MP observer");
  attached.set(battle,{ledger,onDelivery});
}

export function closeBattleMpBudget(ledger) {
  validate(ledger).closed=true;
}

export function battleMpBudgetActive(battle) {
  return attached.has(battle);
}

// Only skills whose entire useful effect is MP generation use this preflight.
export function generationBudgetBlock(battle) {
  const ledger=attached.get(battle)?.ledger;
  return ledger && (validate(ledger).closed || ledger.spent===ledger.initial) ? exhausted : '';
}

// Returns actual received MP; before request, skill-specific grants and their own costs
// must have been computed. Transfers debit only the recipient's actual receipt.
export function deliverBattleMp(battle, {kind,recipient,maximum,request,donor}) {
  if (!['generation','transfer','normal-exempt'].includes(kind))
    throw new TypeError('unknown MP delivery kind');
  if(kind==='transfer' && (!donor || recipient===donor))
    throw new TypeError('transfer requires a separate donor');
  const deficit=Math.max(0,maximum-recipient.mp);
  const {ledger,onDelivery}=attached.get(battle)??{};
  if (ledger && ![maximum,recipient.mp,request,...(donor?[donor.mp]:[])].every(integer))
    throw new RangeError('invalid MP settlement amount');
  const limit=kind==='generation' && ledger
    ? (validate(ledger).closed ? 0 : ledger.initial-ledger.spent)
    : kind==='transfer' ? donor.mp : Infinity;
  const amount=Math.min(deficit,request,limit);
  if (kind==='transfer') donor.mp-=amount;
  if (kind==='generation' && ledger) ledger.spent+=amount;
  // Keep the current clamping of recipient MP, including pre-existing over-cap fixtures.
  recipient.mp=Math.min(maximum,recipient.mp+amount);
  onDelivery?.({kind,request,delivered:amount,debit:kind==='transfer'?amount:0,
    charged:kind==='generation'?amount:0,remaining:ledger.initial-ledger.spent});
  return amount;
}
