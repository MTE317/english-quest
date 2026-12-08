# English Quest 統合実装台帳

起点：[実装ロードマップ（2026-12-06）](https://chatgpt.com/library?file_id=libfile_722c827d3a588191b40ac266559a07ab)。変更はレビュー用PRまで。本番反映・マージは別途許可がある場合のみ。装備ロックUIとMAP6以降はこの台帳の対象外。

## 統合公開当時の進捗（履歴）

この台帳は #306 までの整備記録。次の段階で #349 の防具世代1、#398/#400 の制作評価、#412 の素材・制作を適用した。最新版の案内は[現行の仕様索引](specs/README.md)。以下の「今回」は各段階の作業当時を指す。

- **現在：R9の #306 は `0aa28ae` でmainに反映済み**。持ち方1・付与2・DEX1を同時に有効化。[マージ後CI通過](https://github.com/MTE317/english-quest/actions/runs/47632684798)。Chromium 320/390pxで旧セーブ・戦闘再開・制作を再確認。[#306のGitHub Pages配信](https://github.com/MTE317/english-quest/actions/runs/47632684416) と公開版の有効設定を確認済み。iPhone Safari実機は未確認。
- 以下の各段階にある「未切替」「候補」は当時の状態。現行範囲は[仕様索引](specs/README.md)、検証の残件は[未解決事項](specs/OPEN-ISSUES.md)を参照。
- **R0・R1完了**。[#290](https://github.com/MTE317/english-quest/pull/290) と [#292](https://github.com/MTE317/english-quest/pull/292) はmain反映済み。[CI修復の検証](../game/verification/roadmap-ci/README.md)／[装備経済の検証](../game/verification/economy-r1/README.md)。
- **R2完了**。[#293](https://github.com/MTE317/english-quest/pull/293) はmain反映済み、[CI成功](https://github.com/MTE317/english-quest/actions/runs/47621888813)。道具屋・工房の48件表示、町取引の保存失敗、1千/5千/1万点を[検証済み](../game/verification/inventory-r2/README.md)。#291の製作可能フィルターを維持。
- **R3完了**：[PR #294](https://github.com/MTE317/english-quest/pull/294) はmain反映済み、[PR側CI成功](https://github.com/MTE317/english-quest/actions/runs/47622870048)。110件の持ち方候補、UID／原個体を保持する町移行、旧遠征の維持、未知IDの隔離、旧再抽選表、固定と候補の分離を追加し、[世代0とテスト用世代1](../game/verification/equipment-r3/README.md)を検証。公開世代0のままで、新しいマスターや効果を発動させていない。
- **R4基盤、main反映済み**：[PR #295](https://github.com/MTE317/english-quest/pull/295)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47623734118)。[50職×6レベル、武器と装備比較、旧遠征継続、町移行](../game/verification/dex-r4/README.md)。全1,187テスト、Chromium 320/390px。
- **R5基盤、main反映済み**：[PR #296](https://github.com/MTE317/english-quest/pull/296)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47624437856)。[27技能・付随DEX参照、18奥義の実行、旧途中MP、習得と表示](../game/verification/skills-r5/README.md)。全1,199テスト、Chromium 320/390px。
- **R6a基盤、main反映済み**：[PR #297](https://github.com/MTE317/english-quest/pull/297)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47625297748)。[系統別抽選・出現の目安・エッセンス7変換・生値と由来](../game/verification/affixes-r6/README.md)。公開付与0。1,207テスト、Chromium 320/390px。
- **R6b main反映済み**：[PR #298](https://github.com/MTE317/english-quest/pull/298)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47626079552)。[残り7効果、共有上限、図鑑の開示制御](../game/verification/affix-combat-r6/README.md)。全1,216件、115モジュール、Chromium 320/390px。通常正解MP10%は維持し、装備等の追加枠5%と区別。
- **R7a main反映済み**：[PR #299](https://github.com/MTE317/english-quest/pull/299)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47627030200)。[749定義・129点の追加・固有一回・素材監査](../game/verification/individual-r7/README.md)。全1,222テスト・Chromium 320/390px。公開武器盾123レシピは入手元を照合済み。他部位15件・調合6件の素材が不足。
- **R7b保存、main反映済み**：[PR #300](https://github.com/MTE317/english-quest/pull/300)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47627927494)。[v3→v4の町切替](../game/verification/individual-r7/README.md#r7b--セーブ形式と容量)。新規・旧遠征・町帰還・全滅・失敗と再試行を分離し、Chromiumで装備1万点と学習1,500語を保持。旧クライアント再読込は拒否。
- **R7c素材供給、main反映済み**：[PR #302](https://github.com/MTE317/english-quest/pull/302)。[MAP1〜5の入手元](../game/verification/individual-r7/README.md#r7c--map15の素材の不足解消)。装備15・調合6を修正。公開予定253レシピの素材入手元不足0。同じ施設Lvと費用、実際の制作・調合・再読込を確認。
- [#301](https://github.com/MTE317/english-quest/pull/301) は当時は設計のみ。後続 #334／#340／#349 で防具世代1を導入し有効化。
- **R7d武器系統整理、main反映済み**：[PR #303](https://github.com/MTE317/english-quest/pull/303)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47629679348)。[通常特性の重複除去](../game/verification/individual-r7/README.md#r7d--武器カテゴリーと個体技能の効果を分離)。基礎性能・依存・属性・速度と個別効果・技能は維持。旧戦闘を継続し、町の表示・MP・おすすめと整合。全1,236件、Chromium 320/390px。
- **R8a旧タブ対策、main反映済み**：[PR #304](https://github.com/MTE317/english-quest/pull/304)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47630558607)。[同一ブラウザーでv3の旧タブが書き戻す問題](../game/verification/individual-r7/README.md#r8a--開いたままの旧タブの保存)を再現し修正。v4の正本を分離、旧クライアントの誤上書きと二重受領を避ける。
- **R8初回対比較**：[同条件24行](../game/verification/world-progression-v2/r8-default-paired.csv)。全45踏破は8/12→12/12、問題数は平均3,649→3,016。制作41.1→3.75回、残Gは約2.2倍。この比較時点では未切替。
- **R8追加、main反映済み**：[PR #305](https://github.com/MTE317/english-quest/pull/305)・[CI成功](https://github.com/MTE317/english-quest/actions/runs/47631467776)。[別編成・支出と資源](../game/verification/world-progression-v2/README.md#r8-編成を変えた追加比較)。物理と魔法寄りはともに4/4全踏破。追加の費用を使う秋2本の残Gは270,270→184,490。施設投資を除くと588,270→872,490で、恒久施設への支出と周回後の余裕を区別。現時点では価格・報酬を動かさない。旧／新規則の実逃走→再読込→勝利精算を確認。
- **R8★7の最終比較**：制作優先の3周で★7防具3種、調合優先の同一条件は初回踏破後の追加1周で★7薬2個。特上の使い先で選択が分かれる。価格・報酬は変更しない。
- **R9公開手順**：[統合仕様と切り戻し](specs/integrated-rules-release.md)。Chromiumの実設定・新旧セーブ・MAP1・工房の確認と、旧規則のテストの維持。iOS Safari実機・大きな複数バックアップは未確認。

## マージ済みと実装済みの区別

| 根拠 | 状態 | 再利用・実装方針 |
| --- | --- | --- |
| #273〜274 | MAP1〜5、旧セーブ、報酬・生息情報が稼働 | 現行の進行条件・保存・研究教材を基準にする。直近変更を入れた後は再測定 |
| #275〜277、#280 | 盾・サブ、二刀流パッシブ、施設案内、盾技能が稼働 | 互換判定・技能のセット条件を再利用。DEF盾打ちは強化・バフ込みで検証 |
| #285〜287 | 一括売却・大量装備ドロップと戦利品表示・所持品48件ページ分割が稼働 | 新規抽選は #286。売価・分解・工房等の性能は後続 |
| [#278/#281](design/dex-job-rebalance/retuning-report.md) | 設計のみ | 50職の `proposal.json` v2。初案とv2を重ねて適用しない |
| [#279](design/equipment-balance-20261206/REPORT.md) | 設計のみ | 武器・両手補正の比較。個別の持ち方は#289のID別表を照合。適性・技能の要求は武器カテゴリ単位（[武器熟練度は廃止](specs/weapon-mastery-retirement.md)） |
| [#282/#283](design/skill-balance-audit-20261206/retuning-report.md) | 監査・調整設計のみ | #282は根拠、#283は技能ID別差分。既存の条件・対象・副効果を不必要に置き換えない |
| [#284](design/loot-economy-20261206/REPORT.md) | 費用・回収の設計のみ | 売価・強化費・再付与費・分解D2の出発点。全勝・平均条件の試算と実プレイを区別 |
| [#288](design/enchant-essence-20261206/REPORT.md) | エンチャント・エッセンス設計のみ | 工房の効果倍率は **1.00〜1.30** を採用基準（#284の旧倍率と混ぜない）。#284は費用の出発点 |
| [#289](design/individual-equipment-20261206/REPORT.md) | 武器・盾749件のマスター案のみ | #288の既存361件とIDで突合し、固定・固有・共通・未実装ハンドラーを検査。設計CSVを現行CSVへ直上書きしない |

## 順序と完了条件

| 段階 | 状態 | 依存・完了条件 |
| --- | --- | --- |
| R0 CI・統合差分 | main確認済み #290 | 5失敗の再現→修正→全テスト。新規開始・町→戦闘→帰還・再読込をブラウザーで検証 |
| R1 経済 | main確認済み #292 | R0通過。単品／一括売却の同額、工房素材売価、D2低★上限、一度限りの資源回収、失敗強化の投入も記録。旧品に推定返還を付けない。学習粉案は石1/2/3と二重受領防止を別確認 |
| R2 大量在庫・保存 | main確認済み #293 | R1の処分UI・工房・保存失敗を1千/5千/1万件で検証。一括分解の在庫・資源移動はR1で一括化済み。旧データと保存失敗からの再試行を確認 |
| R3 互換・共通スキーマ | main確認済み #294（公開世代は未切替） | UID不変、個別hands、固定・固有・共通、raw値・生成世代。戦闘／遠征／全滅の復元経路と2回ロードを検証 |
| R4〜5 DEX・武器・技能 | R4/R5 main反映済み | R3と同じ統合ブランチ。#281／279／283。表示・両手・各手の計算・おすすめ、既存技能・盾打ち・継承を一致させる |
| R6〜7 付与・マスター・供給 | R6〜7 main反映・候補機能検証済み | #288／289をID別統合。未実装IDを抽選しない。固定値／共通上限／固有確率／旧個体を検証し、図鑑の未遭遇情報を保護 |
| R8 MAP1〜5 | main反映／最上位調合追試済み | R1〜7統合後。正答率70/85/100% × 四季 × 代表編成・装備構成、同シード基準比較。敗北・撤退・復帰・補給・育成・学習込み |
| R9 統合仕様の有効化 | [#306](https://github.com/MTE317/english-quest/pull/306) main反映済み | 実設定・旧互換・ブラウザー検証済み。配信反映・実機は別途確認 |

## 採用前の判断・計測（履歴）

- ★7向けの第3段階15系統中11系統が未供給（防具9・調合4へ影響）。#288の7素材変換案と#289の供給表を先に突合。既存の到達可能な素材へ寄せるのを優先し、新しい変換ルール・新素材・解禁の大幅変更は別途合意を得る。
- 旧品を全て新マスターに当てるのではなく、持ち方の変更があるIDを列挙し副装備の退避を同一取引にする。進行中の戦闘は旧ルールで完了できるか検証し、無理なら影響と代案を提示。HP全回復や効果補填の重複は不可。
- #284のMAP1等重み・全勝試算は旧売価の全売却15,727G、提案535G、直接戦闘G 3,771G。実プレイの実収入ではない。装備売価だけを先行させず、分解と一緒に実ゲームで検査。英作文・チャンクの価値を残し、目的の石／粉について学習と選別・分解込みの周回時間を比べる。
- 章の状態を次回更新。長時間試験中は実行ID・開始・ログを作業記録に残す。同じ調査中に別の編集を走らせない。マージ待ちは「main確認済み」と区別する。

## 最終切替前の保存容量試験

- 旧遠征と復元用写しに、学習履歴・強化済みの装備1万点を組み合わせる。通常帰還と全滅の後、戦闘・装備の両世代を町で切り替える。
- 原本の2番目の書き込みに失敗するケース、最後の本体書き込みだけが失敗するケースを別々に再現。リロード前後の生セーブ、同一UID、学習履歴、再試行の一回性を照合する。実ブラウザーのオリジン容量測定と、書き込み失敗を注入した試験を区別する。
- 保存形式v4を旧v3クライアントで読み取り専用として扱い、上書きしないことを確認。容量不足の場合は同一の切替前原本を重複保持しない手段を検証する。先に作成した別世代の復元原本は消さない。
