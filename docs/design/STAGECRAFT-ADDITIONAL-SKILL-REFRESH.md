# 追加職の試遊10：人形師・道化師・賭博師

#555（`d2e25249c43aabe5f9b4c9647a812dbf57f132c0`）に重ねる。#515台帳の設計ID・AP・MP・容量・成長ランクに基づく、新規ローカル試遊用の47技能。累計41職・702技能。敵、報酬、ジョブの解放費、公開設定、本番セーブを変更しない。

| 職 | 技能数 | 遊べる仕組み |
|---|---:|---|
| 人形師 | 16 | 人形の展開・換装・修復、指定した味方の護衛、奥義による全修復と強化 |
| 道化師 | 15 | 囮の展開・移動・爆発、暗闇・混乱と誘導、奥義の味方全体防護 |
| 賭博師 | 16 | ゲーム内攻撃倍率の成功・失敗、保険札、リカバリー、会心特化。通貨や現金は賭けない |

暫定の扱い：随伴物の指定UIは追加せず、修復対象は本人が展開した人形・囮に限定（画面にも明記）。修復はMND基礎H、障壁は既存RES基礎B。保険は次に失敗した一手で消費、成功時に消えず、遠征・戦闘をまたがない。成功率の上限は台帳候補65%、LUK補正は現行の+10pt上限を維持。採用する武器制約が未記載の武器技は、同名現行技能の対応武器だけを継承。

再現：`python3 scripts/play-skill-refresh.py` → 新しい6人編成を作成 → 神殿で解放または転職。検証は `node --test game/tests/stagecraft-skill-refresh.test.js`。生成は `python game/verification/combat-stage7/master.py --output /tmp/stagecraft-master.json`、`node scripts/build-stagecraft-refresh.mjs /tmp/stagecraft-master.json > /tmp/stagecraft-catalog.json`。

全47技能の購入・強化・装着、代表技能の戦闘効果と出題途中保存を検証。全組合せの横断試算、自然進行での難度、公開・本番反映は対象外。
