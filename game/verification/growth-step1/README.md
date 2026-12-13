# English Quest 難易度再設計 STEP1：プレイヤー成長・報酬

基準main `51196570cb205a8b6d15b8ed0c2e9c4c9be2ce3a`（既存CI失敗を直した #631 反映後）。このディレクトリと専用ワークフローは**検証・設計のみ**。敵の値・技・地図、プレイヤー経験値・AP・装備・公開設定は変えない。★8は対象外。

## レビューの要点

1. **旧S0 Lvを次の★への参加基準にしない。** ★7 Lv60の必要409,608 EXPに対し、#628の自然到達は2系列で約1.1〜1.2万EXP/人。報酬だけを約35倍にすると別のゲームになる。旧固定編成の100%勝利は自然な初挑戦の勝率ではない。
2. **図鑑完成まで待たなくても、次の★に挑める設計を維持する。** 出現と戦利品を実装の関数で抽選し、全勝・直行・希少枠優先の128系列でも、図鑑100%は各★の中央値600〜1,652戦。賞金首を除外しても100〜601戦。図鑑100%の頃には攻略準備が整っているべきだが、攻略準備の完了をそこまで遅らせない。
3. **同★の全枠更新と、実際に効果のある更新を分ける。** 現行は装備制作ではなくドロップ。固定S2の一括強化567石に対し、50通常勝利で余剰をすべて分解しても147〜152石が中央値。初心者を含む攻略想定は、主力武器や対策装備の少数更新を起点にする。AP残高の多寡も、消費・装着・発動を分けて見る。

| 調べた項目 | 場所 | 実測と仮定の区別 |
|---|---|---|
| XP式・ジョブ/AP・ダンジョン・役割別報酬 | [現行仕様](baseline.md)・[詳細データ](baseline-data.json) | 公開ローダー＋54,784編成の報酬。実戦の勝敗ではない |
| 図鑑25/50/75/100%、共有討伐・季節・賞金首 | [資料](catalog.md)・[結果](catalog-results.json) | 128系列。全勝条件の抽選試算、出題は感度で推定 |
| S0〜S4・6人分の装備/強化/付与 | [資料](gear.md)・[結果](gear-resources.json) | 48系列/★。通常勝利条件、持越し資源や村での再投資は含まない |
| 初心者・標準・熟練者の自然進行 | [36系列の結果](campaign-results.md)・[成長・資産台帳](campaign-resources.md)・[方針と再現](sim-method.md) | ゲームエンジンの勝敗、出題、成長、道具。日誌なし、80%。未到達も分母に含める |
| 新しい成長基準と変更候補 | [設計案](proposal.md)・[検証コード](curve.mjs) | 抽選や公開戦闘を再実行せず、同じ獲得EXPを別閾値へ与えた感度は戦闘結果と別 |

## ローカル再現の入口

```sh
node --test game/verification/growth-step1/*.test.mjs
node game/verification/growth-step1/baseline-audit.mjs
node game/verification/growth-step1/catalog-sim.mjs 128 2500 /tmp/catalog-results.json
node game/verification/growth-step1/gear-resources.mjs 48 250
for arm in beginner standard expert; do
  bash game/verification/growth-step1/sim-run.sh "$arm" 1 2 150 "/tmp/growth-$arm.json"
done
node game/verification/growth-step1/campaign-report.mjs /tmp/growth-ledger /tmp/growth-{beginner,standard,expert}.json
node game/verification/growth-step1/curve.mjs /tmp/growth-{beginner,standard,expert}.json
```

[計測済みワークフロー](https://github.com/MTE317/english-quest/actions/runs/49070586988)は3方針×12独立シード、各300戦打切り。各系列の生データと到達台帳（P10/中央値/P90、ログのEXP/AP/G/装備・強化・持ち物）を成果物に保存する。道が未到達でも到達勝率0%とは扱わず、未到達数と観測上限を示す。

> APの残高は消費後の手元、成長台帳の累計獲得APは戦闘からの加算で初期APを含まない。消費は編成全体、獲得と残高はパーティー内1人あたり中央値。町へ持ち帰っていない戦利品と、確保済みの所持資産も分ける。期限切れや全滅の発生で経路・出題数が分岐するため、シードを揃えても戦闘ごとの乱数が全て同じとは限らない。
