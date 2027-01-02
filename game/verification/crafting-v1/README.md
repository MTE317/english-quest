# STEP9-6〜9-10 装備制作統合検証（公開禁止）
検証起点: #1137 `80fbf186ee7a6059188daa878e3d0ea422d20d5c`; 検証用の積み重ね #1138〜#1141。
公開版の初期値・HTMLの呼出・保存先は変更していない。実ユーザーのセーブを書き換えない。旧公開版が稼働中のため、品質0の内部互換スロット・旧公開版の装備抽選・保存検証は必要であり、削除は公開切替後の別工程。

| STEP | 内容 | 既存仕様 |
|---|---|---|
| 9-6 | 工房、制作済み履歴、所持/必要数、即時図鑑登録 | 1499品、194先行、魔石UI、全経路・費用を維持 |
| 9-7 | 直接装備報酬の旧表示を制作モードで除外、素材分類と開示 | 123地点、初回入手/5討伐+既知地点の秘匿を維持 |
| 9-8 | 新素材494品の名称衝突監査、既存承認済み絵柄へのモチーフ割当・カラー変種 | 943素材全体で新名称衝突なし、旧画像マスター不変。新規に494枚描き下ろしたものではない |
| 9-9 | 探索支払と希少種の実処理・表示一元化、必須遠征フラグの検査 | 869敵★組・56希少種生息、価格/率/保護数を維持 |
| 9-10 | 実画面、保存・バックアップ、制作取引、戦闘再開と公開対照 | 制作モードはローカル検証のみ |

## 実行
```sh
node game/verification/crafting-v1/material-icons.mjs --check
node --experimental-vm-modules scripts/check-game-modules.cjs
npm --prefix game test
npm install --prefix /tmp/eq-craft-browser --cache /tmp/eq-npm-cache --no-audit --no-fund playwright-core@1.65.2 @sparticuz/chromium@158.0.0
# disposable localhost only. Run server and runner on the same computer.
python3 game/verification/crafting-v1/preview-server.py --port 8765 &
NODE_PATH=/tmp/eq-craft-browser/node_modules node game/verification/crafting-v1/browser.cjs
```
Browser harness uses Playwright isolated temporary browser contexts and a localhost-only test server rewriting the page entry module exclusively for a dedicated context header to pass the existing four opt-in loader flags. It does not change any public page source or open the deployed URL. The town transaction fixture injects recorded test-only stock/G to guarantee the shop/craft/backup path; it is **not** evidence of natural availability. Separate starter encounter runs create actual default party through UI, answer real questions correctly, preserve pending-question/resume state, and settle a genuine return once. Results report width and conditions. CI runs 320/390/1280 CSS px Chromium, not physical iOS/Android. Human device review and balance verification are still separate.
 
STEP10 must evaluate actual earned availability/competition, compare same seeds after final integration, and preserve draft-only state. Game balance candidates remain proposals.
