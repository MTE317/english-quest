export const changes = {
  dragoon_A05: {
    effect_merge:{rules:{condition_damage:[{when:'target_type',scope:'weapon',rate:.55,types:['dragon']}]}},
    effects_by_level:[15,25,35].map(ignore=>({description:`敵1体へ刺突の武器攻撃1.00倍。竜には直接武器ダメージを55%増やし、DEF無視を${ignore}ポイント加算する。竜が複数種族を兼ねても1回分。防御無視は共通上限70%。竜以外には基礎攻撃のみ。`})),
    reason:'同装備の長槍突きより低すぎた対竜専用打点を引き上げる。非竜は据え置き。',
  },
  dragoon_A06:{
    base_mp:2,
    effect_merge:{rules:{next_jump_damage:{rate:.65}},description:'次の通常跳躍槍の着地ダメージを65%強化する。次の2行動終了まで有効。跳躍準備時に予約し、着地時に1回限り発動する。奥義・即時槍技・反応には効かず、中断しても戻らない。'},
    reason:'防御を兼ねる跳躍の単発が育った段階で、3手を使って準備する意味を出す。',
  },
};
