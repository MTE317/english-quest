"""Apply the reviewed STEP7 curves after deriving V6 weapons from the A2 baseline."""
from copy import deepcopy

EVEN = (2, 4, 6, 8, 10, 12)
ODD = (3, 5, 7, 9, 11, 12)
# source, stars, weight, DEF %, RES %, speed %, evasion points, purpose
ARMOR = {
    'ward_hood': ('light_head', (1, *ODD), 2, 80, 122, 0, 0, '回避と速度を手放して魔防を伸ばす'),
    'barrier_helm': ('medium_head', EVEN, 3, 110, 126, -2, 0, '重量を追加し中装で魔法に備える'),
    'padded_coat': ('light_body', (1, *ODD), 3, 150, 90, 0, 1, '魔防と回避を下げ軽装の物防を補う'),
    'hybrid_mail': ('heavy_body', ODD, 6, 84, 142, -4, 0, '物防を減らして魔防を補う'),
    'swift_glove': ('light_arm', EVEN, 1, 75, 85, 5, 0, '防御と回避を下げて速度を確保'),
    'reinforced_bracer': ('medium_arm', ODD, 3, 130, 78, -1, 0, '重量と魔防を犠牲に物防を確保'),
}
MP = {5: 40, 6: 48, 7: 56, 8: 65, 9: 74, 10: 84, 11: 96, 12: 106}


def scale(value, pct):
    return (value * pct + 50) // 100


def adjust(row):
    series, star, fixed, values = (row[k] for k in ('series', 'star', 'fixed', 'qualityBase'))
    base = series.removeprefix('resist_')
    el = fixed['element_resist_pp']
    if row['category'] == 'armor':
        if series.endswith(('_head', '_body', '_arm')):
            i = ('head', 'body', 'arm').index(row['slot'])
            kind = row['subtype']
            if kind == 'light':
                fixed.update(spd_pct=(1, 2, 2)[i], eva_pp=(1, 3, 1)[i])
            else:
                if kind == 'heavy':
                    fixed['spd_pct'] = (-3, -5, -2)[i]
                for val in values:
                    val['def'] += ((1, 4, 2) if kind == 'heavy' else (0, 2, 1))[i]
        if series == 'resist_heavy_arm':
            el['slash'] = star + 10
    elif row['category'] == 'shield':
        if base == 'shield':
            fixed['spd_pct'] = -4
        elif base == 'magic_shield':
            fixed['spd_pct'] = -6
        for val in values:
            if base == 'shield':
                val['def'] += 2
                val['res'] = scale(val['res'], 110)
            elif base == 'great_shield':
                val['def'] += 4
            elif base == 'magic_shield':
                val['res'] += 1
    elif fixed['kind'] == 'cloak_single' and star >= 11:
        fixed['element_resist_pp'] = {k: star + 26 if v > 0 else -19 for k, v in el.items()}
    elif row['category'] == 'accessory':
        if 'slash' in el:
            el['slash'] = 5 + star // 2
        if series == 'acc_special_regen':
            fixed['special']['end_round_hp_pct'] = dict(zip((4, 6, 8, 10, 12), (2, 2, 3, 3, 4)))[star]
        for q, val in enumerate(values):
            if series == 'acc_stat_luk':
                val['luk'] *= 2
            elif series == 'acc_stat_mp' and 5 <= star < 12:
                val['mp'] = MP[star] + ((MP[star+1] - MP[star]) * q + 1) // 3
            elif series in ('acc_stat_mp', 'acc_trade_mp') and star >= 5:
                val['mp'] = scale(val['mp'], (96, 92, 88, 84, 80, 76, 73, 70)[star-5])


def apply_defense(rows):
    sources = {}
    for row in rows:
        if row['category'] != 'weapon':
            adjust(row)
            sources[row['series'], row['star']] = row

    def variant(key, template, star):
        row = deepcopy(sources[template, star])
        model_id = f'{key}_s{star}'
        row.update(id=model_id, series=key, legacySourceId=model_id)
        rows.append(row)
        return row

    for key, (template, stars, weight, defense, resist, speed, eva, info) in ARMOR.items():
        for star in stars:
            row = variant(key, template, star)
            row['fixed'].update(kind='armor_variant', weight=weight, eva_pp=eva, tradeoff=info,
                                spd_pct=6 if key == 'swift_glove' and star >= 8 else speed)
            for val in row['qualityBase']:
                val['def'] = scale(val['def'], defense)
                val['res'] = scale(val['res'], resist)

    for key, stars, bonuses, magic_def, info in [
        ('cloak_fast', EVEN, (4, 5, 6, 7, 9, 10), (6, 11, 15, 20, 25, 29), '先手を狙う。属性・状態異常耐性なし'),
        ('cloak_dodge', ODD, (3, 4, 5, 6, 7, 8), (6, 9, 12, 15, 18, 21), '回避に特化。低魔防で属性・状態異常耐性なし'),
    ]:
        for star, bonus, res in zip(stars, bonuses, magic_def):
            row = variant(key, 'cloak_travel', star)
            row['qualityBase'] = [{'res': res + q} for q in range(4)]
            row['fixed'].update(kind=key, element_resist_pp={}, tradeoff=info,
                                spd_pct=bonus if key == 'cloak_fast' else 0,
                                eva_pp=bonus if key == 'cloak_dodge' else 0)

    for star in ODD:
        row = variant('acc_trade_dex', 'acc_stat_dex', star)
        row['qualityBase'] = [{'dex': scale(v['dex'], 160)} for v in row['qualityBase']]
        penalty = sources['acc_trade_mag', star]['fixed']['stat_penalty_pct']['res']
        row['fixed'].update(kind='acc_trade', stat_penalty_pct={'def': penalty}, tradeoff='標準DEX×1.60・物防低下')
