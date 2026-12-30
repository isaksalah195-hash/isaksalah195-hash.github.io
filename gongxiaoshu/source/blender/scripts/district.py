"""Low-cost urban context. No new campus places. The source grid contains
land-cover classes only, not authoritative building footprints or heights."""
import math
import random
import zlib
from pathlib import Path

# ESA WorldCover 2021 v200, N36E111, cropped to raster cols [30767,31640),
# rows [13074,13755). © ESA WorldCover project 2021, CC BY 4.0.
def cluster(city, root, boundary, mapped, segments, surface, usable):
    mask = zlib.decompress((Path(root).parents[1]/'campus/WorldCover-Yangquan-v200.zlib').read_bytes())
    assert len(mask) == 873*681

    def land(x,y):
        u = math.floor((113.6003004 + x/87973.01176 - 111)*12000)-30767
        v = math.floor((39 - 37.8775676 - y/110994.24488)*12000)-13074
        return mask[v*873+u] if 0<=u<873 and 0<=v<681 else 0

    def box(poly, padding=0):
        xx,yy=zip(*poly)
        return min(xx)-padding,min(yy)-padding,max(xx)+padding,max(yy)+padding

    # Spatial buckets keep checks local even with thousands of road links.
    index={}
    def keys(b):
        for i in range(math.floor(b[0]/100),math.floor(b[2]/100)+1):
            for j in range(math.floor(b[1]/100),math.floor(b[3]/100)+1):
                yield (i,j)
    def exclude(b):
        for k in keys(b):
            index.setdefault(k,[]).append(b)
    for poly in mapped:
        exclude(box(poly,5))
    for a,b in zip(boundary,boundary[1:]+boundary[:1]):
        length=math.dist(a,b)
        count=max(1,math.ceil(length/22))
        for i in range(count+1):
            exclude(box([(a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count)],20))
    for x,y,u,v,half in segments:
        span=math.hypot(x-u,y-v)
        n=max(1,math.ceil(span/19))
        for i in range(n):
            exclude(box([(x+(u-x)*j/n,y+(v-y)*j/n) for j in (i,i+1)],half+3.6))
    def clear(b):
        for k in keys(b):
            for x,y,u,v in index.get(k,()):
                if x<=b[2] and y<=b[3] and u>=b[0] and v>=b[1]:
                    return False
        return True

    # Oriented housing rows with varied setbacks. Keep separate from OSM.
    rng=random.Random(198406)
    palette=['B9B4A9_city','BEC0BA_city','C8BFAE_city','ACAEB0_city','C1B2A6_city']
    lots=[]
    for ix in range(-18,18):
        for iy in range(-15,21):
            cx,cy=ix*177+87,iy*175+87
            bearing=rng.choice([-.07,.02,.09,-.16,.18,.28,-.25])
            c,s=math.cos(bearing),math.sin(bearing)
            dense=sum(land(cx+i,cy+j)==50 for i in range(-75,76,25) for j in range(-75,76,25))
            if dense==0:continue
            kind=rng.random()
            tall=dense>=17 and kind<.36
            yard=dense>=14 and kind>.87
            cols,rows=(3,3) if tall else (2,3) if yard else (4,5)
            wall=rng.choice(palette)
            h0=rng.uniform(36,64) if tall else rng.uniform(8,14) if yard else rng.uniform(12,24) if dense>=15 else 8
            for i in range(cols):
                for j in range(rows):
                    a=(i+.5-cols/2)*172/cols+rng.uniform(-4,4)
                    b=(j+.5-rows/2)*167/rows+rng.uniform(-3,3)
                    x,y=cx+a*c-b*s,cy+a*s+b*c
                    if land(x,y)!=50 or not usable(x,y):continue
                    w=(rng.uniform(30,43) if tall else rng.uniform(43,68) if yard else rng.uniform(20,34))/2
                    d=(rng.uniform(14,21) if tall else rng.uniform(22,38) if yard else rng.uniform(10,17))/2
                    poly=[(x+c*u-s*v,y+s*u+c*v) for u,v in ((-w,-d),(w,-d),(w,d),(-w,d))]
                    bounds=box(poly,2.4)
                    if not clear(bounds) or not all(usable(*p) for p in poly):continue
                    neigh=[land(*p) for p in poly]+[land(x+c*u,y+s*u) for u in (-w*.5,w*.5)]
                    if 80 in neigh or neigh.count(50)<3:continue
                    z=[surface(*p) for p in poly]
                    if max(z)-min(z)>5.8:continue
                    h=round(h0*rng.uniform(.86,1.14)/3.1)*3.1
                    high=sum(z)/4+h
                    verts=[(p,q,l) for l in (min(z)-1.4,high) for p,q in poly]
                    # Open underside, dark roof, four walls = ten triangles.
                    city.push(verts,[(k,(k+1)%4,4+(k+1)%4,4+k) for k in range(4)],wall)
                    city.push(verts[4:],[(0,1,2,3)],'898E90_city')
                    # Add stepped rooftop mechanical penthouse on tall Yangquan towers for realistic skyline!
                    if h >= 30:
                        pw, pd = w * 0.46, d * 0.46
                        ph = rng.uniform(2.8, 4.8)
                        ppoly = [(x+c*u-s*v, y+s*u+c*v) for u, v in ((-pw,-pd),(pw,-pd),(pw,pd),(-pw,pd))]
                        pverts = [(p,q,l) for l in (high, high+ph) for p,q in ppoly]
                        city.push(pverts,[(k,(k+1)%4,4+(k+1)%4,4+k) for k in range(4)],'9FA3A6_city')
                        city.push(pverts[4:],[(0,1,2,3)],'767B7E_city')
                    exclude(bounds)
                    lots.append([round(x),round(y),round(2*w),round(2*d),round(bearing,2),round(h),round(high)])
    print("WORLD COVER blocks",len(lots))
    return dict(source='ESA WorldCover 2021 v200 • CC BY 4.0 • modified, class 50',
                kind='illustrative_context', status='[参考估算]', lots=lots)

