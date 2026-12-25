#!/usr/bin/env bash
# Technical asset normalization only. Input is one independently generated
# transparent ImageGen original; no procedural drawing or synthetic art.
set -euo pipefail
src=${1:?source PNG required}
dst=${2:?destination PNG required}
bounds=$(magick "$src" -alpha extract -threshold 50% -format '%@' info:)
magick "$src" -channel A -threshold 50% +channel \
  -crop "$bounds" +repage -filter point -resize 68x68 \
  -gravity center -background none -extent 72x72 \
  +dither -colors 48 -channel A -threshold 50% +channel \
  -background black -alpha background -depth 8 PNG32:"$dst"
