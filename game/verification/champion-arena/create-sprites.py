"""Generate original 72px RGBA pixel sprites. Does not use or alter existing art."""
from PIL import Image, ImageDraw
from pathlib import Path
import random, colorsys

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'enemies'
# Distinct palettes; dark outline, shadow, body, light, glint, accent.
HUES = [0.58,.09,.76,.51,.02,.47,.82,.13,.54,.66,.28,.90]
for idx,hue in enumerate(HUES):
    rng=random.Random(201260+idx)
    im=Image.new('RGBA',(72,72)); d=ImageDraw.Draw(im)
    def rgb(h,s,v):
        return tuple(round(x*255) for x in colorsys.hsv_to_rgb(h%1,s,v))+(255,)
    p=[(18,15,29,255),rgb(hue,.72,.28),rgb(hue,.68,.48),rgb(hue,.50,.75),rgb(hue,.22,.99),rgb(hue+.43,.75,.91)]
    def shape(pts,c=2):
        d.polygon(pts,fill=p[c],outline=p[0],width=1)
    def line(pts,c=3,w=1):
        d.line(pts,fill=p[c],width=w)
    def orb(x,y,r,c=3):
        d.ellipse((x-r,y-r,x+r,y+r),fill=p[c],outline=p[0])
        if r>2:d.arc((x-r+1,y-r+1,x+r-1,y+r-1),190,295,fill=p[4],width=1)
    def diamond(x,y,rx,ry,c=3):
        shape([(x,y-ry),(x+rx,y),(x,y+ry),(x-rx,y)],c)
        line([(x-rx+2,y),(x,y-ry+2),(x+rx-2,y)],4)
    def plate(x,y,w,h,c=2):
        shape([(x+2,y),(x+w-2,y),(x+w,y+3),(x+w-1,y+h-2),(x+2,y+h),(x,y+h-3)],c)
        line([(x+2,y+3),(x+w-3,y+3),(x+w-3,y+5)],3)
        line([(x+2,y+h-2),(x+w-3,y+h-2)],1)
    def eye(x,y):
        d.rectangle((x-1,y-1,x+2,y+1),fill=p[0]); d.point((x,y),p[5]);d.point((x+1,y),p[4])
    def facet(pts):
        shape(pts,2); cx=sum(x for x,y in pts)//len(pts);cy=sum(y for x,y in pts)//len(pts)
        d.polygon([pts[0],pts[1],(cx,cy)],fill=p[3]); d.polygon([pts[-2],pts[-1],(cx,cy)],fill=p[1])
        line([pts[0],(cx,cy)],4)
    def limb(x,y,dx,dy):
        shape([(x-4,y-2),(x+4,y-4),(x+dx+4,y+dy-2),(x+dx+4,y+dy+2),(x+dx-4,y+dy+2),(x-5,y+4)],2)
        line([(x-2,y),(x+dx-2,y+dy)],3,2)
    # Custom silhouettes, intentionally not previewed in the turn.
    if idx in (0,3,10,11):
        # articulated, different profiles and body mass
        cx=36; bulk=[8,12,14,11][(0,3,10,11).index(idx)]
        if idx==11:
            shape([(31,23),(4,8),(10,32),(17,42),(6,57),(28,50),(36,33)],1)
            shape([(41,23),(67,8),(63,34),(56,42),(66,57),(44,50),(36,33)],1)
            for side in (-1,1):
                for j in range(3): line([(36+side*6,26),(36+side*(17+j*3),16+j*9),(36+side*25,25+j*6)],3)
        limb(30,48,-9,16);limb(42,48,9,16)
        plate(17,61,16,5,1); plate(39,61,16,5,1)
        shape([(36-bulk,21),(36+bulk,21),(36+bulk+5,39),(43,53),(29,53),(36-bulk-5,39)],2)
        shape([(36-bulk+2,24),(36+bulk-2,24),(36,47)],3)
        diamond(36,34,6,8,4 if idx==11 else 2)
        limb(36-bulk,29,-14,15);limb(36+bulk,29,14,15)
        plate(36-bulk-9,24,12,12,3);plate(36+bulk-3,24,12,12,3)
        if idx==0:
            shape([(13,39),(8,37),(6,63),(9,67),(13,63),(16,38)],3)
            line([(10,42),(9,61)],4);plate(5,37,15,4,1)
        elif idx==3:
            plate(6,41,14,14,1);plate(52,41,14,14,1);orb(13,48,4,5);orb(59,48,4,5)
        elif idx==10:
            for side in (-1,1):
                for j in range(3):facet([(36+side*(bulk+1+j*2),26+j*7),(36+side*(bulk+10+j),22+j*7),(36+side*(bulk+9+j),38+j*7)])
        else:
            shape([(9,43),(5,29),(9,15),(13,28),(13,48)],4);line([(11,42),(10,23)],5)
        plate(27,8 if idx!=10 else 10,18,17,2)
        shape([(27,15),(36,7),(45,15),(42,23),(30,23)],3)
        if idx in (0,11):shape([(25,13),(22,7),(31,10),(36,3),(41,10),(50,7),(47,14)],3)
        eye(31,18);eye(40,18);line([(33,22),(39,22)],1)
    elif idx in (1,4,7,8):
        # four non-humanoid poses, elongated limbs and tail
        if idx in (4,7):
            shape([(33,24),(22,8),(6,6),(11,22),(4,38),(19,33),(27,42),(35,33)],1)
            shape([(40,24),(51,8),(66,6),(61,22),(68,38),(53,33),(45,42),(37,33)],1)
            for side in (-1,1):
                line([(36+side*8,29),(36+side*14,12),(36+side*27,8)],3,2)
                line([(36+side*13,17),(36+side*25,24),(36+side*30,35)],3)
        if idx==8:
            for j in range(4):
                x=12+j*15
                shape([(x+6,45),(x+4,27-j%2*4),(x-3,15+j%2*3),(x+1,9+j%2*3),(x+9,16+j%2*3),(x+12,35)],2)
                orb(x+1,16+j%2*3,6,3);eye(x-1,15+j%2*3)
        shape([(17,37),(28,28),(50,29),(60,43),(52,55),(30,55),(14,47)],2)
        shape([(19,37),(28,30),(49,31),(55,38),(29,43)],3)
        for x,y,dx in [(23,48,-7),(31,51,-3),(47,50,5),(53,46,9)]:
            limb(x,y,dx,12);plate(x+dx-5,y+10,10,4,1)
        shape([(54,42),(65,32),(66,23),(69,28),(69,39),(58,51)],2)
        line([(57,43),(65,35),(67,28)],3)
        if idx!=8:
            shape([(15,33),(13,21),(20,15),(31,19),(35,29),(26,39),(9,39),(6,34)],2)
            shape([(13,23),(19,12),(21,17),(28,11),(31,21),(24,27)],3)
            eye(19,27);eye(27,27);line([(8,35),(21,35)],4)
            if idx==1:
                shape([(32,30),(29,19),(34,13),(43,16),(47,25),(39,34)],2)
                eye(35,22);eye(41,22)
        for j in range(5):diamond(31+j*4,32+(j%2)*2,2,3,3)
        if idx==7:diamond(36,42,6,7,5)
    else:
        # hovering / sprawling profiles, different overall geometry
        if idx==2:
            shape([(36,5),(23,15),(24,26),(15,37),(7,58),(27,64),(36,59),(45,64),(65,58),(57,37),(48,26),(49,15)],1)
            shape([(36,9),(27,20),(31,30),(19,50),(36,55),(53,50),(41,30),(45,20)],2)
            facet([(36,12),(45,21),(36,34),(27,21)]);eye(32,23);eye(39,23)
            orb(14,40,6,3);orb(58,40,6,3)
            diamond(36,43,6,8,5)
        elif idx==5:
            shape([(32,25),(5,11),(7,35),(25,43),(8,58),(26,62),(36,45)],2)
            shape([(40,25),(67,11),(65,35),(47,43),(64,58),(46,62),(36,45)],2)
            for side in (-1,1):
                for j in range(3): facet([(36+side*6,30),(36+side*(16+j*4),15+j*12),(36+side*(25-j*2),31+j*10)])
            facet([(36,15),(43,26),(41,50),(36,62),(31,50),(29,26)])
            orb(36,18,5,3);eye(34,17);eye(39,17)
        elif idx==6:
            for j in range(7):
                x=7+j*9;y=60-abs(3-j)*3
                shape([(36,35),(x+3,y-8),(x,y),(x-4,y-4),(x-2,y-13),(27,38)],2)
                line([(35,36),(x,y-8)],3)
            shape([(36,7),(49,12),(57,30),(49,45),(36,50),(23,45),(15,30),(23,12)],2)
            orb(36,28,12,1);orb(36,28,7,5);orb(36,28,3,0)
            for x,y in [(25,16),(47,16),(23,38),(49,38)]:orb(x,y,4,3);eye(x,y)
        else:
            d.ellipse((8,8,64,64),outline=p[1],width=4)
            d.arc((9,9,63,63),210,320,fill=p[4],width=2)
            for j in range(12):
                import math
                a=j*math.pi/6;x=round(36+27*math.cos(a));y=round(36+27*math.sin(a))
                diamond(x,y,3,3,2 if j%2 else 3)
            facet([(36,11),(49,27),(44,45),(36,62),(28,45),(23,27)])
            diamond(36,33,9,11,5);eye(32,32);eye(39,32)
            limb(24,31,-8,11);limb(48,31,8,11)
    # Small material-specific highlights on opaque surfaces; no floating noise.
    for j in range(45):
        x,y=rng.randrange(5,67),rng.randrange(5,67)
        if im.getpixel((x,y))==p[3] and (idx+j)%3==0 and im.getpixel((x-1,y))==p[3]:
            d.point((x,y),p[4])
    assert im.getbbox() and im.getbbox()[0]>=0 and im.getbbox()[2]<=72
    im.save(OUT/f'champion_trial_v1_{idx+1}.png',optimize=True)
