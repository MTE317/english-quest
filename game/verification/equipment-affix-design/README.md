# Equipment lineup and enchantment design evidence

The game does not import these files. Main baseline: `b2377ba2375f8ae6bbe6f4f44b33f145bf2bd6d5`. See the [design index](../../../docs/design/equipment-affix-integrated.md).

Run with Node 24 from the repository root:

```sh
node game/verification/equipment-affix-design/lineup-audit.mjs --write
node game/verification/equipment-affix-design/affix-audit.mjs
node game/verification/equipment-affix-design/acquisition.mjs 1000
node game/verification/equipment-affix-design/acquisition-longevity.mjs
node game/verification/equipment-affix-design/combat-probe.mjs --matrix-only --n=2
node game/verification/equipment-affix-design/combat-probe.mjs --micro-only --micro=2048
node game/verification/equipment-affix-design/combat-probe.mjs --lineup-only --n=24
node game/verification/equipment-affix-design/check.mjs
```

- Use the live rarity-first **base and slot** lookup for drops. Enchant tests use fixed slot count and the actual roll engine with prototype weights; a synthetic item at the bench is not an acquired item.
- Choose the correct denominator: a single slot, an entire reforge, a whole ordinary victory, and an equipment profile present in combat are separate experiments. Analysis of extreme rare-drop probabilities uses the exact configured distribution, not a handful of rare drops in samples.
- Candidate combat hooks are used only in the verification process, with real battle handlers; perfect natural gear acquisition, all-party extremes, and final release/forked enemy difficulty are not represented.
- Known baseline issue: one test on current main separately checks inconsistent versioned import URLs. No production files or save paths are edited to make these designs pass.
