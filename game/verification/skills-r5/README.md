# R5 技能の統合検証

基準 main: `41c9867477e1d3f9506e815aed328bc96903148e`（#295 R4を含む）。作業ブランチ: `codex/eq-abilities-and-equipment`。公開の戦闘世代は0のまま。技能ID、習得費、前提、容量、ゲージの管理方法は変更しない。

- #283の27件（奥義21、常時パッシブ4、MP回復2）を既存レベルの確定後に適用。旧マスターを残し、同じ技能IDを旧・新の両方の遠征で使える。竜槍の鍛錬と剣の修練は、現職を問わず主武器条件が合う場合のみSTRとDEXを両方強化する。
- #281の既存DEX対応を加え、罠と撒き菱はDEX・武器威力なし。支援のSTR強化・構えを対象技能だけDEXへ併記。気功はSTR、盾打ちはDEF、魔法と回復はMAG・魔法装備補助を維持。見送り扱いの任意STR→DEX交換や、未採用の共通パッシブは新設していない。
- 魔力整流は6/8/10%、静心は4/6/8%の最大MP回復。どちらも新規則は0MPで正解時のみ。記憶の維持／命中準備と連続中断は旧設計を継続。旧途中戦闘では旧MPを参照する。

## 確認結果

- 自動テスト全1,199件、113モジュールリンク。追加12ケース：27件の全レベル47差分、実ゲーム同条件で18攻撃奥義の新旧比較、盾打ち・気功・罠の参照、料理・檄・歌・構え、正解/不正解MP、旧途中回答の再読込。
- Chromium 320/390px × 世代0/検証専用1。魔力整流Lv2表示・次LvのMP/効果表示、実際にLv3へ上げる、APが一度だけ減る、再読込、学習保存保持を[確認](browser-results.jsonl)。
- 実行：`node --test game/tests/*.test.js`、`node --experimental-vm-modules --no-warnings scripts/check-game-modules.cjs`。UIは開発サーバーを起動して `BASE_URL=http://127.0.0.1:8786 node game/verification/skills-r5/browser-smoke.cjs`（Playwright core、Chromium実行ファイルか @sparticuz/chromium が必要）。
- MAP1〜5の通しバランス、実機/Safariは未検証。次は#288の抽選とエッセンス、#289の個別装備。未実装の効果を抽選に含めない。
