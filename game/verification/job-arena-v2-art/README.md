# 闘技場 v2 新ボス専用画像

#672の設計候補に対応する5体。既存の[元のB](../../assets/enemies/STYLE.md)を踏襲し、3体の承認済み見本と既存ボス1体を絵柄の参照にImageGenで個別に生成。新規オリジナル画像を72×72pxに近傍点縮小、縦横比を保って中央配置し、アルファを0/255に整えた。減色はディザなし、最大40色＋透過。暗紺地と45px縮小でもシルエットを確認済み。

[5体の比較プレビュー](contact-sheet.png)

| 階級 | 画像 | ID |
|---|---|---|
| ★1 | ![★1](../../assets/enemies/job_trial_v2_1.png) | job_trial_v2_1 |
| ★2 | ![★2](../../assets/enemies/job_trial_v2_2.png) | job_trial_v2_2 |
| ★3 | ![★3](../../assets/enemies/job_trial_v2_3.png) | job_trial_v2_3 |
| ★4 | ![★4](../../assets/enemies/job_trial_v2_4.png) | job_trial_v2_4 |
| ★5 | ![★5](../../assets/enemies/job_trial_v2_5.png) | job_trial_v2_5 |

旧ボス画像job_trial_1..5を維持し、画像参照に新IDを追加した。闘技場のボスv2ゲーム接続・戦闘性能・敵行動・報酬・既存ダンジョンはこの画像PRでは変更しない。新しい戦闘実装が登録済みの新IDを使うと専用絵を参照できる。

## 制作指示

各ボスに共通の生成指示（参照画像はslime.png、cave_rat.png、cave_bat.png、map1_castle_lord.png、絵柄のみ）：

Use case: stylized-concept. Asset: original Japanese retro 16-bit JRPG enemy battle sprite for English Quest, a single isolated boss. The attached four reference sprites are STYLE REFERENCES ONLY: replicate their pixel density, saturated but clean colors, simplicity, upper-left illumination, dark one-pixel contour and chunky large highlights/shadows, not their characters. Make a new original character. Target native 72x72 pixel grid (approximately 68x68 maximum occupied area), enlarged integer-nearest-neighbor blocks if the generator outputs a bigger image. Design must read at 45 pixels. Dark 1px outline; dominant colors with 4-5 shade steps; a few clean contrasting highlight blocks. No anti-aliasing, painterly texture, smooth gradients, neon glow, bloom, noisy dithering, text, framing, purple border, effects, floor, drop shadow or pedestal. Full-body three-quarter battle stance, one subject centered, all feet/limbs/wings in frame, 8% safe surrounding space. Truly transparent background alpha.

個別指定：
- ★1：Original human arena knight, solemn veteran, silver charcoal full plate armor, simple dark red cloth accents, one broad sword held at a diagonal, distinctive closed helm and compact powerful planted stance. Not a monster, no crown, no horns.
- ★2：Original massive four-legged fantasy fang-beast, muscular broad shoulders, dark russet and earthy brown fur with ochre cream highlights, two ivory saber fangs and short coarse mane, dynamic low stance, four clear paws, heavy broad silhouette. No armor, no luminous effects.
- ★3：Original huge mysterious moth monster, not humanoid, two broad symmetric butterfly-like moth wings with large plum-purple and cool lilac marking patches, dark charcoal segmented insect body, curved antennae, articulated fine legs simplified to thick readable pixels. Clear wide silhouette, no sparkles.
- ★4：Original tall demon monarch, striking dark garnet and indigo-black regal armor, stylized angular horns and small black crown, broad shoulders, elegant long dark cape, clear humanoid demonic face, clawed hands. Magenta-red and gold accent blocks, no weapons, no fire or glowing effects. Distinct silhouette from the knight.
- ★5：Original majestic sacred celestial quadrupedal divine beast, white-ivory and deep midnight navy coat, golden crest and one broad ornate mane, several distinct feather-like shoulder plumes, small star-shaped mark on forehead, elegant elongated limbs and sweeping tail. Regal but distinctly nonhuman; no glowing halo, no separate floating elements, no wings obscuring silhouette, restrained gold highlights.

## 検証

`node --test game/tests/job-arena-v2-art.test.js` — 候補マスターの新ID全5体、戦闘・図鑑の画像URL、RGBA PNGの寸法と透過、描画サイズ、エラー時のアイコン、新旧IDの分離を検証。アルファ二値、色数、背景上での視認性は制作時に確認。実際の新ボス戦への接続と実ブラウザ確認は次工程。
