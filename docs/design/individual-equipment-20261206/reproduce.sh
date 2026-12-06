#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
node docs/design/individual-equipment-20261206/source.mjs
python docs/design/individual-equipment-20261206/build.py
node docs/design/individual-equipment-20261206/supply.mjs
EQ_RECIPE_VARIANT=initial python docs/design/individual-equipment-20261206/analyze.py
python docs/design/individual-equipment-20261206/analyze.py
python docs/design/individual-equipment-20261206/performance.py
python docs/design/individual-equipment-20261206/support.py
python docs/design/individual-equipment-20261206/validate.py
python docs/design/individual-equipment-20261206/report.py
