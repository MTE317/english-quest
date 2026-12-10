import json,csv,sys
src=sys.argv[1]
d=json.load(open(src))
out='game/verification/rarity-redesign/'
with open(out+'battle-results.csv','w',newline='') as f:
 w=csv.writer(f,lineterminator='\n')
 for r in d['cases']:
  row=dict(group=r['group'],case=r['label'],site=r['s']['id'],siteStar=r['s']['star'],level=r['s']['level'],accuracy=r['accuracy'],
      gearStar=r['knobs'].get('star',0),rate=r['knobs'].get('mode','B8'),rank=r['knobs'].get('rar','common'),enh=r['knobs'].get('enh',0),
      randomAffixes=sum(s['affixSlots'] for s in r['stats']),warriorWeapon=r['stats'][0]['atk'],knightDEF=r['stats'][1]['def'],
      blackMagicAssist=r['stats'][5]['spell'],whiteMagicAssist=r['stats'][2]['spell'],trials=r['trials'],wins=r['wins'],
      timeouts=r['timeouts'],questions=r['questions'],winQuestions=r['winQuestions'],hpDamage=r['hpDamage'],
      healed=r['healed'],healingMp=r['healingMp'],ko=r['ko'])
  if r is d['cases'][0]: w.writerow(row.keys())
  w.writerow(row.values())
with open(out+'battle-healing.csv','w',newline='') as f:
 w=csv.writer(f,lineterminator='\n')
 w.writerow(['star','rarity','enh','jobBuild','weapon','spell','mnd','healed','mpCost'])
 for r in d['healing']:
  for label in ['white','blackSameStaff','blackTome']:
   h=r[label]; w.writerow([r['star'],r['rar'],r['enh'],label,h['weapon'],h['spell'],h['mnd'],h['healed'],h['cost']])
print('## 草原・井戸：戦士の剣1本だけ交換（80%）\n')
print('| 条件 | 戦士の武器威力 | 草原の勝利回答数 | グラム勝ち | グラムの勝利回答数 | グラム被ダメージ |')
print('|---|---:|---:|---:|---:|---:|')
for r in d['cases']:
 if r['accuracy']!=.8 or r['s']['id']!='map1_grassland':continue
 match=next(x for x in d['cases'] if x['accuracy']==.8 and x['label']==r['label'] and x['s']['id']=='map1_well' and x['group']=='early')
 print('| {} | {} | {} | {}/{} | {} | {} |'.format(r['label'],r['stats'][0]['atk'],r['winQuestions'],match['wins'],match['trials'],match['winQuestions'],match['hpDamage']))
print('\n## 6人一括比較（固定ボス、80%）\n')
print('セルは勝利時の平均回答数。勝率・被ダメージ・回復量・MPはCSVを参照。\n')
print('| 条件 | ★1 Lv3 | ★3 Lv19 | ★5 Lv33 | ★7 Lv48 |')
print('|---|---:|---:|---:|---:|')
for r in d['cases']:
 if r['group']!='party' or r['s']['star']!=1:continue
 rs=[x for x in d['cases'] if x['group']=='party' and x['label']==r['label']]
 print('| {} | {} |'.format(r['label'],' | '.join(str(x['winQuestions']) for x in rs)))
print('\n## 回復役の差\n')
print('固定MND付きの回復杖を両職が装備した状態で、十分にHPが減った別の味方に「癒しの光」Lv1を正答して使用。黒魔の常用魔導書条件もCSVに収録。')
print('\n| ★ | 白・黒 コモン+0 | 白・黒 オリジン+10 |')
print('|---|---:|---:|')
for star in range(1,8):
 a=next(r for r in d['healing'] if r['star']==star and r['rar']=='common' and r['enh']==0)
 b=next(r for r in d['healing'] if r['star']==star and r['rar']=='origin' and r['enh']==10)
 print('| {} | {} / {} | {} / {} |'.format(star,a['white']['healed'],a['blackSameStaff']['healed'],b['white']['healed'],b['blackSameStaff']['healed']))
print('\n[戦闘CSV](battle-results.csv)・[回復CSV](battle-healing.csv)。')
