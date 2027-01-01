# STEP7 — 採用案の実装後スモーク・覇者3の追加検証

本番反映は PR #1121（merge d3bceaf969c3cdfde186e99206eb59e72fe3e4b3）。本検証は検証専用、覇者3の本番マスターは変更しない。

## 条件・再現
本番反映後と同一tree f3221a0abc0898ad6dab7051d781302b5b020957（ローカル commit c39da0c8d8d9567b23b80c730805be1724493868）で実行。正答率80%、6人、Lv30、19個の持込・段階別AP/装備/魔石はSTEP5/6継承。本番遠征は既に補正済みのためPLANS=baseだけを許容し、承認済み闘技場もbaseを使用。実プレイの自然入手や全ジョブ組合せの評価ではない。

覇者3の候補はW（HP72%/STR・MAG78%）、X（78%/72%）、Y（65%/80%）、Z（84%/72%）、AA（90%/66%）。全候補行動2回、技、状態異常相性、弱点を変更しない。
- FOCUSED=1の初見・標準は従来の19個・戦術、対策・充実のみ封蝋破りの鍵（沈黙27pt）と魔法役3人の祈願ショール（沈黙17pt）、合計20個＝HP6/MP4/澄心5/蘇生5。装備系列の重複禁止を守り、合法な装備・重量を確認。元のスキル・魔石は維持するが行動ポリシーは汎用のadvanced、沈黙/低MPの追加治療。初見・標準と異なる複数要因の感度比較であり、沈黙耐性単独の効果を分離しない。
- TACTICAL=1はSTEP6の20個（HP8/MP4/各種治療3/蘇生5）、advancedと従来の弱点・状態異常狙い、低MP時の補給。FOCUSEDと同時に使用しない。
- 初見/標準と対策/充実はそれぞれの条件による。戦術の差を装備効果のみと解釈しない。各3seedであり勝率の統計的確定ではない。

```sh
KIND=arena SITES=champion_arena_3 STAGES=entry,standard,counter,rich PLANS=X TRIALS=0,1,2 FOCUSED=1 OUT=/tmp/step7-x.jsonl \
 node --import ./game/verification/champion-arena/memoize.mjs game/verification/star13-readiness/step7-screen.mjs
KIND=arena SITES=champion_arena_3 STAGES=counter,rich PLANS=X TRIALS=0,1,2 TACTICAL=1 OUT=/tmp/step7-x-tactical.jsonl \
 node --import ./game/verification/champion-arena/memoize.mjs game/verification/star13-readiness/step7-screen.mjs
KIND=route SITES=map2_old_catacombs STAGES=standard,counter PLANS=base TRIALS=0 OUT=/tmp/step7-live.jsonl \
 node --import ./game/verification/champion-arena/memoize.mjs game/verification/star13-readiness/step7-screen.mjs
```

W/X/Y初見・標準は、対策装備での同系列重複を検知して中断した初回実行の成功記録のみを使用し、同系列を既存スロットで置換して対策・充実を再実行。途中でZ・AA候補を追記したためrunnerのhashは最大4種類あるが、完了済みケースの実行ロジックは不変。失敗した初期化は試行数に含めない。

## 結果
目標は覇者の初見10%・標準30%・対策65%・充実90%。以下は勝数/試行数。

|候補|初見|標準|対策|充実|
|---|---:|---:|---:|---:|
| W・FOCUSED | 0/3 | 0/3 | 0/3 | 2/3 |
| X・FOCUSED | 0/3 | 2/3 | 0/3 | 2/3 |
| Y・FOCUSED | 0/3 | 0/3 | 0/3 | 2/3 |
| X・TACTICAL（初見標準は上と同じ測定） | 0/3 | 2/3 | 2/3 | 2/3 |
| Z・TACTICAL | 0/3 | 1/3 | 2/3 | 2/3 |
| AA・TACTICAL | 0/3 | 0/3 | 1/3 | 3/3 |

Zを次の比較の軸とする。HP27068・STR969・MAG1310、2行動。目標に対し標準33%、対策67%は近いが、充実67%は不足。対策勝利は平均18個、充実17.5個を消費。初見0/3は10%という目標と矛盾しないが、0%と断定できない。AAは充実3/3だが標準0/3、対策1/3。ZとAAの中間（HP87%、攻撃69%）の再比較と、Zで未使用seedを追加、戦術・装備の要因分離および充実の上位★・品質・魔石の自然入手可能性を確認する。全段階の再現性を確認するまで覇者3の本番変更は保留する。沈黙耐性装備を含むFOCUSEDは対策全敗、弱点・状態異常狙いを保持するTACTICALのXおよびZは2/3勝。これは装備・道具・ポリシーが異なる複合条件の結果で単独因果の特定ではない。

正式実装後に5遠征を標準・対策各1seedでスモーク（9/10踏破、古い地下墓地標準のみ敗北、過去Eの同seedでも敗北）。採用済み闘技場5戦×標準・対策・充実各1seed（12/15勝、全充実勝利）。目的は本番組込みの動作確認であり、STEP5/6の勝率を再推定しない。正式実装はバリア等のHP依存ギミックを生成時に調整しており、旧プレビューの結果と完全一致する保証はない。

STEP7 91 routes 10 arena 81 battles 127 questions 9098 correct 7273 blocked 0 timeouts 0

全試行で合計20個上限と収支台帳が一致。blocked・timeoutなし。証拠は step7-evidence/ の全JSONL圧縮分割・試行別・集計CSV。採用済み本番の関連47テスト、全327モジュールの読み込みに成功。本検証PRでは本番コードを変更しない。
