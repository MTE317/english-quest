# Unified item icons — clean v2

The approved SFC-style redraw replaces all 45 native 32×32 sprites (8 columns × 6 rows, 256×192 PNG, 3 unused cells) without changing cell order, item IDs, balance or UI rarity frames.

Each sprite uses at most 13 opaque colors. Alpha is strictly 0 or 255; transparent pixels have RGB zero. The revised sheet is pixel-identical to the approved individual PNG set. The image was encoded losslessly for GitHub. Pixel SHA-256: `5df76a184b95c0ea5c501a5b4330668d8c8a6c7a27d026757ca9db7d4e2fb579`.

The list in `game/js/ui/item-icons.js` remains authoritative. The gold potion is resurrection and the feather is the generic utility icon.
