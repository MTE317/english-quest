# STEP7 表示経路の確認

基準: main `5c306bd8c1bf8c4b933ce6b800a8ca927aa29cad` に実装中の統合差分を加えた作業ツリー（計測時点）。本番のセーブや公開サイトは操作しない。

リポジトリルートでHTTPサーバを起動し、次を実行する。Playwright Core および Chromium を使用する。

```sh
python3 -m http.server 8860 --bind 127.0.0.1
# 別のターミナル
CHROMIUM_PATH=/path/to/chromium BASE_URL=http://127.0.0.1:8860 \
  node game/verification/enemy-redesign-ui/browser.cjs
node --test game/tests/enemy-redesign-ui.test.js game/tests/battle-enemy-detail.test.js game/tests/battle-entrance-art.test.js game/tests/enemy-sprite.test.js game/tests/monster-action-discovery.test.js
```

## ブラウザ試験

新規パーティーで通常の出発・戦闘画面に入り、特殊状態、予告、形態、退場、派生体の**UI専用フィクスチャ**を戦闘セーブへ設定して実際のページから再開する。320px・390px（スマートフォン相当）と1280pxで、退場体の非表示とDOM添字維持、合体画像2枚、現行ターゲット選択、未発動情報の非開示、観測済みパッシブの敵詳細・町の図鑑表示、巻き戻し時の記録保持、横幅のはみ出しなし、ページ例外なしを確認した。結果は `results.jsonl`。実機スマートフォンや実戦の全特殊行動発動の証拠とは区別する。

## 実エンジン・単体試験

新規UIテストは公開対象の通常敵の初期障壁を実エンジンで発動させ、効果・ログ・初回操作前の観測・敵詳細への反映を確認する。また派生個体の図鑑分離、退場・8枠の表示、専用画像なしのフォールバック、観測の保存・再開・巻き戻しを専用テストで確認した。

画像対応状況の全33配置は [graphics-implementation.md](../../../docs/design/enemy-redesign-20261230/graphics-implementation.md) に記録。描き下ろし31点は未制作であり、既存画像と識別ラベルを使う暫定対応。
