# 夜間監査（2026-12-28）学習・ブラウザ補助検証
基準 e0b3ab77a3144aa5bc10478431086e456a0f8592 (#941)。並行main a6c40a5cf0ff78ee1cf87ffbebcee81503f5e12f は既存テスト修正のみ。学習の新規表示保存と端末日付の修正は独立PR候補、学習効果の調整は仮想比較のみ。

## 再現方法
ルートから実行する。
```sh
node scripts/audit-quiz-choices.mjs 32
TZ=Asia/Tokyo node --test game/tests/{srs,adventure-learning,step7-ui-learning,battle-question-cancel}.test.js
node --test game/tests/{quiz,dungeon,total-playtest-fixes}.test.js game/verification/step8-natural/single-writer.test.mjs
node game/verification/night-audit-browser/review-anchor-probe.mjs
DAYS=45 BATCHED=1 node game/verification/night-audit-browser/learning-scheduling.mjs
DAYS=45 BATCHED=1 SCHEDULED_ANCHOR=1 ANCHOR_WEIGHT=.5 node game/verification/night-audit-browser/learning-scheduling.mjs
DAYS=45 BATCHED=1 SCHEDULED_ANCHOR=1 ANCHOR_WEIGHT=1 node game/verification/night-audit-browser/learning-scheduling.mjs
DAYS=120 BATCHED=1 ACCURACIES=1 node game/verification/night-audit-browser/learning-scheduling.mjs
node game/verification/night-audit-browser/learning-performance.mjs
```
通常の保存を毎問実行する場合は BATCHED=0。最初の30分×100%,80%の実測で、毎問通常保存とバッチ保存の全45日日次出力・回答理由・最終保存bytesの一致を確認した。既存480回答の単一writer等価性テストも通過した。バッチは同時タブ・書込失敗等を検証する方式ではない。

ブラウザは新規コンテキストとローカルHTTPだけ。ユーザーのセーブには触れない。
```sh
npm install --prefix /tmp/eq-browser --no-audit --no-fund playwright-core@1.65.2 @sparticuz/chromium@158.0.0
python3 -m http.server 8769 --bind 127.0.0.1
# 別シェル、同じネットワーク環境
BASE_URL=http://127.0.0.1:8769 NODE_PATH=/tmp/eq-browser/node_modules node game/verification/step7/browser.cjs
BASE_URL=http://127.0.0.1:8769 NODE_PATH=/tmp/eq-browser/node_modules WIDTHS=390 node game/verification/night-audit-browser/fresh-expedition.cjs
BASE_URL=http://127.0.0.1:8769 NODE_PATH=/tmp/eq-browser/node_modules node game/verification/regional-bgm/browser-smoke.cjs
NODE_PATH=/tmp/eq-browser/node_modules node game/verification/battle-audio/cold-start.cjs
NODE_PATH=/tmp/eq-browser/node_modules node game/verification/battle-audio/victory-overlay.cjs
```
browser tests use actual Chromium UI except explicitly injected storage failure, fixed scenarios, and speechAPI stub. Fresh expedition script uses no injected state/resources, only reads saved answer key to answer correctly. Browser UI timing includes shared CPU/automation overhead and has no physical handset/network counterpart. Save data in all tests is disposable.

## 学習時間の感度と前提
全1600語、7主教材（重複所属あり）。自然育成の標準で教材00固定の場合は807語が新規候補の上限、全語に触れる試行では毎日未出題ID数が最大の主教材を選ぶ。1問18秒（実測値ではなく、英語回答とRPG操作を概算した仮定）、1日30/60/90分→100/200/300問。日付は実際のSRS日境界に従い進め、40問ごとにpickerを再生成。自然RPGの戦闘や装備・費用とは別の投影。各条件1seed、シードは941000+分+正答率×100。80%は毎回答独立正誤。同じseed/orderでも変更で教材選択が変わるため、異なる単語に同じ正誤列を適用することがある。
実際の記憶保持を断定しない。毎回答の運用時間、1日のRPG操作の割合、端末差、学習効果の人間による検証は未測定。

## 発見した習得進行の逆転（調整案のみ）
通常SRSは期限前正答で安定度/期日を延長しないが、last（直近回答の日）は更新する。そのため期限に正答しても、毎日練習した場合、安定度の想起成長に使う経過日数が1日程度になり、期限のみに学習した人より「習得」判定が遅くなる場合がある。単語1個・全回答正解の場合、現行は期限のみの日0,3,14で安定度3.17→10.74→34.59、日14に習得。毎日正答する条件は120日/120回答でも日117の安定度24.71、未達。正答率100%の45日投影でも90分が60分より少なくなる。

候補A: 期限正答時の経過日を前回の期限レビュー（または誤答）を起点にする。期限前の正答自体で安定度・期日を増やさず、誤答・再出題ルールは現行のまま。検証コードのみで単語ごとにanchorを記憶し、期限正答時だけ現在のlastとの差を補正。候補B: 差の半分のみ補正。前者は単語1個の毎日練習で日14、後者は日31に習得。
将来採用には別の有効レビュー日を保存する設計、同日複数回答・誤答・日付切替・保存再開・回帰テスト・記憶に関する妥当性確認が必要。前者はゲーム上の不公平を解消する一方、直近の練習による実際の記憶確率と切り離して経過日を評価するため、長めの復習間隔を付け過ぎる可能性。ユーザー承認なしで現行SRSを変更しない。

45日後の現在習得数/初出語数（独立1seed/条件）：

| 分/日 | 正答率 | 現行 | 半補正B | 全補正A |
|---:|---:|---:|---:|---:|
|30|100%|611/1175|679/1233|896/1288|
|30|80%|313/812|316/814|345/814|
|60|100%|856/1600|1003/1600|1564/1600|
|60|80%|484/1342|510/1335|548/1380|
|90|100%|557/1600|1167/1600|1600/1600|
|90|80%|518/1600|542/1600|713/1600|

全補正90分100%は日25に全語接触、日39に全語習得。現在の数値例はゲーム内の記憶指標であって実際の習熟度・TOEIC等への効果を測定していない。単一条件の結果で全ユーザーへの変更を推奨しない。

## 品質試験結果
- 現行129対象回帰成功。4択224000問/候補ペア1344000件、規則違反0。
- 初出語保存失敗修正後対象49/49、追加互換59/59。Chromium 158.0.8127.0/Playwright 1.65.2の step7/browser.cjs 成功（保存失敗・再読込・重複処理・別タブ・履歴表示）。
- regional-bgm/browser-smoke.cjs 5条件成功（320/390/1280px、遅延画像、レイアウト・入力・ネイティブ音楽再生）。cold-start.cjs 両方向成功（音声APIスタブ、実機音声未確認）。
- Exact victory-overlay の5ケース（途中勝利/逃走時継続、最終勝利時停止・専用SE、BGM/SE off、再読込）成功。
- 390px新規実UIの最初から帰還まで成功、3戦39正答、出発後に問題を再読込して同じ選択肢とanswer receipt、初回回答後と帰還後にも再読込、学習履歴39問・セーブ状態不変、コンソール/HTTPエラー0。自然の初期編成・実際に獲得した報酬のみ。実際の経過時間はCPU共有のため参考値。
- 120日100%正答で全語接触 30/60/90分 = 日67/35/24、120日目の現在習得1591/1546/1303（全習得未達、期間打切り）。この逆転はこの教材選択と正答モデルでの数値であり、実使用での習熟の逆転を主張するものではない。

## 追加感度・独立シード検証
同じ45日・18秒/問仮定で現行90%,70%も実施。現在習得/初出語：

|分/日|90%|70%|
|---:|---:|---:|
|30|495/1006|161/544|
|60|533/1600|256/939|
|90|573/1600|380/1332|

候補Aを独立シード（+10000）・80%で再確認：60分 現行512/1354→候補541/1425、90分 現行567/1600→候補752/1600。1回目と違うシードでも同方向だが人為的な正誤モデルと少数系列のため一般化しない。
```sh
DAYS=45 BATCHED=1 ACCURACIES=.9,.7 node game/verification/night-audit-browser/learning-scheduling.mjs
DAYS=45 BATCHED=1 ACCURACIES=.8 MINUTES=60,90 SEED_OFFSET=10000 node game/verification/night-audit-browser/learning-scheduling.mjs
DAYS=45 BATCHED=1 ACCURACIES=.8 MINUTES=60,90 SEED_OFFSET=10000 SCHEDULED_ANCHOR=1 node game/verification/night-audit-browser/learning-scheduling.mjs
BASE_URL=http://127.0.0.1:8769 NODE_PATH=/tmp/eq-browser/node_modules node game/verification/night-audit-browser/enchant-catalog-browser.cjs
```

追加 browser tests (exact CI-equivalent dependencies):
- save-v5/browser-cutover.cjs: 390/1280pxで全850技能の詳細・習得・強化、旧保存を明示移行しない、学習/日誌維持、廃止開発模擬戦のガード、エラー0。
- study-journal/browser-smoke.cjs: 320/390/1280px、空セーブ時のマスターデータ取得なし、記録・報酬・履歴・編集と引当、書込失敗、統計設定。破損/将来形式の保存を6画面で保護。
- guild-habitat/rewards-browser.cjs: 320/390/1280px、購入・観測/完成報酬・既受取済み報酬から差額のみ再精算、再読込、横幅。
- enchant-catalog-browser.cjs: 新規現行v5、320/390/1280pxで全144種類×★1/12=288表示/幅、カテゴリ/系統、3刻印石、効果範囲、有料未購入地点の非開示。実際の保存game/run変更なし、横幅超過とJS/HTTPエラー0。閲覧遷移の自動保存ではsavedAtメタデータは更新され得る。

追加の新規実ゲーム導線 (同じ exact Chromium)：320px/1280pxの2独立シードで3戦ずつ、35/32正答で帰還完了。実際の学習ID・報酬を保存から取得し、帰還後に学習累計、装備UID（9/8件）、獲得G（1,210/1,320G）の一度だけの反映、再読込整合を確認。書き込み注入なし、overflow/HTTP/JSエラーなし。双方で新規問題→再読込同一問題→回答→再読込→連戦→無料帰還。320px/1280pxの初回出発→操作可能は3.40/3.04秒、保存再読込→問題は2.87/11.21秒（ホスト共有負荷の参考値のみ）。旧ハーネスの描画待ち競合で1件打切り後、修正再試行した。
- material-icons/browser.cjs 320/390px、ダンジョン・所持品・日誌報酬代表素材アイコンdecode/横幅合格。
- guild-habitat/loot-catalog-browser.cjs 320/390/1280px、検索・詳細・購入済み限定・保存/横幅合格。ただしこれは旧V3フラグ指定テストであり、現行V4の証明にはしない（現行は別の enchant-catalog-browser.cjs）。
- champion-arena/browser-smoke.cjs 320/390/1280px、通常/小型グラフィック12、未戦闘時情報非公開、5級＋12行表示、保存再開/精算0エラー。テスト用状態を設定しており、自然攻略の証明ではない。
- verify-alchemy-consolidation.cjs 320/390/1000px、V4購入・直接台帳からの選択、遠征費・素材・G差分と現地追加枠、旧タブなし。verify-adventure-v4.cjs 390/1000px、V4直接効果、旧タブ、保存された支払と現地変更。fixtureで供給する資源を自然進行収支として扱わない。
- town-world-map/browser.cjs 320×568/375×667/390×844/1000×844、8施設の初期表示、共通タブ、補助メニュー導線、保存維持。
- step8-4/browser.cjs 320/390/1000px：おまかせ装備★3の選択・確認→キャンセルでデータ不変、再確認→適用、店のエッセンス交換と調合台が非表示、横幅超過なし・エラー0。fixtureを使うため自然装備取得の証明ではない。
- `results/browser-ci-status.log` は順次試験の時刻/終了値。最初の新規出発テストだけ非同期表示の古いボタンを再クリックするテストレースで失敗し、修正後3画面で成功（ログ `fresh-expedition*.json*`）。それ以外の連続試験は全て成功。
