# 装備・魔石再設計：UI先行整備（STEP UI-1）

対象は English Quest の装備・工房・図鑑・戦利品などの画面。現行 main `9022cb9` と #957 のマージ済み設計、#958・#959 の未マージ候補を確認。**このPRはUI設計と独立試作のみ。現行ゲーム・セーブ・戦闘・報酬に変更はない。** #958/#959 や後続の A-2（装備品質数値）と同じ実装ファイルは編集しない。

[独立操作試作](preview.html)（リポジトリのルートで `python3 -m http.server 8000` を実行し、`http://localhost:8000/docs/design/equipment-ui-20261229/preview.html` を開く）。既存のゲームCSSと画像を再利用する（魔石アイコンは旧素材画像の仮置き）。試作はブラウザ内のメモリだけで動作し、実際のゲームの保存キーにも通信にも触れない。容量・費用・素材については #957/#959 の候補例、装備比較は #957 の例（重量・速度・所持数は仮値）。63効果693品および全844装備の本番データは未接続。

## 先行する画面と操作

### UI-1：パーティーと工房の試作（このPR）

- パーティー：仲間 → 装備／魔石／スキル。魔石は主武器ではなく仲間に装着する。6人の選択、使用容量／上限、装着中／所持、効果、ランク、適合グループを一覧にする。非適合・解禁前・容量不足・同効果の重複・所持不足は理由付きで操作を止める。所持数は装着中の他人の分と区別し、無料着脱。
- 武器交換：★＋品質・重量・速度・能力値比較を表示。品質は今までの強化値と混同しない。互換性が変わる場合の返却対象を交換確定前に確認し、共通魔石と適合石は維持する。
- 工房：魔石制作（武器系統、カテゴリ、効果、ランクの順で絞る）と分解。制作は完成品1個、ごとの原石、刻印石、触媒、固有素材、所持/必要個数、G、解禁条件、効果を表示する。複数レシピは選択式。複数の代替レシピを混用しない。不足理由と入手先を表示。未遭遇・未購入の情報を漏らさない。試作は炎の15品だけを制作可能、共通節魔は装着確認用。UI-2で全品接続。
- 試作の★切替は3段階の容量・解禁表示確認専用。値を下げたときの返却は試作内部の整合用で、本番に攻略段階を下げる操作は追加しない。

### UI-2：実装接続と旧UI置換（装備・魔石データ契約確定後）

| 画面 | 現行実装・確認対象 | 置換方針 |
| --- | --- | --- |
| パーティー | [party-page.js](../../../game/js/pages/party-page.js)・[equipment-picker.js](../../../game/js/ui/equipment-picker.js)・[equipment-effect-display.js](../../../game/js/ui/equipment-effect-display.js) | 装備・魔石のタブを分け、旧ランダム付与一覧を装備の固定性能と魔石に分離。品質比較・必要Lv・重量・ジョブ適性・保護を維持 |
| おまかせ装備 | [recommended-equipment-dialog.js](../../../game/js/ui/recommended-equipment-dialog.js)・[recommendation-roles.js](../../../game/js/recommendation-roles.js) | 旧付与ランクの点数表示を撤去。魔石を勝手に消費・移動せず、主武器変更による返却予定を確認。スキル制限警告を維持 |
| 工房 | [facility-view.js](../../../game/js/ui/facility-view.js)・[workshop.js](../../../game/js/workshop.js)・[town-page.js](../../../game/js/pages/town-page.js) | 強化窓口を魔石制作へ。#959の候補どおり武器分解は触媒、防具等は売却（最終仕様待ち）。装備中・保護中は分解不可 |
| 所持品・道具屋 | [storage-view.js](../../../game/js/ui/storage-view.js)・[town-shops.js](../../../game/js/ui/town-shops.js)・[storage-list.js](../../../game/js/storage-list.js) | レアリティ絞込を品質へ。魔石を素材と装備から分ける。完成魔石の売却可否は経済設計待ち。現行の装備保護・一括売却除外、ページ分割は維持 |
| 装備図鑑 | [equipment-catalog-view.js](../../../game/js/ui/equipment-catalog-view.js) | 銘柄を+0〜+3で重複登録せず、入手済み最高品質と各品質の基礎値を確認できるようにする（開示・登録ルールは仕様確定待ち） |
| エンチャント図鑑 | [enchant-catalog-view.js](../../../game/js/ui/enchant-catalog-view.js)・[town-page.js](../../../game/js/pages/town-page.js) | 魔石図鑑へ置換。63効果を起点にランクと武器系統を選択。実装品693種を初期全件表示しない。種族の解禁・素材の開示を共通判定 |
| ダンジョン情報・戦利品図鑑 | [guild-habitat-view.js](../../../game/js/ui/guild-habitat-view.js)・[loot-catalog-view.js](../../../game/js/ui/loot-catalog-view.js)・[dungeon-loot-profile.js](../../../game/js/dungeon-loot-profile.js) | 旧エンチャント傾向や刻印指定は本体の廃止に合わせて撤去。実際の素材産地・狙える武器等を表示。装備カテゴリ傾向を残すかはドロップ最終仕様に従う |
| モンスター図鑑 | [monster-catalog-view.js](../../../game/js/ui/monster-catalog-view.js)・[monster-catalog-details.js](../../../game/js/monster-catalog-details.js) | 敵固有素材を図鑑のドロップ欄に追加。購入だけで敵名・固有画像等を解放しない。既存の討伐段階の開示を維持 |
| 出発／戦闘間 | [adventure-effects-view.js](../../../game/js/ui/adventure-effects-view.js) | 旧刻印指定を撤去（刻印素材自体は制作候補なので区別）。装備探索・星運は新品質経済の確定後に表示・消費を接続。共通3枠・出発時決済と効果更新を維持 |
| 戦闘報酬・遠征精算 | [victory-view.js](../../../game/js/ui/victory-view.js)・[current-run-view.js](../../../game/js/ui/current-run-view.js) | 品質表示と同銘柄/同品質の集約、敵固有素材のアイコン・個数、初踏破・帰還の説明。実際の確定報酬だけを表示 |
| 手帳・デバッグ | [records-page.js](../../../game/js/pages/records-page.js)・[debug-page.js](../../../game/js/pages/debug-page.js) | 強化石の優先消費設定・強化素材の付与ラベルを撤去。新しい素材は正式マスターから生成。セーブ管理と学習設定は残す |

### UI-3：切替後の旧画面整理・検証

- 旧付与・レアリティ・強化の表示、選択状態・URL導線・関連CSS（enchant.cssなど）、無効なモーダル、旧エンチャントの導線・文言を参照グラフと回帰テストで確認して除去。真に共有の効果表示、技能強化、ステータスや状態異常のアイコンは残す。
- 現行V4で遊べる途中のmainから機能を先に消さない。正式切替と旧UIの削除は同じリリース単位で行う。旧比較・過去資料は現行ゲームの依存から分け、検証が不要と判断できるもののみ削除。
- **新規開始前提**：旧ゲーム進行・装備個体の変換・救済・旧素材払い戻しは作らない。独立した単語学習/SRS/設定、学習日誌等の既存の保護契約を引き続き守る。古いセーブを無断消去・上書きしない。セーブ世代変更と初期化の入口は本体側と同時に実装。
- スマートフォン320/390/520px、キーボード、フォーカス、6人・693品・844銘柄の検索ページング、容量境界★1/5/9/12、武器/ジョブ変更、2刀流、特殊効果排他、遠征中の変更禁止、所持・支払い不足、保存失敗時ロールバック、確定前の確認、ネタバレ開示、同品質の比較、全報酬の集約を確認する。
- 本体を切り替える時は `npm --prefix game test`、`node --experimental-vm-modules scripts/check-game-modules.cjs`、既存のブラウザ回帰、★1〜12通し検証まで実施する。

未決定：品質数値と抽選・全ドロップ配置、魔石素材の最終費用と供給、武器以外の分解・品質上昇素材・完成魔石売却、図鑑登録・開示、最終セーブ世代。これらは他の設計PRと整合後に確定する。

## UI-1の検証

- `node --test docs/design/equipment-ui-20261229/preview.test.cjs`：4件成功。DOM操作fixtureで容量、重複、不適合、所持数の移動、制作の決済と拒否、代替レシピ、比較表示、保存・本番との分離を確認。
- `node --experimental-vm-modules scripts/check-game-modules.cjs`：現行241ブラウザモジュールのリンク成功。
- Chromium本体が存在しない実行環境だったため、実ブラウザでのレンダリング・320/390/520pxのスクロールテストは未実施。正式接続前に確認する。
- 本PRは docs のみなので既存の Game Tests ワークフローの対象外。本体変更時には全テスト・ブラウザ検証・CIを行う。
