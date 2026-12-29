# STEP B-5.1 — 魔石基盤実装
#969 のマージ済みB4契約を、V2候補の生成マスター・現行の町取引・現行v5保存に接続する。A6-1の固定装備は独立、旧エンチャント・戦闘動作・装備ドロップ・UIは変更しない。新石を戦闘で発動させるのはB5.2以降、素材・工房UI等の公開はB5.5。

- 生成: `python3 tools/generate_magic_stone_foundation_v1.py [--check]`。V2の63効果・189ランク・42×5×3+21×3=693品、B4判定850×63+NORMAL。未知技能→N。テーブル上の許可は実発動許可ではない。ゲームロード時にdesign docsをfetchする必要はない。
- 容量はDルートの `worldDiscovery.kindByKey === main` と開放済み転移石のリージョン・入口/seenを突き合わせた最高★。任意高★・未公開・他地域の見かけ上のseen・装備★・Lv・現在の行先を除外。旧比較用地図は1扱い。種族は図鑑登録と購入済み生息情報の正式な公開投影のみ。現行の未遭遇枠は仮名/伏せ表示のため解禁しない。
- 公開遅延ロード入口: `GameSession.quoteMagicStoneCraft/previewMagicStoneChange/executeMagicStoneCommand`（async）、戦闘判定表は `loadMagicStoneSkillGuards()`。UI公開前でも正規の呼び出し口から到達可能にし、起動時には重い技能判定表・町モジュールを読まない。
- 町API `executeTownMagicStoneCommand(session,data,{type,requestId,expectedRevision,...fields})`。craft/equip/unequip/transfer/swapWeapon/changeJob、quote/preview共通。実装は現行 `GameSession.transactTown` の作業コピー・保存成功時のみ確定を利用。新設のreceiptはrevision順で保持し、同ID同操作は既存結果、異操作/古いrevisionは拒否。現物ID ms:1…、容量1/2/3、同effect/4排他、主武器のみ・裸手なし、種族・解禁・所持を確認。異groupの専用石のみ明示返却、共通残留。試作段階の安全策として、旧UIの取引で専用石装着中に主武器が変わる操作は拒否し、専用APIを利用すること（UI側が確認フローを接続するまでは旧UIでの同group武器変更も拒否する）。転職処理は既存 changeJobAndRecommend の作業コピーで行う。
- レシピ #959 は未マージなので本番 `data.magicStoneRecipesV1` を未設定にしてcraftは拒否。確定後、693全品のvalidated catalogを導入する。今は代替選択・正数量・G/素材・原子処理・欠品/再送を合成テスト素材で検証。制作qtyは一取引1000上限（安全な操作単位、総所持限度ではない）。素材の率・数量・価格の正式値は未変更。
- createNewGameで新規空ledger、既存v5の無項目はそのまま許容（旧資産の移行なし）。新ledgerの構造破損、未知schema、重複UID/枠/欠落receiptは原本を保持してエラー。未知品IDは在庫に隔離し効果・装着対象から除外（返却可）。新規遠征はledger・主武器参照・装着UID/効果/ランクをrunのsnapshotへ固定、遠征中の台帳変更/主武器変更を拒否。主武器groupは保存した主武器参照と装備マスターからB5.2で解決。全滅時は開始時台帳を保持する。古い比較用セーブ/遠征の無項目は許容。
- 戦闘のRoot/packet・石の効果/上限・新素材のドロップ・工房や図鑑の表示・最終旧仕様撤去は未実装。実経済や戦闘難易度は評価していない。
- ローカル `node --test game/tests/magic-stone-foundation.test.js` は10テスト合格（全件照合、693×12×5群＋素手境界、保存失敗・再送など）。CIは実町adapter・既存save回帰も実施する。公開切替はしない。
