# 修正候補6本の統合回帰（本番反映なし）
2026-12-28 21:48–21:52 JST、Node v24環境。環境再起動後、検証PRのhead `70e6301b41d217e1d0caf9f4253fcb2b98044ce0`（#942基準）を新規取得し、専用ローカル比較cloneに以下の各PRの変更対象を実際のGitHub headから取り出して統合（本番/PRブランチには書き込まず）。

| PR | exact head SHA | 個別GitHub CI |
|---|---|---|
| #943 | `9d371a450b1bd82c978011ad14ce55334711fe93` | 4/4 success |
| #944 | `3c2db95b7829489644ab2c66577c60cdf1790e88` | 2/2 success |
| #945 | `80ba194397eb2ddaacbb9b5b3d08ee0e2a9b84e1` | Game Tests success |
| #948 | `ce73c5839c7e5ecfad6b2acbea6b1aba0ff3f29c` | 2/2 success |
| #949 | `05a314b13c21d6b30144c6e38db6a7674d5a7ee6` | Game Tests success |
| #950 | `dc3241cfc58a2a6881a92c5c2c3574734f447427` | Game Tests success |

`node --experimental-vm-modules scripts/check-game-modules.cjs`：241モジュールlink、exit0。
`cd game && node --test --test-concurrency=3 tests/*.test.js`：**2695/2695 pass、fail0、cancelled0、skipped0、todo0、241442.5ms**。これら全6本のゲーム実装・対応テストを同時に適用したローカル結果。個別ブラウザCIと新規実UIは別の検証で、統合後の物理端末検証・デプロイは行っていない。敵能力・経済・成長・抽選率・装備性能の正式調整なし。docs #946はコード影響なし。新たな宝珠検証テストはこの統合回帰後の追加で別CI確認する。
