# 統合戦闘検証 第1段階（隔離試作）
基準 #528 head 19a5ed910fe99f0a2454fce4e13322afc7465522。公開設定・本体・セーブ・報酬・敵能力は変更しない。
既存の第7工程部分試作と同じ6人、実エンジンを用いる。敵の相性236体、構造化された通常/季節/強敵189体の行動案、521編成を独立に切替。ボス28/賞金首19の行動は自然言語設計のため未接続。条件や機構の未実装は別途監査する。189候補のうち未知キー/技種のある個体は現行を残し、manifestへ出す。敵の属性・ステータスは静的照合したが、実際の発動は未確認。
 
実行（リポジトリ直下、Node環境）:
```sh
python3 game/verification/combat-stage7/master.py --output /tmp/eq-stage7-master.json
export EQ_STAGE7_MASTER=/tmp/eq-stage7-master.json
node game/verification/combined-enemy-stage7/run.mjs --stars=1 --samples=1 --accuracy=.8 --scopes=normal,boss > /tmp/eq-combined-smoke.json
node game/verification/combined-enemy-stage7/run.mjs > /tmp/eq-combined-grid.json
```
6腕: 現行対照、プレイヤー部分試作、相性のみ追加、行動のみ追加、編成のみ追加、3要素追加。編成変更腕は同シードでも敵IDが変わり得るため、同一敵の因果比較ではない。既存の実戦ドライバを隔離コピーしデータ変換をロード直後に追加。既存公開ボス対象数上書きは維持。
 
評価: 勝率、巡数、出題、MP、回復、弱点ヒット、異常、使用技能、装備と未接続ログ。★1～7代表地点のみ（全45地点・28ボス全件・自然進行は次工程）。同じ品質ラベルでも全身同一品質ではない。新装備全758・新技能850・新エンチャント全効果・専用ボス機構は未接続。完成版と呼ばない。
 
今回の結果は静的入力照合のみ。Node実戦/自動テスト未実行。実行前に環境で構文・入口・対照不変を確認する。PR #528の候補に依存するためstacked draft。
