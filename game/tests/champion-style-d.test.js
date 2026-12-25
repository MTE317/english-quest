import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {monsterSpriteUrl} from '../js/ui/enemy-sprite.js';
import {CHAMPION_TIERS} from '../js/arena-champions.js';

// The production sprites are noninterlaced, 8-bit RGBA PNGs.
function pixels(png){
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25],png[28]],[72,72,8,6,0]);
  const idat=[];
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i);
    if(png.toString('ascii',i+4,i+8)==='IDAT')idat.push(png.subarray(i+8,i+8+n));
    i+=12+n;
  }
  const raw=inflateSync(Buffer.concat(idat)),stride=72*4;
  assert.equal(raw.length,72*(stride+1));
  const result=Buffer.alloc(72*stride);
  for(let y=0;y<72;y++){
    const filter=raw[y*(stride+1)];assert.ok(filter<=4);
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x>=4?result[i-4]:0,b=y?result[i-stride]:0,c=y&&x>=4?result[i-stride-4]:0;
      const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
      const predictor=[0,a,b,Math.floor((a+b)/2),pa<=pb&&pa<=pc?a:pb<=pc?b:c][filter];
      result[i]=(raw[y*(stride+1)+1+x]+predictor)&255;
    }
  }
  return result;
}
test('全12体のDスプライトは安全な余白、二値透過、豊かな減色パレットを持つ',()=>{
  for(const tier of CHAMPION_TIERS){
    const rgba=pixels(readFileSync(new URL(monsterSpriteUrl(tier.enemyId)))),colors=new Set();
    let opaque=0;
    for(let y=0;y<72;y++)for(let x=0;x<72;x++){
      const i=(y*72+x)*4,alpha=rgba[i+3];
      assert.ok(alpha===0||alpha===255);
      if(alpha===255){
        opaque++;colors.add(rgba.readUInt32BE(i));
        assert.ok(x>=2&&x<70&&y>=2&&y<70);
      }
    }
    assert.ok(opaque>=900&&opaque<72*72*0.86);
    assert.ok(colors.size>=12&&colors.size<=48);
  }
});
