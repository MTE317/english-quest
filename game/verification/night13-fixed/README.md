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
