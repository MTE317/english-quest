# 難易度再設計 STEP2：経験値と装備

基準 main `a9f7f2cdb328414777cb2a4dbde3ac385bfe42ac`（#632）。検証ランナーと設定・資料のみ。本番の敵能力・技・Lv・属性、EXP/AP/G、装備抽選、全滅・解放・公開設定は変更しない。製作品や旧装備適性を想定せず、現行の完成品ドロップから出発。

[統合結果・採用判断](combined-results.md) · [個別比較の結論](isolated-results.md) · [実測台帳](isolated-measurements.md) · [装備性能](gear-matrix-results.md) · [任意ボス](branches.md)

## 比較順序

1. 標準方策の現行Aで★7の通常勝利、各装備個体の抽選〜受取・倉庫への精算・全滅での喪失・装備適合・装着・初回ボス開始時点を分離。#632の5/12は最終的な採用であり、最初のボス直前に装備済みだったのは到達11系列中2系列だった。入手率そのものではない。
2. 現行の装備のまま、A～Eを別々に標準で再走。B/C/Eは必要EXPだけ、Dは通常・強敵の獲得EXPだけ。Lv差補正は残す。戦闘10回ごとのLv、各★初戦とボスの装備・Lv・出題を比較する。
3. 性能差は、同部位・同系統、等級・付与・強化を明示して比較する。盾や重量、武器条件を区別。前★の強化品が一部用途で残ることを不具合扱いしない。
4. 原因が示された場合に限って、効果の見込める装備操作を単独で比較。その後、対照Aと選定案を初心者／標準／熟練者各12系列で比較する。目安は同等以下の出題・全滅負担で、実用装備を使える人が増えること。条件を同時に調整しない。任意ボスと防御・調合は、実行数が0なら効果を測れたとみなさない。

## 再現

Node 22、正答率80%、学習日誌なし。同じシードを比較するが、進行が分岐した後は戦闘の一対一対応にはならない。未到達は0勝・0戦に変換しない。

```sh
node --test game/verification/growth-step2/*.test.mjs
bash game/verification/growth-step2/run.sh A standard observe 1 2 300 /tmp/step2-A-1.json
bash game/verification/growth-step2/run.sh E standard observe 1 2 300 /tmp/step2-E-1.json
node game/verification/growth-step2/report.mjs /tmp/step2-*.json
```

本番用の変更値は検証結果と併記し、承認・反映は次のPR。勝率が高くなっても低★の周回や全身同★を要求する案は採らない。
