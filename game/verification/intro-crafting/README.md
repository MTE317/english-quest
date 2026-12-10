# 草原・井戸の実装検証

基準main：`aeeecc6045538233ac1f00216d07615cf1711375`。
[#459設計](../../../docs/design/map1-equipment-economy-proposal.md)のうち序盤39レシピを対象とした。全滅時70%案と無料蘇生は採用せず、現行のまま。残り25レシピ、新規の剣3本、獣群の谷やMAP2以降、固有SR・新道具はここでは変更しない。

```sh
npm --prefix game test
node --experimental-vm-modules scripts/check-game-modules.cjs
node game/verification/intro-crafting/settlement.mjs 120
# リポジトリ直下をHTTP配信し、Playwright CoreとChromiumを利用可能にして実行
BASE_URL=http://127.0.0.1:8769 node game/verification/intro-crafting/browser-smoke.cjs
```

収支確認は**草原3勝後に通常帰還した場合に限定**し、実際の編成抽選、戦利品処理、工房の支払い条件を120個の種で比較。勝利自体は固定し、勝率・プレイヤー全体の到達率は測っていない。何か1点は旧・新とも120/120。既定6人の標準武器のいずれかは旧120/120、新118/120。新案の実際の制作には武器用採取が残るため、旧方式より必ず作りやすくなるわけではない。羽の費用、連戦中の消耗、全滅後の治療、新規ドロップの長期収支はこの比較に含めない。

Chromiumの320px・390pxで、実際の勝利画面の採取表示、帰還で得た素材から鉄の剣を制作し再読込、工房でのE→E+の刀表示を確認。実機では未確認。自動テストでは旧E（未所持・未制作）と旧遠征、新規の正規支払い、全滅／羽帰還と精算重複の防止を確認。工房の更新と混在しないようにブラウザモジュールのURLも揃えた。
