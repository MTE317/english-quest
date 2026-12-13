# ★1 賞金首の一次測定（採用値ではない）

基準 main `a1b8e28c6a222470b67cd7bdc37784a0ae168417`。#637の標準6職・学習日誌なし・80%、実際に取得したS0/S1/S2の各3系列に同一の戦闘シード3本。4地点×3段階×3系列×3シード×4条件＝432戦。右のP90はS0・9戦の第1巡被害（味方の総最大HPに対する比率）で、方向を探すための予備資料。勝率は遭遇したときの満タン単戦で、実遠征の値ではない。

| 地点 | 現行の勝数 / 巡数中央値 / 初動P90 | STR約+30% | MAG約+30% | SPD約+35% |
| --- | --- | --- | --- | --- |
| 川沿いの草原 | 9/9 / 2 / 8.0% | 9/9 / 2 / 10.4% | 9/9 / 2 / 8.0% | 9/9 / 2 / 6.9% |
| 木漏れ日の小道 | 9/9 / 2 / 7.8% | 9/9 / 3 / 10.2% | 9/9 / 2 / 7.8% | 9/9 / 2 / 8.4% |
| 花咲く丘 | 9/9 / 7 / 20.1% | 9/9 / 7 / 20.1% | 9/9 / 7 / 22.7% | 9/9 / 8 / 38.3% |
| 羽音の野原 | 9/9 / 6 / 23.0% | 9/9 / 6 / 23.0% | 9/9 / 7 / 36.2% | 9/9 / 6 / 32.9% |

独立系列が少ないため、勝率の上限を確定しない。花咲く丘と羽音の野原はすでに6〜7巡で、初動を悪化させるオベロンの強化は保留。草原・小道は初動負担が小さく、アルミラージのSTRまたはDEF、行動順を含む小さな組合せを別のシードで検証する。巡回で賞金首を断った場合と、自分で挑んだ場合の遠征を同じ分母に混ぜない。目標勝率に寄せる目的で一律にHPを増やさない。

```sh
node game/verification/difficulty-step6/compare.mjs /path/to/replay.jsonl.gz \
 game/verification/difficulty-step6/star1-screen.json --stars 1 --stages S0,S1,S2 \
 --sites map1_grassland,map1_woods,map1_hill,map1_field --roles bounty --seed-count 3 --max-parties 3 --out /tmp/star1-screen.jsonl
node game/verification/difficulty-step6/compare-summary.mjs /tmp/star1-screen.jsonl > /tmp/star1-summary.json
```
