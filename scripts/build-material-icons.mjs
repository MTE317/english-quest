// Original 32px pixel art for the current material economy.
// Rebuild: node scripts/build-material-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { STONE_V3 } from '../game/js/adventure-stones-v3-data.js';
import { MATERIAL_A_JEWELS } from '../game/js/material-economy-a-data.js';

const cols=16, size=32, grades=['low','mid','high'];
const entries=[
  ...Object.keys(STONE_V3.equipNames).map(k=>['equipment_stone_'+k,'equip',k]),
  ...Object.keys(STONE_V3.imprintNames).flatMap(k=>grades.map((g,i)=>['imprint_stone_'+k.replace(':','_')+'_'+g,'imprint',k,i])),
  ...Object.keys(MATERIAL_A_JEWELS).map(k=>['adventure_jewel_'+k.replace(':','_'),'jewel',k]),
  ...grades.map((g,i)=>['star_luck_'+g,'luck','star',i]),
  ...Array.from({length:12},(_,i)=>['enhancement_stone_star_'+(i+1),'enhance',String(i+1),i]),
];
const width=cols*size, height=Math.ceil((entries.length+1)/cols)*size;
const pixels=Buffer.alloc(width*height*4);
const palettes={
  steel:['#202a39','#3e5066','#6c8a9f','#9ec3cf','#ddf1e9'],
  amber:['#3c2424','#754330','#b77939','#e7b263','#fff0af'],
  jade:['#16352e','#286554','#4b9b71','#88d6a0','#e3ffcd'],
  violet:['#30223e','#5e3978','#955bb2','#c88bdd','#f9dfff'],
  red:['#41232d','#7b3037','#bf5150','#ee8b72','#ffe4ae'],
  blue:['#172d48','#304f87','#4d86bc','#91cce7','#e0faff'],
  cyan:['#16343e','#276774','#46a2ad','#88d9da','#e3fffb'],
  gold:['#413123','#795729','#bd8d3e','#e9ca77','#fff4bc'],
  ash:['#2d2838','#514b65','#837c95','#bcb5c8','#f6edf9'],
  earth:['#382623','#6f4d37','#a67c50','#d5ab79','#ffe3ba'],
  dark:['#231c38','#423168','#705397','#ad8dca','#eee1fa'],
  white:['#343c50','#677a91','#9eb6c6','#d6e5e9','#fff9db'],
};
const elem={slash:'steel',pierce:'amber',blunt:'earth',fire:'red',ice:'cyan',wind:'jade',earth:'earth',thunder:'gold',water:'blue',light:'gold',dark:'dark',none:'ash'};
const race={amorphous:'violet',beast:'earth',humanoid:'steel',bird:'cyan',insect:'jade',spirit:'blue',plant:'jade',undead:'ash',golem:'earth',ghost:'white',giant:'amber',aquatic:'blue',demon:'red',machine:'steel',fairy:'violet',dragon:'red',aberration:'dark',divine_beast:'gold'};
const equipPalette=k=>['light','medium','heavy','small_shield','shield','great_shield','cloak'].includes(k)?'jade':['ring','bracelet','necklace','charm'].includes(k)?'violet':'steel';
const imprintPalette=k=>k.startsWith('element:')?elem[k.split(':')[1]]:k.startsWith('race:')?race[k.split(':')[1]]:({warrior:'red',spell:'violet',curse:'dark',guard:'steel',bless:'gold'})[k];
const jewelPalette=k=>k.startsWith('ward:')?elem[k.split(':')[1]]:k.startsWith('status:')?({dot:'jade',lock:'blue',limit:'violet',weak:'ash'})[k.split(':')[1]]:({ 'off:physical':'red','off:magic':'violet','off:weakness':'amber',bounty:'gold'})[k];
const outline='#211b2b', ink='#2c2334', pale='#fff2c9';
let cell=0;
function put(x,y,c){if(x<0||x>=32||y<0||y>=32)return;const pos=((Math.floor(cell/cols)*32+y)*width+cell%cols*32+x)*4;const rgb=parseInt(c.slice(1),16);pixels[pos]=rgb>>16;pixels[pos+1]=rgb>>8;pixels[pos+2]=rgb;pixels[pos+3]=255;}
function rect(x,y,w,h,c){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)put(i,j,c);}
function polygon(points,c,plot=put){
  const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
    let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [a,b]=points[i],[u,v]=points[j];if((b>y+.5)!=(v>y+.5)&&x+.5<(u-a)*(y+.5-b)/(v-b)+a)inside=!inside;
    }if(inside)plot(x,y,c);
  }
}
const P=(s,c,plot=put)=>polygon(s.split(' ').map(p=>p.split(',').map(Number)),c,plot);
function ellipse(cx,cy,rx,ry,c,plot=put){for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++)if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1)plot(x,y,c);}
function line(x,y,X,Y,c,plot=put,w=1){const n=Math.max(Math.abs(X-x),Math.abs(Y-y));for(let i=0;i<=n;i++){let a=Math.round(x+(X-x)*(n?i/n:0)),b=Math.round(y+(Y-y)*(n?i/n:0));for(let j=0;j<w;j++)for(let k=0;k<w;k++)plot(a+k,b+j,c);}}
function highlight(x,y,c){put(x,y,c);put(x-1,y,c);put(x+1,y,c);put(x,y-1,c);put(x,y+1,c);}
function faceted(p){
  P('15,1 24,5 29,12 26,24 16,31 5,24 2,13 7,5',outline);
  P('15,3 23,7 27,13 24,23 16,29 7,23 4,13 9,6',p[1]);
  P('15,3 23,7 19,11 12,11 9,6',p[3]);
  P('4,13 9,6 12,11 10,22 7,23',p[2]);
  P('12,11 19,11 23,15 20,23 16,27 10,22',p[2]);
  P('23,7 27,13 24,23 20,23 23,15 19,11',p[0]);
  P('7,23 10,22 16,27 20,23 24,23 16,29',p[0]);
  line(9,7,14,4,p[4]);put(8,9,p[3]);put(7,10,p[3]);
}
function tablet(p,g){
  P('8,2 23,2 28,7 28,24 23,29 8,29 3,24 3,7',outline);
  P('9,3 22,3 26,7 26,24 22,27 9,27 5,24 5,7',p[0]);
  P('9,3 22,3 26,7 24,9 8,9 5,7',p[3]);
  P('5,7 8,9 8,23 5,24',p[2]);
  P('8,9 24,9 24,23 8,23',p[1]);
  P('5,24 8,23 24,23 26,24 22,27 9,27',p[0]);
  line(9,4,20,4,p[4]);put(6,8,p[3]);put(25,22,p[2]);
  // Grade is encoded by metal rim AND one/two/three distinct studs.
  const metal=[['#714d31','#b98353','#e6ba79'],['#536278','#a0b1c8','#e0edf4'],['#765025','#d5a343','#fff0a5']][g];
  for(const x of [7,24]){rect(x,7,2,2,metal[1]);put(x,7,metal[2]);rect(x,23,2,2,metal[0]);}
  for(let i=0;i<=g;i++){const x=15-g*3+i*6;rect(x-1,25,3,2,metal[0]);rect(x-1,24,3,2,metal[1]);put(x,24,metal[2]);}
}
function orb(p,kind){
  ellipse(15.5,15.5,13,13,outline);
  ellipse(15.5,15.5,12,12,p[0]);
  ellipse(15,14.5,10.5,10.5,p[1]);
  ellipse(13.5,12.5,8.5,8,p[2]);
  ellipse(11.8,9.5,5,3.5,p[3]);
  line(9,7,13,6,p[4]);put(7,9,p[4]);
  // A small metal setting: offense triangle, ward shield, status talisman, bounty crown.
  const gold=kind==='off'?'#d8a16d':kind==='ward'?'#a7c5cc':kind==='status'?'#d5b6e4':'#eac46b';
  P('5,23 9,25 15,27 22,25 27,22 25,27 20,30 11,30 6,27',outline);
  P('6,24 10,26 15,28 22,26 26,24 24,27 20,29 11,29 7,27',gold);
  put(15,28,pale);
  if(kind==='off')P('13,2 18,2 16,6',gold);
  else if(kind==='ward'){rect(12,2,7,2,gold);rect(14,4,3,2,gold);}
  else if(kind==='status'){rect(14,1,3,5,gold);rect(12,3,7,2,gold);}
  else {rect(12,2,7,2,gold);for(const x of [12,15,18])put(x,1,pale);}
}
function crystal(p){
  P('7,9 14,2 22,4 28,11 27,23 18,30 8,28 3,20',outline);
  P('7,11 15,4 21,6 26,12 25,22 18,28 9,26 5,20',p[1]);
  P('15,4 21,6 26,12 20,14 13,10',p[3]);
  P('7,11 13,10 13,23 9,26 5,20',p[2]);
  P('13,10 20,14 20,22 13,23',p[2]);
  P('20,14 26,12 25,22 18,28 20,22',p[0]);
  P('13,23 20,22 18,28 9,26',p[0]);
  line(9,10,14,5,p[4]);put(8,12,p[3]);
}
const patterns={
 sword:['.........','.......##','......###','.....###.','....###..','.#####...','..###....','.###.....','##.......'],
 greatsword:['......###','......###','.....####','....####.','...####..','######...','.####....','###......','##.......'],
 katana:['.......##','......##.','.....##..','....##...','...##....','..##.....','#####....','.##......','##.......'],
 dagger:['......###','.....####','....####.','...####..','..###....','#####....','.###.....','###......','##.......'],
 axe:['...#####.','..#######','..###.###','...#####.','....##...','...##....','..##.....','.##......','##.......'],
 spear:['.......##','.....####','.....###.','...###...','...##....','..##.....','..#......','.#.......','#........'],
 bow:['..###....','..#..##..','..#...##.','..#....##','.########','..#....##','..#...##.','..#..##..','..###....'],
 hammer:['...######','...######','...######','....##...','...##....','..##.....','..##.....','.##......','##.......'],
 fist:['.##.##...','########.','#########','#########','########.','.######..','..#####..','..#####..','..#####..'],
 staff:['.....###.','....##.##','....##.##','.....###.','....##...','...##....','..##.....','.##......','##.......'],
 tome:['.###.###.','####.####','####.####','####.####','####.####','####.####','####.####','####.####','.#######.'],
 instrument:['..#...#..','..#...#..','..#...#..','..#####..','..#.#.#..','..#.#.#..','...###...','....#....','...###...'],
 gun:['.########','#########','########.','..###....','..###....','.###.....','.###.....','###......','.........'],
 whip:['..#####..','.##...##.','.#.....#.','......##.','....###..','...##....','...##....','..##.....','###......'],
 scythe:['....#####','...######','..###...#','..#......','..##.....','...##....','....##...','.....##..','......##.'],
 fan:['....#....','..#####..','.#######.','#########','.#######.','..#####..','...###...','....#....','....#....'],
 light:['..##.##..','.###.###.','###...###','##.....##','..#...#..','..#####..','..#####..','..#####..','..#####..'],
 medium:['..##.##..','.#######.','###.#.###','##.###.##','..#####..','..##.##..','..#####..','..#####..','...###...'],
 heavy:['##.....##','#########','###.#.###','#########','.#######.','.#######.','..#####..','..#####..','...###...'],
 small_shield:['.........','...###...','..#####..','..#####..','..#####..','..#####..','...###...','....#....','.........'],
 shield:['..#####..','.#######.','#########','#########','#########','.#######.','..#####..','...###...','....#....'],
 great_shield:['#########','#########','#########','#########','#########','#########','.#######.','..#####..','....#....'],
 cloak:['...###...','..#####..','..##.##..','..##.##..','..##.##..','.###.###.','.###.###.','####.####','####.####'],
 ring:['...###...','..#####..','...###...','..#...#..','.##...##.','.##...##.','..#...#..','...###...','.........'],
 bracelet:['.........','..#####..','.##...##.','##.....##','##.....##','##.....##','.##...##.','..#####..','.........'],
 necklace:['.#.....#.','.#.....#.','..#...#..','..#...#..','...#.#...','....#....','...###...','...###...','....#....'],
 charm:['....#....','...###...','..#####..','.##.#.##.','.#######.','.##.#.##.','..#####..','...###...','....#....'],
 warrior:['##.....##','###...###','.###.###.','..#####..','...###...','..#####..','.###.###.','###...###','##.....##'],
 spell:['....#....','...###...','..#.#.#..','.#..#..#.','#########','.#..#..#.','..#.#.#..','...###...','....#....'],
 curse:['....#....','...###...','..#####..','.#######.','.##.#.##.','..#####..','...#.#...','...###...','....#....'],
 guard:['..#####..','.#######.','###.#.###','###.#.###','#########','.##.#.##.','..##.##..','...###...','....#....'],
 bless:['....#....','...###...','....#....','....#....','#########','....#....','....#....','...###...','....#....'],
 slash:['.......##','......##.','.....##..','....##...','...##....','..##.....','.##...##.','##...##..','....##...'],
 pierce:['....#....','...###...','..#####..','.#######.','....#....','....#....','....#....','....#....','....#....'],
 blunt:['...###...','..#####..','.#######.','.#######.','..#####..','...###...','....#....','....#....','....#....'],
 fire:['....#....','...##....','...###...','..####.#.','.#.#####.','#########','###..####','.##..###.','..####...'],
 ice:['....#....','.#..#..#.','..#.#.#..','...###...','#########','...###...','..#.#.#..','.#..#..#.','....#....'],
 wind:['...#####.','..#.....#','........#','.######..','#......#.','.....##..','..####...','.#.......','..##.....'],
 earth:['....#....','...###...','..#####..','.#####.#.','#########','#########','.#######.','..#####..','.........'],
 thunder:['....####.','...####..','..####...','.#####...','..#####..','...###...','..###....','..##.....','.#.......'],
 water:['....#....','...###...','...###...','..#####..','.#######.','.###.###.','.###..##.','..#####..','...###...'],
 light:['....#....','.#..#..#.','..#.#.#..','...###...','#########','...###...','..#.#.#..','.#..#..#.','....#....'],
 dark:['...###...','..###....','.###.....','.##......','.##....#.','.###..##.','..#####..','...###...','.........'],
 none:['...###...','..#...#..','.#.....#.','.#.....#.','.#..#..#.','.#.....#.','.#.....#.','..#...#..','...###...'],
 amorphous:['.........','..###....','.#####...','.######..','########.','##.##.###','#########','.#######.','..#####..'],
 beast:['.#.....#.','###...###','###...###','.#######.','#########','##.###.##','..#####..','...#.#...','....#....'],
 humanoid:['...###...','...###...','....#....','.#######.','.#.###.#.','...###...','..##.##..','..##.##..','..##.##..'],
 bird:['#.......#','##.....##','###...###','.#######.','..#####..','...###...','....###..','....#....','.........'],
 insect:['.#.....#.','..#...#..','...###...','.#.###.#.','..#####..','###.#.###','..#####..','.#.###.#.','...###...'],
 spirit:['....#....','...###...','..#####..','.#######.','###.#.###','.#######.','...###...','....#....','...#.....'],
 plant:['.#.......','.###...#.','..###.###','...#####.','....###..','....#....','....#....','..#####..','...###...'],
 undead:['..#####..','.#######.','##..#..##','##..#..##','#########','.###.###.','..#####..','..#.#.#..','..#####..'],
 golem:['..#####..','..##.##..','..#####..','#########','###.#.###','###.#.###','..#####..','..##.##..','..##.##..'],
 ghost:['...###...','..#####..','.#######.','.##.#.##.','.#######.','.#######.','.#######.','.###.###.','.#.....#.'],
 giant:['..#####..','..#####..','...###...','#########','#########','##.###.##','...###...','..##.##..','..##.##..'],
 aquatic:['......#..','..#####..','.#######.','#########','##.#####.','#########','.#######.','..#####..','......#..'],
 demon:['##.....##','###...###','.#######.','..#####..','.##.#.##.','.#######.','..#...#..','...###...','....#....'],
 machine:['....#....','...###...','..#####..','.#######.','##.###.##','#########','..#.#.#..','..#####..','.........'],
 fairy:['#.......#','##.....##','.##.#.##.','..#####..','...###...','..#####..','.##.#.##.','##.....##','....#....'],
 dragon:['##.....##','.##...##.','..#####..','.#######.','####.####','...######','......###','....####.','...##....'],
 aberration:['....#....','..#.#.#..','...###...','.#######.','###...###','##..#..##','###...###','.#######.','...#.#...'],
 divine_beast:['....#....','.#..#..#.','###.#.###','.#######.','#########','##.###.##','..#####..','...###...','....#....'],
 physical:['##.....##','###...###','.###.###.','..#####..','...###...','..#####..','.###.###.','###...###','##.....##'],
 magic:['....#....','...###...','..#.#.#..','.#..#..#.','#########','.#..#..#.','..#.#.#..','...###...','....#....'],
 weakness:['...#.#...','...#.#...','..#####..','..#...#..','####.####','..#...#..','..#####..','...#.#...','...#.#...'],
 dot:['..##.....','.####....','.####.##.','..##.####','.....####','..##..##.','.####....','.####....','..##.....'],
 lock:['...###...','..#...#..','..#...#..','.#######.','.#######.','.###.###.','.###.###.','.#######.','.#######.'],
 limit:['.#.....#.','###...###','.###.###.','..#####..','...###...','..#####..','.###.###.','###...###','.#.....#.'],
 weak:['....#....','..#.#.#..','..#.#.#..','...###...','....#....','....#....','...###...','..#####..','....#....'],
 bounty:['...###...','..#####..','...###...','.........','###...###','#########','#########','.#######.','..#####..'],
 star:['....#....','....#....','...###...','#########','.#######.','..#####..','..##.##..','.#.....#.','.........']
};
function stamp(key,centerY=15,foreground=pale){
  const rows=patterns[key];if(!rows)throw Error('Missing pixel glyph '+key);
  const mask=new Set();
  // 9×9 glyph enlarged to 13×13 using nearest-neighbor pixel clusters.
  for(let y=0;y<13;y++)for(let x=0;x<13;x++)if(rows[Math.floor(y*9/13)][Math.floor(x*9/13)]==='#')mask.add((x+9)+32*(y+centerY-6));
  for(const pos of mask){const x=pos%32,y=Math.floor(pos/32);for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[1,1]])put(x+dx,y+dy,ink);}
  for(const pos of mask){const x=pos%32,y=Math.floor(pos/32);put(x,y,mask.has(pos-32)?foreground:'#fffbe9');}
}
const digits=['###/#.#/#.#/#.#/###','..#/..#/..#/..#/..#','###/..#/###/#../###','###/..#/###/..#/###','#.#/#.#/###/..#/..#','###/#../###/..#/###','###/#../###/#.#/###','###/..#/..#/..#/..#','###/#.#/###/#.#/###','###/#.#/###/..#/###'];
function numeral(s){const w=s.length*6+(s.length-1)*2,x=16-Math.ceil(w/2);const mask=[];[...s].forEach((d,i)=>digits[Number(d)].split('/').forEach((r,y)=>[...r].forEach((a,j)=>{if(a==='#')for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)mask.push([x+i*8+j*2+dx,11+y*2+dy]);})));for(const [u,v] of mask)for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[1,1]])put(u+dx,v+dy,ink);for(const [u,v] of mask)put(u,v,pale);}
for(const [id,type,key,g] of entries){
  if(type==='equip'){const p=palettes[equipPalette(key)];faceted(p);stamp(key,15);}
  if(type==='imprint'){const p=palettes[imprintPalette(key)];tablet(p,g);stamp(key.split(':').at(-1),15);}
  if(type==='jewel'){const p=palettes[jewelPalette(key)];orb(p,key.split(':')[0]);stamp(key.split(':').at(-1),15);}
  if(type==='luck'){const p=palettes[['violet','blue','gold'][g]];crystal(p);stamp('star',15);for(let i=0;i<=g;i++)highlight(15-g*3+i*6,26,p[4]);}
  if(type==='enhance'){const p=palettes[['ash','steel','blue','cyan','jade','earth','amber','gold','red','violet','dark','white'][g]];crystal(p);numeral(key);}
  cell++;
}
// Gold is a non-material study reward, in the next cell of the same atlas.
function coin(x,y){
  ellipse(x,y+2,9,5,outline);ellipse(x,y+1,8,4,'#795029');
  ellipse(x,y-1,9,5,outline);ellipse(x,y-1,8,4,'#bd8d3e');
  ellipse(x,y-1,6,3,'#e9ca77');line(x-4,y-3,x+3,y-3,'#fff4bc');
  line(x,y-1,x+2,y-1,'#795029');put(x,y,'#795029');
}
coin(11,23);coin(11,20);coin(11,17);coin(20,23);coin(20,20);coin(20,17);coin(20,14);coin(20,11);
// PNG: RGBA, binary alpha, unfiltered scanlines, lossless compression.
function crc(buf){let x=0xffffffff;for(const b of buf){x^=b;for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);}return (x^0xffffffff)>>>0;}
function chunk(type,data){const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);b.writeUInt32BE(crc(b.subarray(4,b.length-4)),b.length-4);return b;}
const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
const rows=Buffer.alloc(height*(width*4+1));for(let y=0;y<height;y++)pixels.copy(rows,y*(width*4+1)+1,y*width*4,(y+1)*width*4);
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
writeFileSync(new URL('../game/art/items/material-icons.png',import.meta.url),png);
writeFileSync(new URL('../game/js/ui/material-icon-atlas.js',import.meta.url),'// Generated by scripts/build-material-icons.mjs. Row-major, 32px transparent cells.\nexport const MATERIAL_ICON_COLUMNS = '+cols+';\nexport const MATERIAL_ICON_IDS = Object.freeze('+JSON.stringify(entries.map(e=>e[0]),null,2)+');\nexport const MATERIAL_ATLAS_IDS = Object.freeze([...MATERIAL_ICON_IDS, "gold"]);\n');
console.log(entries.length+' material sprites, '+width+'×'+height+', '+png.length+' bytes');
