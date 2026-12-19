# Night ★1–3: fixed native paired fights

Runs the public game loader, published encounter tactics, legal equipment/preferred weight, initial six jobs and existing battle engine with every answer correct. Unit-only stat sensitivity on disposable formations:
- ★2 ordinary: STR and MAG ×0.90.
- ★3 designated final boss only: either DEF / RES ×0.90 or STR / MAG ×0.90.
- ★2 arena: STR / MAG ×0.90 or ×0.82.
- ★4: no candidate modification/check of reference baseline.

These are sensitivity candidates, not production values, not reconstructions of C11.
Matches same-Lv same★, enemy ±5Lv, gear one/two tiers lower, and independent weapon vs armor two-tier fixtures. Gear quality and policy vary in a separate holdout. AP is a disclosed fixture budget from native ordinary reward medians and representative fixed win counts (65 / 130 / 130); not an observed campaign. Ineligible gear gates and mathematically unavailable enemy +5 Lv are logged and excluded rather than instantiated. Initial jobs remain in arena; the preceding unlocks are granted only as eligibility prerequisites, and additional job skills are not used. Natural acquisition, campaign attrition, and C11 exact replay are separate efforts. Flipping only one factor per trial preserves diagnostics. Taking a median of HP/MP after defeat is distinct from survivability within an expedition. Four-arm joint inference or conclusive probability claims with 12 repetitions per condition are not supported.

`node game/verification/night13-fixed/measure.mjs 2 69113 12 standard > raw.jsonl 2> aggregate.jsonl`

Start revision `57f4c2bcc697c1c479ccbf032fc54bf89efd22b4`. The linked independent campaign must confirm any proposed production adoption.

## Additional formula arms (transient loader only)

The existing C11 level factor is `1.025 ** clamp(attackerLv-defenderLv,-15,15)`. The new equipment-only trial uses weapon-relative `0.88 ** gap**1.5` on outgoing and armor-relative `1.17 ** gap**1.5` on incoming damage, gap clamped 0–2. Armor is .6 torso + .2 head + .2 arm (missing head or arm inherits torso for this diagnostic); not jewelry or a repeated modifier for each piece. The combined trial caps the final factor between .58 and 1.75. All test modifiers are local to the program and ★1–3; ★4 full rows must match exactly apart from arm label. No modifier acts on status application or recovery. Telemetry distinguishes actual per-round resolved HP damage and healing, plus normal attack HP shares and post-defense/shield direct incoming HP shares; a full-HP direct hit ≥100% is a damage threshold, not declared actual KO through survival passives.

## Focused reproducibility

`NIGHT13_FOCUSED=1 node game/verification/night13-fixed/measure.mjs 2 69113 24 standard` reproduces matched small arena pressure and HP-only sensitivity on live. ★1 focus independently tests power and speed for the designated late encounter; ★3 focus correctly uses the actual campaign's fixed final encounter (the separate optional coastal site has no boss). These probes use current main values and **not** the reconstructed C11 arm unless explicitly run in the isolated C11 campaign checkout. Neither the fixed nor formula generic workflow reruns just because the same PR is synchronized; focused trials cover the edits above, the earlier full matrices remain pinned to their originating commits.
