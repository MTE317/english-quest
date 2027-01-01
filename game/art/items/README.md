# Unified item icons — clean v2

The approved SFC-style redraw replaces all 45 native 32×32 sprites (8 columns × 6 rows, 256×192 PNG, 3 unused cells) without changing cell order, item IDs, balance or UI rarity frames.

Each sprite uses at most 13 opaque colors. Alpha is strictly 0 or 255; transparent pixels have RGB zero. The revised sheet is pixel-identical to the approved individual PNG set. The image was encoded losslessly for GitHub. Pixel SHA-256: `5df76a184b95c0ea5c501a5b4330668d8c8a6c7a27d026757ca9db7d4e2fb579`.

The list in `game/js/ui/item-icons.js` remains authoritative. The gold potion is resurrection and the feather is the generic utility icon.

## Approved detailed JRPG material sprites

The transparent 320×288 RGBA atlas packs 89 native 32×32 cells (10 columns × 9 rows, last cell unused). All 85 new designs are pixel-identical to the approved `EnglishQuest_Material_Icons_Review.zip` individual sprites: 27 equipment stones + one neutral category icon, 34 imprint families (three grades share each image), 20 jewels and three star-luck grades. Four previous approved images remain: generic imprint, jewel and star-luck categories, and enhancement stone (all 12 stars).

`material-icons-manifest.json` records each cell in row-major order, its approved ID, corresponding live IDs and raw RGBA SHA-256. Atlas pixel SHA-256: `4c2f0e6fefc1e3e340b5ae312d3b5de0608c8c258a7939ec9f783b749347e89c`. The image is 152,686 bytes. No recoloring, resampling or palette conversion was applied when packing.

`MATERIAL_SPRITES` in `game/js/ui/item-icons.js` uses the same order. Actual materials resolve to their specific illustration, while unspecified category/grade previews keep generic art. Legacy fallbacks and the original 45 equipment/consumable cells remain unchanged. Material names, grades, balance, rewards, costs and save data are unaffected.

## Enemy-specific crafting materials

`unique-crystals.png` contains 130 individual 64 px sprites in a transparent 13 × 10 atlas. The row-major enemy IDs in `item-icons.js` identify each 魔晶 (57), 霊核 (27) and 秘晶 (46) independently of grade and material order.

`unique-crystals-extra.png` uses 64 px cells in a 13 × 10 atlas. The row-major order follows `extraCrystalEnemies` in `item-icons.js`. Slots 0–21 contain 魔晶 and 22–121 contain 霊核. The last eight slots are transparent.

`unique-trophies.png` uses 64 px cells in a 10 × 6 atlas. Slots 0–39 contain 討伐証 medals, slots 40–58 contain 証片 fragments, and slot 59 is transparent. The order follows `trophyEnemies` in `item-icons.js`, independent of grade and material order.

`unique-materials.png` retains the 49 original 64 px sprites in a 7 × 7 atlas. The final noun after の selects the artwork for the other 44 special materials, with five generic fallback icons for unlisted enemies. Recipe views use `magicMaterialPresentation` to show a generic icon until the material is known.
