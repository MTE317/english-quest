# Item 12: repeated browser lifecycle and retention diagnostic
Baseline: source at restored #947 verification-only checkout (local 70e6301b41d217e1d0caf9f4253fcb2b98044ce0, same production modules as #941 audit baseline). No changes to production source, actual/user save, or live environment. One browser worker, Chromium browser 158.0.8127.0, playwright-core 1.65.2, @sparticuz/chromium 158.0.1. Headless 390×844 mobile-emulated viewport, not physical handset or iOS. CPU affinity limited to two cores and nice 10. Time/heap metrics not device benchmarks.

## Primary 6 consecutive expeditions
Fresh isolated origin, normal new six-member save, no fixture data or free resources. Actual public UI through normal starter dungeon (all-correct answer policy reads only the saved question's answerIndex). Same page across expeditions, actual town return/navigation and no reload workaround; 6 trips × 3 battles, total 218 answers, all 18 wins/returns, no JS/HTTP errors. Every answer counted once, each carried gear UID and gold settlement asserted on each return. Checkpoint GC via CDP after 120ms UI settle; wins/town add 1.8s settle and another GC. Chrome JS heap not entire renderer, decoded asset, cache, WebAudio native buffer, or device RSS.
| Return | Cumulative answers | V8 used MB | DOM nodes | JS listeners | Game save bytes | Learning bytes |
|---:|---:|---:|---:|---:|---:|---:|
| initial | 0 | 15.160 | 150 | 28 | 7178 | 0 |
| 1 | 41 | 15.318 | 150 | 28 | 11927 | 5704 |
| 2 | 85 | 15.408 | 150 | 28 | 16972 | 11648 |
| 3 | 118 | 15.295 | 150 | 28 | 20558 | 16057 |
| 4 | 158 | 15.253 | 150 | 28 | 23323 | 21474 |
| 5 | 189 | 15.262 | 150 | 28 | 26394 | 25652 |
| 6 | 218 | 15.294 | 150 | 28 | 31148 | 29532 |
Town return memory stays within 0.25 MB despite legitimate growing save and learning data. One document at all checkpoints. WebAudio contexts-created cumulative 13, destruction events not delivered in this headless CDP setup; lack of event does not establish native audio retention. Media.playersCreated also not delivered. No proof of native audio/asset memory release.

## Retention diagnosis
During Playwright within one expedition, counters increased to ~2,606–2,747 nodes and 191–223 listeners at third victory while actual visible elements ~357–395. WeakRef test confirmed previously removed battle-screen and pre-recovery victory-screen stayed reachable in debugger session, while other replaced view/dialogs collected. Disabling SpeechSynthesisUtterance did not remove retention (probe-1 stopped at later test-only stale button/inert race; first-battle and subsequent view evidence remains). Hypothesis 'speech callback leak' rejected. Compact heap graph analysis of a disposable test page at second win, no full heap committed: all 3 marked detached roots retained via "(Global handles) -- DevTools console" directly on old victory root or old battle-next button → its parent controls → old battle root. Snapshot contains 732,519 nodes / 3,013,584 edges. Weak edges excluded. No application-held retainers established. Clearing console records on a second CDP session only did not release Playwright-associated handles, no console warning text received.

One raw-CDP-only control launched same Chromium package without Playwright session or Runtime.enable; trusted Input.dispatchMouseEvent (no artificial game-state mutation) and read-only state. At win1/2 node counts 527/529, JS listeners30/30; previously removed battle/victory/preparation/dialog view roots all dead after GC. In contrast, Playwright tracked probe win1/2 DOM nodes904/1701 listeners101/157. Raw-CDP first control stopped after two wins due test modal selection; conclusions about first 2 checkpoints unchanged. This supports debugging/automation retention artifact rather than app leak and no production patch indicated. 
Native audio/renderer/physical device memory and many-hour deep-dungeon session remain unverified. Do not generalize 6 shallow expeditions to all 123 dungeons; user playtest on real device with actual voice, backgrounding, battery/memory is still useful.

## Reproduction
From repository root install temp-only dependencies (not a production dependency):

    npm install --prefix /tmp/eq-browser-lifecycle --no-audit --no-fund playwright-core@1.65.2 @sparticuz/chromium@158.0.1
    python -m http.server 18769 --bind 127.0.0.1 # separate terminal
    export NODE_PATH=/tmp/eq-browser-lifecycle/node_modules TMPDIR=/tmp/eq-browser-lifecycle BASE_URL=http://127.0.0.1:18769
    ROUNDS=6 node lifecycle.cjs
    ROUNDS=1 TRACK=1 node lifecycle-probe.cjs
    ROUNDS=1 TRACK=1 NO_SPEECH=1 node lifecycle-probe.cjs
    ROUNDS=1 TRACK=1 NO_SPEECH=1 HEAP_SNAPSHOT=/tmp/eq-browser-lifecycle/retained.heapsnapshot node lifecycle-probe.cjs
    node retainers.cjs /tmp/eq-browser-lifecycle/retained.heapsnapshot
    ROUNDS=1 TRACK=1 CLEAR_CONSOLE=1 node lifecycle-probe.cjs
    node lifecycle-raw-cdp.cjs

Independent new save and random game seed for each arm; these are lifecycle observations, not paired combat-balance trials. retainers.cjs captures only shortest strong-retainer paths (not proof no longer paths exist), and retainers.jsonl is compact evidence; full snapshot includes disposable game data and is intentionally excluded. The first six-trip harness stopped at round2 because two destination buttons matched, corrected explicit .atlas-destination before final successful six-trip run. Keep errors as test limitations, not gameplay failures.

### Completed raw-CDP holdout
Corrected test-only modal scoping and repeated from another fresh save: 29 answers, 3 wins, returned gear/gold exactly once and learning total unchanged on return, no JS errors/overflow. All previous battle-screen/victory-screen/prepare/dialog roots collected at each checkpoint (all WeakRef targets false). Final victory 611 DOM nodes/25 listeners/20.209 MB, visible elements395. Town 148 DOM nodes/17 listeners before and after, heap14.078→14.142 MB (separate raw run). This is a more controlled same-document lifecycle test than Playwright's debugger-retained objects. No production code modification for memory issue.
