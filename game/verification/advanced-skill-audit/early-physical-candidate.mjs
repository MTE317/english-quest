// Number candidates. Empty-activation guards need a shared menu/execute change;
// they cannot be injected through this pure skill data fixture.
export const changes = {
  berserker_A09: {
    base_mp:9,
    effect_merge:{},
    reason:'範囲掃討より単体への打数が売り。同額の怒気放出との差をつけ、MP12→9。',
  },
  samurai_A07:{
    base_mp:3,
    effects_by_level:[.30,.38,.46,.54,.62].map(rate=>({
      rules:{next_damage:{rate}},
      description:`次に自分が使う通常アクティブ武器技1回の直接ダメージを${Math.round(rate*100)}%強化する。次の2行動終了までに使わなければ失効。複数打撃・複数対象でも一行動だけを強化し、同じ踏み込みを重ねて倍率を積まない。奥義・通常攻撃・反撃は対象外。`,
    })),
    reason:'一手準備に見合う一点集中の見返りを強化。MP6→3、20〜40%→30〜62%。',
  },
};
