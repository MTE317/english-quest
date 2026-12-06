import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { ITEM_SPRITES, spriteIcon, itemIconKey, materialIconKey } from '../js/ui/item-icons.js';
import { equipmentIconKey } from '../js/ui/equipment-icons.js';

test('atlas has 45 native 32px cells with clean binary transparency', () => {
  assert.equal(ITEM_SPRITES.length, 45);
  assert.equal(new Set(ITEM_SPRITES).size, 45);
  const png = readFileSync(new URL('../art/items/item-icons.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 192);
  assert.equal(png[24], 8);
  assert.equal(png[25], 6); // RGBA
  const chunks = [];
  for (let pos = 8; pos < png.length;) {
    const length = png.readUInt32BE(pos), type = png.toString('ascii', pos + 4, pos + 8);
    if (type === 'IDAT') chunks.push(png.subarray(pos + 8, pos + 8 + length));
    pos += 12 + length;
  }
  const scanlines = inflateSync(Buffer.concat(chunks));
  assert.equal(scanlines.length, 192 * 1025);
  const rgba = Buffer.alloc(256 * 192 * 4);
  for (let y = 0; y < 192; y++) {
    assert.equal(scanlines[y * 1025], 0);
    scanlines.copy(rgba, y * 1024, y * 1025 + 1, (y + 1) * 1025);
  }
  assert.equal(createHash('sha256').update(rgba).digest('hex'),
    '5df76a184b95c0ea5c501a5b4330668d8c8a6c7a27d026757ca9db7d4e2fb579');
  for (let cell = 0; cell < 48; cell++) {
    const colors = new Set();
    let opaque = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const pos = (((cell >> 3) * 32 + y) * 256 + (cell % 8) * 32 + x) * 4;
      const alpha = rgba[pos + 3];
      assert.ok(alpha === 0 || alpha === 255, 'semi-transparent edge in cell ' + cell);
      if (alpha === 255) {
        opaque++;
        colors.add(rgba.readUInt32BE(pos));
      } else assert.equal(rgba.readUInt32BE(pos), 0, 'residual RGB in transparent cell');
    }
    if (cell < 45) {
      assert.ok(opaque > 0 && opaque < 1024);
      assert.ok(colors.size <= 13, 'too many colors in cell ' + cell);
    } else assert.equal(opaque, 0);
  }
});
test('weapon hand variants use the current equipment rules, not color or name', () => {
  for (const kind of ['katana','axe','spear','hammer','staff','instrument']) {
    assert.equal(equipmentIconKey({slot:'weapon',kind,individualHands:1}),kind);
    assert.equal(equipmentIconKey({slot:'weapon',kind,individualHands:2}),kind+'-2h');
  }
  const data={weaponTypes:new Map([['spear',{hands:2}]]),equipmentRules:{activeHandsGeneration:1,handsGenerations:{1:{x:1}}}};
  assert.equal(equipmentIconKey({id:'x',slot:'weapon',kind:'spear'},data),'spear');
  assert.equal(equipmentIconKey({id:'y',slot:'weapon',kind:'spear'},data),'spear-2h');
  for(const kind of ['small_shield','shield','great_shield']) assert.equal(equipmentIconKey({slot:'shield',kind}),kind);
  for(const weight of ['heavy','medium','light']) for(const slot of ['head','body','arm'])
    assert.equal(equipmentIconKey({slot,armorWeight:weight}),weight+'-'+slot);
  for(const kind of ['ring','necklace','bracelet','charm']) assert.equal(equipmentIconKey({slot:'accessory',kind}),'accessory');
});
test('every consumable effect and material routes to the shared icon classes', () => {
  const csv = readFileSync(new URL('../../data/items.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  const seen=new Set(csv.map(row=>itemIconKey({effect:row.split(',')[4]})));
  assert.deepEqual([...seen].sort(),['cure','hp','mp','other','revive']);
  const brewedMedicines = csv.map(row => row.split(',')[4])
    .filter(effect => effect.startsWith('buff_') || effect === 'receive_heal');
  assert.ok(brewedMedicines.length > 0);
  for (const effect of brewedMedicines) assert.equal(itemIconKey({ effect }), 'cure');
  assert.equal(itemIconKey({ effect: 'return_town' }), 'other');
  assert.equal(materialIconKey({kind:'boss',id:'boss_mat'}),'material');
  assert.equal(materialIconKey({kind:'essence',id:'essence_fire_1'}),'essence');
  assert.equal(materialIconKey('enhancement_stone_5'),'stone');
  assert.equal(materialIconKey('enhancement_stone_fragment_5'),'stone');
  assert.equal(materialIconKey('enchant_powder'),'powder');
});
test('sprite renderer retains exact integer dimensions and decorative semantics', () => {
  const saved = globalThis.document;
  globalThis.document = {createElement:tag=>({tag,attrs:{},setAttribute(k,v){this.attrs[k]=v;},append(){}})};
  try {
    for(const key of ITEM_SPRITES){
      const icon=spriteIcon(key);
      assert.equal(icon.attrs['data-item-icon'],key);
      assert.equal(icon.attrs['aria-hidden'],'true');
      assert.match(icon.attrs.style,/width:32px;height:32px/);
    }
    assert.equal(spriteIcon('not-an-icon'),null);
  } finally {globalThis.document=saved;}
});
