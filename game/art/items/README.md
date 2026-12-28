# Unified item icons — clean v2

The approved SFC-style redraw replaces all 45 native 32×32 sprites (8 columns × 6 rows, 256×192 PNG, 3 unused cells) without changing cell order, item IDs, balance or UI rarity frames.

Each sprite uses at most 13 opaque colors. Alpha is strictly 0 or 255; transparent pixels have RGB zero. The revised sheet is pixel-identical to the approved individual PNG set. The image was encoded losslessly for GitHub. Pixel SHA-256: `5df76a184b95c0ea5c501a5b4330668d8c8a6c7a27d026757ca9db7d4e2fb579`.

The list in `game/js/ui/item-icons.js` remains authoritative. The gold potion is resurrection and the feather is the generic utility icon.

## Material Economy A — dedicated material atlas

`material-icons.png` is a separate, original 512×352 RGBA pixel-art atlas: 164 material IDs plus a gold reward icon (165 occupied 32×32 cells, 11 rows × 16 columns). The original 45 equipment/consumable sprites are unchanged.

- Equipment stones (27): faceted mineral, equipment silhouette; steel (weapon), jade (armor/shield/cloak), violet (accessory).
- Imprint stones (34 families × 3 grades = 102): engraved tablet, attribute/role/species symbol, bronze/silver/gold grade fittings and 1/2/3 studs.
- Adventure jewels (20): spherical gemstone with combat-effect symbol, different colors and metal settings for offense, ward, status and bounty.
- Star luck crystals (3): star emblem, grade color and 1/2/3 glints.
- Enhancement stones (12): crystal with an explicit ★ rank numeral (1–12), distinct palette.
- Gold (1 non-material reward): gold coin stacks.

Run `node scripts/build-material-icons.mjs` to rebuild the PNG and ID manifest. The manifest order is derived from the actual material definitions. All current material IDs have exact sprite keys; old comparison-only IDs keep their prior generic fallback. No change to drop probabilities, cost, or save format.
