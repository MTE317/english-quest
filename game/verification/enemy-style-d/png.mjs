// 制作基準Dの8bit RGBA・非インターレース専用。外部パッケージ不要。
import assert from 'node:assert/strict';
import { crc32, inflateSync } from 'node:zlib';

function paeth(a, b, c) {
  const p = a+b-c;
  const da = Math.abs(p-a), db = Math.abs(p-b), dc = Math.abs(p-c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

export function decodeSprite(file, size, id) {
  assert.equal(file.subarray(0,8).toString('hex'), '89504e470d0a1a0a', id);
  assert.equal(file.toString('ascii',12,16), 'IHDR', id);
  assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], [size,size], id);
  assert.deepEqual([...file.subarray(24,29)], [8,6,0,0,0], id + ' RGBA8');
  const chunks = [];
  let end = false;
  for (let i = 8; i < file.length;) {
    const length = file.readUInt32BE(i);
    const type = file.toString('ascii', i+4, i+8);
    const next = i+8+length;
    assert.equal(crc32(file.subarray(i+4, next)), file.readUInt32BE(next), id + ' ' + type);
    if (type === 'IDAT') chunks.push(file.subarray(i+8, next));
    i = next+4;
    if (type === 'IEND') {
      end = length === 0 && i === file.length;
      break;
    }
  }
  assert.ok(end, id + ' IEND');
  const row = 4*size;
  const bytes = (row+1)*size;
  const raw = inflateSync(Buffer.concat(chunks), {maxOutputLength:bytes});
  assert.equal(raw.length, bytes, id);
  const out = Buffer.alloc(row*size);
  let p = 0;
  for (let y=0; y<size; y++) {
    const filter = raw[p++];
    assert.ok(filter <= 4, id + ' PNG filter');
    for (let x=0; x<row; x++) {
      const i = y*row+x;
      const a = x>=4 ? out[i-4] : 0;
      const b = y ? out[i-row] : 0;
      const c = x>=4 && y ? out[i-row-4] : 0;
      const predict = filter===0 ? 0 : filter===1 ? a : filter===2 ? b :
        filter===3 ? (a+b)>>1 : paeth(a,b,c);
      out[i] = raw[p++] + predict;
    }
  }
  return out;
}

export function measureSprite(pixels, size, id) {
  let edge = 0, dark = 0, pad = size, area = 0;
  const colors = new Set();
  for (let i=0; i<size*size; i++) {
    const k = i*4;
    const alpha = pixels[k+3];
    if (!alpha) {
      pixels.fill(0,k,k+3); // 透明部のRGBだけ違う画像も重複とする
      continue;
    }
    assert.equal(alpha,255,id + ' 半透明');
    area++;
    colors.add(pixels.readUIntBE(k,3));
    const x = i%size, y = Math.floor(i/size);
    pad = Math.min(pad,x,y,size-1-x,size-1-y);
    if (!x || !y || x===size-1 || y===size-1 ||
        !pixels[k-1] || !pixels[k+7] || !pixels[k+3-4*size] || !pixels[k+3+4*size]) {
      edge++;
      if (pixels[k]+pixels[k+1]+pixels[k+2] < 240) dark++;
    }
  }
  assert.ok(edge, id + ' 空画像');
  return { colors:colors.size, pad, area:area/(size*size), outline:dark/edge };
}
