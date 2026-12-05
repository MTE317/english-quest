import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expeditionScene } from '../js/ui/scenery.js';

test('川沿いの草原のみ専用背景を割り当て、他の地点・闘技場は従来どおり', () => {
  assert.equal(expeditionScene('map1_grassland'), 'grassland');
  assert.equal(expeditionScene('map1_grassland', true), 'arena');
  assert.equal(expeditionScene('map1_woods'), 'wilds');
  assert.equal(expeditionScene('map1_well'), 'cavern');
  assert.equal(expeditionScene('map1_castle'), 'temple');
  const art = readFileSync(new URL('../art/map1-grassland.webp', import.meta.url));
  assert.equal(art.toString('ascii', 0, 4), 'RIFF');
  assert.equal(art.toString('ascii', 8, 12), 'WEBP');
  const css = readFileSync(new URL('../css/adventure.css', import.meta.url), 'utf8');
  assert.ok(css.includes(".scene-grassland { --scene: url('../art/map1-grassland.webp'); }"));
});
