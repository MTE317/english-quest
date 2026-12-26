#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
# From the repo root; only generate verification programs, never game modules.
patch -s -o game/verification/step8-3/replay-candidate.mjs game/verification/difficulty-step5/replay-combat.mjs < game/verification/step8-3/replay-candidate.patch
patch -s -o game/verification/step8-4/campaign.mjs game/verification/step8-natural/campaign.mjs < game/verification/step8-4/campaign.patch
patch -s -o game/verification/step8-5/campaign.mjs game/verification/step8-4/campaign.mjs < game/verification/step8-5/campaign.patch
patch -s -o game/verification/step8-5/late-campaign.mjs game/verification/step8-5/campaign.mjs < game/verification/step8-5/late-campaign.patch
patch -s -o game/verification/step8-5/arena.mjs game/verification/step8-3/arena.mjs < game/verification/step8-5/arena.patch
patch -s -o game/verification/step8-5/arena-guard.mjs game/verification/step8-5/arena.mjs < game/verification/step8-5/arena-guard.patch
patch -s -o game/verification/step8-5/transactions.mjs game/verification/step8-3/transactions.mjs < game/verification/step8-5/transactions.patch
