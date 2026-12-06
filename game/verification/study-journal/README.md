# 学習日誌のブラウザ確認

`browser-smoke.cjs` は独立した Chromium コンテキストにテスト用パーティーを作成し、次を確認する。

- スマホ幅390px・デスクトップ幅1280pxで横方向のはみ出しなし
- 7種類の学習内容、15分増減、30分・1時間セット
- 60分登録 → ガチャ1回 → 粉受取 → 回数消費
- 週別・月別のグラフ、時間編集後の不足分調整、再読み込みでの保持
- 町の施設・ナビゲーションが学習日誌に置き換わり、訓練場リンクがない
- 3タブの表示分離、キーボード切り替え、選択タブの再読み込み維持、未送信入力の保持
- ガチャ結果モーダルの素材表示、閉じる・Escape、保存失敗時に表示も消費もしないこと
- ページ内JavaScriptエラーなし

実行例（リポジトリ直下でHTTPサーバーを起動、別ターミナルで実行）：

```sh
python -m http.server 8765
```

```sh
PLAYWRIGHT_PATH=/path/to/playwright CHROMIUM_PATH=/path/to/chromium node game/verification/study-journal/browser-smoke.cjs
```

通常のPlaywrightをインストール済みなら2つのパスは省略可。BASE_URLでサーバーURLを指定できる。画像は `/tmp/study-journal-mobile.png` と `/tmp/study-journal-desktop.png` に出力。

2026-12-06：上記操作をChromiumで確認済み。iPhone Safari実機は未確認。
