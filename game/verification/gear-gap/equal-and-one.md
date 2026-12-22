# 同★・1★不足とエリート戦の計測

初期6職・正答率100%・HP/MP全快・標準の自動戦術。各戦で味方Lvを編成中の最高敵Lvに合わせ、主武器・胴・頭・腕を指定★のコモン＋0にそろえる。装備のランダム効果はない。初期予算内の回復品を使う。APは技能改訂後の自動育成3周（7201〜7203）からLvごとに記録した累積APの中央値を固定し、既存の技能選択で取得・強化する。転職や装備の混在、消耗を含む通しプレイとは分けて読む。

## エリートと固定の強敵

`eliteId` がある敵を含む戦闘は「エリート」に数え、「強敵」から除く。通常のドロップ処理ではどちらも強敵の枠を使う。エリートの対象は★1にスライム・ゴブリン・ワーグ、★2にゴブリン・ブリガンドの計5配置。★3〜7に該当配置はない。候補ごとの抽選は6%で、編成条件を満たした場合のみ1戦・1遠征につき最大1体。ここでの戦数は自然遭遇数を表さない。

`formations` が各地点で抽選した編成を区分ごとに連結し、試行数に満たなければ順番に再利用する。同じ敵★・区分・試行番号は装備を変えても同じ戦闘乱数を使う。エリート戦は個体ID別の戦数も報告する。編成分布に偏りがあるので、追加の抽選を別に確認する。

## 再実行

リポジトリ直下、Node.js 22以降。変更前はこの計測スクリプトを残し、別の作業ツリーで `data/balance.json` のみを #804 の版に戻す。#803と#804の差分に含まれる種族耐性は、無付与の固定戦では作用しない。

```sh
export GEAR_GROWTH=earned GEAR_GAP_SEED=4023 GEAR_GAP_DRAWS=12 GEAR_ELITE_TRIALS=240
GEAR_GAPS=0 node game/verification/gear-gap/measure.mjs 1 common 72
for star in 2 3 4 5 6 7; do
  GEAR_GAPS=0,1 node game/verification/gear-gap/measure.mjs "$star" common 72
done

export GEAR_GAP_SEED=551299 GEAR_GAP_DRAWS=48 GEAR_ELITE_TRIALS=200 GEAR_GAP_ROLES=elite
GEAR_GAPS=0 node game/verification/gear-gap/measure.mjs 1 common 200
GEAR_GAPS=0,1 node game/verification/gear-gap/measure.mjs 2 common 200
```

1行1条件のJSONで、勝率は `wins / n`。編成がない区分は欠測であり、0勝とは区別する。環境変数を指定しない従来の★3〜7計測はS1の固定予算と強敵の合算を維持する。
