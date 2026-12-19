# Early stars balance: 100% correct, actual new games

Scope: isolated experiment only. This directory is not a gameplay configuration.
The shipped application, EXP/AP, loot/drop rates, economy and save format are unchanged.
Baseline and source report revision: `57f4c2bcc697c1c479ccbf032fc54bf89efd22b4`.

The provided C, C5–C8, and C9–C11 reports were read, not treated as live settings.
The three minimized JSON fixtures retain only symbols, master overlays, and original
adapter/patch sections needed for exact reconstruction. The simulator uses the original
quiz picker, world routes, equipment validation, battle logic, and town economy.

* `main/archive`, `c8/archive`, `c11/archive`: exact legacy adaptive transition policy
  and seed 2. That policy can stop after an attempted ★3 boss; read `designatedFinalClear`,
  not the stop label. Do not treat arrival at Lv30 as a clear.
* `primary` and `alternate`: separately preassigned seeds, the latter changes the order
  of the first reachable routes, not game data. Final stage requires actual boss defeat
  plus Lv30, or is bounded after 480 battles. All three profiles spend only earned resources.
* `c11-entry85` tests 0.85× STR/MAG relative to the C11 arm for ★2 normals only.
  `c11-late85` applies the same isolated change to ★3 normals only.
  `c11-no-level` preserves the other C11 features but disables the experimental
  direct damage factor of `1.025^clamp(level difference,−15,15)`.
  No forced result or direct star-dependent winner in any arm.
* Raw `horizon-*.json` includes all battles, coins, equipment, skills/routes, arena,
  returns, wipes and resource state. `result-*.json` is the terminal metadata.
  Missing/unattempted or horizon states are not wins. C8/C11 include broad private fixture
  configuration; their wins cannot justify shipping the whole reconstruction.

Local example (from the repo root, with an exact separate baseline checkout):
```sh
prep="$PWD/game/verification/star13-overnight"
python "$prep/prepare.py" "$prep" /path/to/exact-baseline /tmp/new-empty-candidate c11
cd /tmp/new-empty-candidate
EQ_ARM=c11 EQ_ROUTE=primary EQ_RESULT=/tmp/star13-4101.json node campaign-adaptive.mjs 4101 480
```
