# 段階1：装備入手・鍛冶・旧セーブ

- Chromium 390px：町から新規に6人を作成し、初期装備24点のUID重複なし・コモン+0を確認。道具屋で道具の購入・売却、工房で制作した装備の売却を確認。装備中の品と武器購入は表示されない。
- ★12制作は工房Lv11・所持金・第4段階エッセンスだけを用意する検証用セーブ。UIで解禁と装備比較を確認し、制作後に素材が消費され、装備が倉庫に現れることを確認。
- 川沿いの草原に出発し、通常攻撃で出題に正解。闘技場の画面も起動。操作は表示用検証であり、全MAPの通しプレイや実機Safariではない。
- [初期装備と旧セーブ](../starter-equipment/README.md)の追加検証：確認前配布なし、旧単位の換算、倉庫品の再利用、補償の二重受領なし、遠征から町への帰還・全滅復元。
- Node全985件中982件成功。変更前と同じ既存3件（旧戦闘保存・旧依頼精算・旧ルーン返還）が失敗。店売り・制作の基準価格やドロップ率の変更はこの段階に含めない。

```sh
node --test game/tests/*.test.js
# 別プロセスで python3 -m http.server 8771
NODE_PATH=/path/to/test/node_modules CHROMIUM_PATH=/path/to/chromium \
  node game/verification/equipment-foundation/browser-smoke.cjs
```
