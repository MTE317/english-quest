# 装備★差、行動順、防具の検証
開始時のmainは `f04ce897fd2a660a4685da8e611ea49bc8d990e4`。#719は当時未マージ（比較の再利用のみ、闘技場の提案値は基準に含めない）。

比較用スクリプト。通常の遠征には読み込まれない。障害は (1) 敵が行動する前に終了、(2) 行動後に同程度の防具で倒れる、(3) 状態異常で対応不能、に分ける。STR/MAG、早い非ボス1体のSPD、対象防具DEF・RESは検証プロセス内に限り変更。試験で敵HPと本来の行動回数を変えない。個体を固定した一撃のプローブだけは初期キューを用意するので、自然な発動頻度とは別資料。

```sh
for row in 'current 1 1' 'speed 2 1' 'armor 1 1.5' 'both 2 1.5'; do
  read -r arm speed armor <<<"$row"
  node game/verification/combat-gap/measure.mjs --star 5 --site map5_sealed_corridor,map5_abandoned_foundry --roles normal,boss --n 7 --lvs 41,50 --gaps 3,2,1,0 --rates 80,95 --scale 1 --salt 482 --speed "$speed" --armor-step "$armor" > "$arm.jsonl"
done
python game/verification/combat-gap/summarize.py current.jsonl speed.jsonl armor.jsonl both.jsonl
```

防具は頭・体・腕の公開DEF/RESに対して装備★3を据置き、上の★1刻みを `armor-step` 倍（既存の装備個体に書き戻さない）。軽・中・重の着用ルールを保持。試験上のSPDは最速のスロット1つに限るため、同名が複数いる場合に敵マスター全体を変える案とは区別する。負傷・回復はネイティブ処理に任せ、有効な回復が観測された技能・道具の行動を数える。役割の入力到達数は初巡の戦士・騎士・白魔道士への入力機会の数。合成固定装備と実取得状態は分離し、固定装備をS0〜S3と読み替えない。

## 追加プローブ
- 追試の行動順：上記と同じ2地点、`--roles normal --n 4 --lvs 41 --gaps 2,0 --rates 80 --scale 1,2 --mode skills --salt 701`、SPD係数を1、2、4で対照。
- 一撃：`--star 5 --n 2 --mode probe --probe-kind main --gaps 2,1,0 --scale 1,2,3,4 --roles boss`。防具の基礎値は `--armor-linear 0`／`0.25`／`0.5`／`1`（★3を据え置く線形補正）で比較。試行の装備重量区分を個別出力し、武器・外套・装飾とLvを固定。一撃の比較は同じ敵・技・対象枠・乱数で命中した対を集計する。
- ★2装備での★5再現：`--star 5 --roles normal,boss --n 3 --lvs 17 --gaps 3 --rates 80,95 --scale 1 --mode repro`。

## 闘技場
闘技場の合成比較は現行数字を読み込む基準mainにこの診断を置いて実行する。先行する階級の解放で取得可能な職と、該当階級の初勝利前に購入できる範囲の道具を使用。固定装備はその時期に6人分を自然入手した状態とは別に扱う。

```sh
for grade in common prepared ready; do
  N=24 QUALITY=$grade MULTIPLIERS=1 OUT="baseline-$grade.json" \
    node game/verification/combat-gap/arena.mjs
done
for axis in spd def res; do
  N=12 QUALITY=ready AXIS=$axis MULTIPLIERS=.75,1,1.25 OUT="axes-$axis.json" \
    node game/verification/combat-gap/arena.mjs
done
```

乱数の起点901000を共通化する。初期装備・同★コモン・コモン+3・レア+5の結果を混ぜない。0/12・0/24は勝率0〜5%の確証ではない。初勝利前の実取得の追試は本体の自然進行ラッパーを使い、闘技場再挑戦上限3に達したケースは打ち切りと区別。
