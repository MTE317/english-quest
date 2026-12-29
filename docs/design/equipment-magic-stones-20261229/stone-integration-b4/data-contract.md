# データ・装着・制作・セーブ仕様

## 1. 静的データと実行データの分離
V2 candidateを唯一の表示値マスターとする。effect定義（id, category, values[3], unit, target, exclusive, group_specific, unlock_star, fixed_physical/fixed_magic_bonus等）とrank定義（low/mid/high; cost=1/2/3; min_star=1/5/9）からitem IDを生成する。42系統×5×3=630、21共通×3=63、合計693。IDは `gem_{group|all}_{effect_id}_{low|mid|high}`。固定名をID扱いしない。マスターの重複・未知値・不足・不正な品IDは起動時/CIで検出。レシピは#959のitem_id→選択可能な材料配列・gold。効果の値を品別JSONやセーブに二重保存しない。
- 刀剣 blade: sword, greatsword, katana, dagger / 強襲 assault: axe, hammer, fist / 間合い reach: spear, scythe, whip / 射撃 ranged: bow, gun / 術具 focus: staff, tome, instrument, fan。
- 素手は**装備なし（専用石不可）**を暫定採用。拳武器ありはassault。既存素手と拳の挙動が異なる限りこの区別を維持し、A側が拳統一を正式決定した場合だけ一箇所のmapとテストを改訂。
- `progressStar` は既存メイン攻略解放段階で合法的にアクセス可能になった最高★（初期1、最大12）。発見・踏破自体、現在のダンジョン、所持装備★、キャラLvではない。既存正規解禁の一元関数から導出し、解放済みの帯へ逆戻りプレイしても低下しない。マップ分岐・任意ボスの高★・デバッグだけを進行根拠にしない。1〜4容量2/5〜8容量3/9〜12容量4。
- 個別効果とランクのmax解禁★を制作・装着双方で確認。種族系は該当種族の敵図鑑登録、または購入済み生息情報に該当種族が正式掲載されたことを確認（未購入/未公開データを使わない）。素材初出下限は図鑑案内/モデルの到達性であり追加の装着・制作ゲートではない。全材料を合法に所持したなら別地点で先に入手しても可。

## 2. 永続状態（論理スキーマ）
- `magicStoneV1={schemaVersion:1,nextUid:positiveInt,instances:[{uid:"ms:...",itemId,ownerMemberId:null|string,slotIndex:null|0..3}]}`。uidはセーブ内で一意、単調採番、再利用なし。未装着在庫はowner=null。装着品を別配列にコピーせず、所有者・slotで導出。UIは品IDで未装着数と装着先を集約、同じ品の複数個を正しく表示。
- 1実体=1所属。キャラごと同一effectはランクやgroupを跨ぎ1個。element(8), race(18), proc(16), pursuit(4)各1。物理3等、別effectで排他なしは併用可。rank cost合計<=capacity、slot位置は容量とは別（UI表示順）。主武器群のみ判定し、副武器・盾・品質・武器★・二刀で増枠なし。
- `expeditionStoneSnapshot` に戦闘/遠征開始時の各memberのuid/itemId/effectId/rank/group・装着時の契約版を固定。スキル/装備/職の既存適性は行動ごと既存規則で検証、魔石による習得の迂回なし。町の変更のみ許可。遠征先での装備変更・付替え・制作・再開再抽選は拒否。ゲームに既存の装備変更許可が残る場合は魔石適合を変化させない設計に統合するまでその操作を提供しない。
- 進行中の新セーブはsnapshot/Root・乱数・対象安定ID/予約/異常instance/巡予算/資源台帳を同一save transactionで保存する。旧セーブ変換は不要（初期化方針）。新セーブ破損・将来版は黙って消去せずエラー、未知itemIdの効果はfail closed、所有物は診断表示して隔離し修復誘導。新ゲーム初期在庫は空（追加初期支給はA側のチュートリアル決定待ち）。

## 3. 町のコマンド（全て原子的）
`craft(itemId, recipeIndex, qty, requestId)`、`equip(memberId,uid,slot,requestId)`、`unequip(uid,requestId)`、`swapWeapon(memberId,weaponUid,confirmedReturnUids,requestId)`、`transfer(uid,from,to,slot,requestId)`。
1. 状態版、場所、requestId、現物/素材/G、正規レシピ選択、ID、数量正整数、進行/種族、武器装備可否、移動後の排他と容量を**全件**検査。代替レシピは一種類選択し、材料一部だけを混ぜない。1回のqtyは全品同じレシピ。料金・数量の整数加算オーバーフローを拒否。
2. 不成立なら状態・ゴールド・素材・uidカウンタ・装着先を変更しない。成功なら材料+Gをまとめて減らし、qty個の一意uid発行を同一トランザクションで完了。クラフト時の自動装着なし。配分・移動は無料。
3. 装備変更プレビューで不適合の正確なuid一覧を表示して確認。キャンセルは変更なし、確認リストが古い場合は再プレビュー。確定後に不適合専用品のみowner/slot=nullへ戻し、共通と適合石は残す。枠/排他超過の付替えは明示的な交換操作でしか解決せず勝手に捨てない。転職も変更後の主武器に対して同じ処理。
4. 再送・連打・保存復帰で同じrequestIdは同じ結果を返し二重消費/増殖なし。UIはプレビューと確定で同じvalidate/quote関数、確定時はサーバー相当の状態再検証。新しい取引は新しいID。
5. 魔石の売却・分解・ランク変換、新たな石交換機能は未承認。A側で供給/価格が定まるまでは制作・装着・返却だけ。既存装備の売却/分解と石の在庫を混ぜない。

## 4. UI契約（UI3/4/5の担当と統合）
工房制作一覧: effect・rank・group・容量・解禁理由、所持/必要素材とG、主/代替レシピ、入手場所（未発見はネタバレ制限）、制作可能数、作成後在庫。キャラ装着: 使用/最大容量、主武器group、装着中/在庫、排他/条件/能力対象を説明、装備変更の返却対象。図鑑: 63系統を基本単位にランクと品の派生を表示し、敵固有素材の実入手先を明示。新UIのID/表示値は同じマスター。旧エンチャントUI、旧手動強化/抽選UIと重複させない。
