# 大規模改革後の旧仕様・不要コード整理（2026-12-31）

基準main: [c5ed256](https://github.com/MTE317/english-quest/commit/c5ed25669f7c791a9d4be6dc41499874c7305fed)（#1039〜1041統合後）。先行の [12/19整理台帳](legacy-retirement-audit-20261219.md)、[現行保存契約](../specs/current-release.md)、[固定装備・魔石の仕様](../specs/fixed-equipment-magic-stone-release.md)、[12/30総合監査](integration-final-audit-20261230-results.md) を再利用。新しい敵・技能・装備・魔石の値は変更しない。公開版と比較用データを区別する。

## STEP1〜6の判定

| 工程 | 確認・整理 | 保持する理由 |
|---|---|---|
| 1 廃止仕様 | 既存の公開版否定テスト、現行ローダー、町・パーティー・戦闘・図鑑・探索の公開導線を照合。旧付与データ用の無参照図鑑ヘルパーを削除 | 旧強化・分解・調合・付与・旧職・旧敵AIは公開新規セーブで使用しないが、比較用の分岐と旧遠征の再開は別。旧名前の現行依存もある |
| 2 未使用コード | 305 JSの公開HTMLからのimport（動的なリテラルimportを含む）と、定義名・呼出元をJS/テスト/生成スクリプトまで検索。10 JSファイルから未参照ヘルパー4件、未参照ローカル2件、不要import11件を削除。7 CSSファイルの旧技能ツリー・旧装備比較・町カード説明・旧戦闘巡表示等の未参照セレクターを除去 | 名前が似た現行スキル詳細・技能アイコン・技能効果・装備重量・動的クラス、旧比較用の実際の描画は維持。保存・学習の診断ログは異常検出に必要 |
| 3 データ・アセット | 基準のGit追跡5,945ファイルからテキスト参照を棚卸し。23旧比較表と現行ロード・生成元を照合。画像・音源1,023個のSHA256重複は0。HTML→CSS→画像パス検査を回帰に追加 | 固定装備JSONはファイル名を動的に生成、肖像はgroup名、BGMは場面・地域、敵はID別の登録と描画。いずれもファイル名の単純検索では誤判定。アセット削除なし |
| 4 セーブ | 公開の固定装備・現行v5・旧セーブ拒否、保存失敗、学習保持、途中遠征を既存テストで確認 | 旧v1〜4は読まない。現行v5の出発時の能力・行動世代・ドロップ世代、専用乱数、報酬精算、旧素材保全、破損・未来版保護、複数タブを維持。#1041の旧魔石判定表URLはキャッシュ対策なので維持。実ユーザーのセーブや形式は変更しない |
| 5 テスト・検証 | 現行公開テスト、否定テスト、旧比較・生成の依存を確認。共通CIと回帰は削らない。公開CSSの参照検査を追加し、CSS変更も既存のPC/モバイル相当ブラウザCIの起動条件に含める | 484テストファイル、159 Actions定義（うち workflow_dispatch 122件）。旧実験で対象コミットに固定・一時生成したファイルへの参照などがあるため、単に現mainに同名ファイルがないことを根拠に削除しない |
| 6 仕様書 | 現行仕様の入口、885技能・敵公開、固定装備の品質・必要Lv・推薦、旧経済・調合・強化・分解の履歴ラベルを修正。旧装備選択書は [比較履歴](equipment-selection-before-fixed-release.md) にそのまま保持 | 設計判断・監査生データは消さない。現行値は公開実装・マスターを正本とする |

### 具体的な整理対象・根拠

- [#1042](https://github.com/MTE317/english-quest/pull/1042)：未参照の loadFiles, magicImprintId, sovereignPhysical, stoneSiteInfo。呼出名は現在のソース・テスト・検証スクリプトでは定義のみ。stoneSiteInfo専用の siteStoneSources importも不要。既存の siteStoneProfile と stoneProfileView など実際に使う比較処理は維持。
- battle.js の不要な6つのnamed import、trio-combat.js・enchantment-roll.js・party-page.js・drop-refresh-catalog.js の不要な5つのnamed import。呼び出し側だけを削除し、別の処理とテストが利用するエクスポートは削除しない。
- legendary-combat.js の未参照ローカル値、enemy-redesign-passives.js の未参照ID列挙を削除。実際の発動、状態・乱数・保存へ書き込む処理は変更しない。
- CSS：skill-tree/skill-node/旧skill-shop-*のうち未参照規則、equipment-confirm/equipment-changes/equipment-comparison、town-card-detail、storage-sort、monster-catalog-facts/row、battle-turn、ms-recipe-detail/ms-quote。現行の .skill-shop-icon・.skill-shop-effect・.skill-details・.skill-loadout-tab・.equipment-items の選択状態は維持。過去のスキルツリーのブラウザ計測は当時のコミットで再現する。現行の動的scene・atlas・状態アイコンを削除しない。

### 無理に削除しない技術的負債・次の判断

1. gamedata.js の LEGACY_COMPARISON_FILES / GAME_FILES と旧比較用モジュール群。現行 PUBLIC_CORE_FILES と固定装備の動的ロードは別。旧マスターを使うテストを現行値に書き換えて「成功」にしない。旧版の再現が必要な手順を固定コミットに移し、比較の必要性がなくなった段階で検討する。
2. town-page.js/party-page.js に残る旧装備UI分岐、facility-view.js の旧工房、enchant-catalog-view.js。現行固定装備以外は公開正規化時に拒否される一方、既存の比較UIテストが実際に呼び出す。旧タブでの名前付きimportと明示比較入口まで含む分離・キャッシュ切替を別工程にする。今回の未使用コード削除と混同しない。
3. encounter-legacy.js、敵行動世代・特殊機構の過去経路、遠征精算、旧魔石素材や装着を安全に返す処理。出発済み現行遠征の挙動を維持するため残す。セーブ初期化を個別に行う予定だけでは他ユーザーのデータ削除を正当化しない。
4. 現行アセット・マスターの完全な動的参照全分岐を否定することは困難。参照先、生成元、手動実行、過去の検証再現性が確認できないものは保持。現行学習の処理・保存項目そのものも変更なし。未参照の学習表示定数は今回は手を付けない。

## 測定と再現

既存の総合監査を繰り返さず、今回の差分に限定。基準63/63、JS整理後64/64（追加したCSS参照検査を含む）、全305ブラウザモジュールリンク成功。CSS整理の関連9ファイル52/52成功。ブラウザーの実機ではなく、GitHub Actionsの既存ブラウザ回帰で確認する。

新規の公開6人、★1の初戦、seed101〜104、通常攻撃正答のみ、メモリ保存（実セーブは使わない）。旧版/候補で出題行動数7/8/10/17、勝4/4、巡数2/2/2/3。HP/MP、敵の残HP、戦闘ログ、乱数、公開マスターの件数を含むJSONが完全一致。SHA256: `70f2651b3405ed0a90193692dd666d9ec4e28e7ab5a305de2fccbc4fa3745f61`。能力・勝率の一般的な分布を測ったものではない。

```sh
# <checkout> は基準コミットまたは候補コミットを展開した実際のリポジトリパス
node game/verification/legacy-cleanup-20261231/public-probe.mjs <checkout> > result.json
node --experimental-vm-modules scripts/check-game-modules.cjs
npm --prefix game run test:public
npm --prefix game test
```

現行ゲームの数値、生成データ、画像・音源、学習履歴、セーブ形式、報酬・ドロップ・進行条件は変更しない。未使用であることを説明できるものに限定する。
