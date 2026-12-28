# Unified item icons — clean v2

The approved SFC-style redraw replaces all 45 native 32×32 sprites (8 columns × 6 rows, 256×192 PNG, 3 unused cells) without changing cell order, item IDs, balance or UI rarity frames.

Each sprite uses at most 13 opaque colors. Alpha is strictly 0 or 255; transparent pixels have RGB zero. The revised sheet is pixel-identical to the approved individual PNG set. The image was encoded losslessly for GitHub. Pixel SHA-256: `5df76a184b95c0ea5c501a5b4330668d8c8a6c7a27d026757ca9db7d4e2fb579`.

The list in `game/js/ui/item-icons.js` remains authoritative. The gold potion is resurrection and the feather is the generic utility icon.

## Approved JRPG material sprites — design A

`material-icons.png` is the **approved top row** of the three-design JRPG material sample, not the discarded PR #924 sprites. The five cells are shared by every current material subtype and grade:

| Cell | Key | Current IDs | Design |
| --- | --- | ---: | --- |
| 0 | equipment-magic-stone | 27 | Teal mineral |
| 1 | imprint-stone | 102 | Purple engraved tablet |
| 2 | adventure-jewel | 20 | Red sphere |
| 3 | star-luck-crystal | 3 | Gold crystal |
| 4 | enhancement-stone | 12 | Blue crystal cluster |

The original five images were isolated from the approved image's first row (source 1619×971), alpha-trimmed, nearest-neighbor resized within 28×28 and individually centered on transparent 32×32 cells. Each sprite uses at most 32 opaque colors; alpha is strictly 0 or 255 and transparent pixels are zeroed. The compact, 160×32 RGBA PNG uses 5 cells and is 3,283 bytes. Pixel SHA-256: `ce13118ff100ff6ca43d50954b3f58bb6c14a2eba56203572648197381c25630`.

`MATERIAL_SPRITES` is authoritative in `game/js/ui/item-icons.js`. The original 45 equipment/consumable cells and comparison-only legacy material fallback remain unchanged; all 164 current material IDs are mapped to the five approved sprites. Material names, grades, balance, rewards, costs and save data are unaffected.
