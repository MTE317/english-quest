# マント・装飾品の独立試遊

#507 の140定義（★1–7、通常／固有）を追加試遊に投影する。140 IDすべてが対象地点の既存通常・固有ドロップ候補で確認できた。これは候補の有無であり、取得周回数や全140 IDの実ドロップを測ったわけではない。通常敵・ボスの抽選確率、品数、入手場所、敵、公開設定、売却・強化価格は変更しない。

- マント・装飾品の重量は0。コモン+0の基本値・固定効果は設計値。マントは現行の防具基準点間隔、装飾品は装飾種別の既存成長間隔を使う。基準能力を変える指輪も種別の成長曲線を使う。固定効果と同じキーはランダム枠から除外する。
- 花粉の指輪の暗闇3%、暴風の腕輪の出血4%は任意に選んだ命中通常攻撃の主対象のみ。現行の条件・上限・敵耐性と共存し、固定効果用の追加抽選枠は設けない。無属性耐性2件は戦闘計算上の明示的な無属性に対して有効。属性のない全攻撃を無属性扱いにはしない。
- 新規の装飾試遊セーブ・遠征でのみ新個体を作る。既存個体と先行試遊セーブは変えず、試遊設定のない環境で試遊セーブを誤って開かない。★1は川沿いの草原・街道の井戸、★2–7は公開対象地点に限定。

```sh
python3 game/verification/intro-equipment-trial/serve.py --stars 7 --cloaks-accessories
# http://127.0.0.1:8892/game/party.html
node scripts/build-cloak-accessory-equipment-trial.mjs | diff - data/cloak_accessory_equipment_trial.json
node --test game/tests/{intro-equipment-trial,upper-equipment-trial,cloak-accessory-trial,random-on-hit-affix}.test.js
TRIAL_STAR=7 TRIAL_SLOT=accessory1 node game/verification/upper-equipment-trial/browser-smoke.mjs
TRIAL_STAR=7 TRIAL_SLOT=cloak node game/verification/upper-equipment-trial/browser-smoke.mjs
```

ブラウザ検証は対象地点のネイティブ戦利品抽選から得た実物を検証用に倉庫へ1点置く。町の装備比較、装備、再読込でUID維持を確認する。★7まで自然進行した記録ではない。
