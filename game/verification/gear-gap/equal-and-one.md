# 同★・1★不足の計測

初期6職・正答率100%・HP/MP全快・標準の自動戦術。各戦で味方Lvを編成中の最高敵Lvに合わせ、主武器・胴・頭・腕を指定★のコモン＋0にそろえる。装備のランダム効果はない。初期予算内の回復品を使う。APは技能改訂後の自動育成3周（7201〜7203）からLvごとに記録した累積APの中央値を固定し、既存の技能選択で取得・強化する。転職や装備の混在、消耗を含む通しプレイとは分けて読む。

## 強敵の扱い

エリート廃止後は固定の強敵だけを強敵に数える。旧測定の再現には [#805 のコードと手順](https://github.com/MTE317/english-quest/blob/67022d829c23a5e915fdbf531523f679d37fa9c2/game/verification/gear-gap/equal-and-one.md) を使う。

`formations` が各地点で抽選した編成を区分ごとに連結し、試行数に満たなければ順番に再利用する。同じ敵★・区分・試行番号は装備を変えても同じ戦闘乱数を使う。編成分布に偏りがあるので、追加の抽選を別に確認する。

## 再実行

リポジトリ直下、Node.js 22以降。

```sh
export GEAR_GROWTH=earned GEAR_GAP_SEED=4023 GEAR_GAP_DRAWS=12
GEAR_GAPS=0 node game/verification/gear-gap/measure.mjs 1 common 72
for star in 2 3 4 5 6 7; do
  GEAR_GAPS=0,1 node game/verification/gear-gap/measure.mjs "$star" common 72
done
```

1行1条件のJSONで、勝率は `wins / n`。編成がない区分は欠測であり、0勝とは区別する。環境変数を指定しない従来の★3〜7計測はS1の固定予算を維持する。
