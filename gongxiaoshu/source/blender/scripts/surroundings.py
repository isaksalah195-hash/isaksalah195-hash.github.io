"""Off-campus DEM and mapped assets. District estimates have their own layer and provenance."""
from district import cluster
from pathlib import Path
import json
import math
from functools import lru_cache

WIDTHS = dict(motorway=14, trunk=12, primary=11, secondary=9, tertiary=7,
              residential=5.6, unclassified=5.4, living_street=4.6)


def decode(coords):
    # Packed WGS84 delta pairs. Reset at each ring, including multipolygon parts.
    x = y = 0
    for i in range(0, len(coords), 2):
        x += coords[i]
        y += coords[i + 1]
        yield ((x / 1e7 - 113.6003004) * 87973.01176, (y / 1e7 - 37.8775676) * 110994.24488)


def features(root, layer):
    seen = set()
    for tile in sorted((Path(root) / layer / '14').glob('*/*.json')):
        for f in json.loads(tile.read_text(encoding='utf8'))['f']:
            uid = f['t'] + str(f['id'])
            if uid in seen:
                continue
            seen.add(uid)
            yield uid, f['tags'], f['g']


def inside(x, y, boundary):
    odd = False
    for (a, b), (c, d) in zip(boundary, boundary[1:]):
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
            odd = not odd
    return odd


def build_surroundings(out, city, root, boundary, raw, ref, height):
    # Align the inner edge to the 4 m play grid. Fan-triangulate only the seam
    # at 4 m, then sample the z13 elevation at 32 m in the distance.
    west, east, south, north = -440, 488, -96, 1072
    def clamp(x, lo, hi):
        return max(lo, min(hi, x))

    @lru_cache(None)
    def elevation(x, y):
        a, b = clamp(x, west, east), clamp(y, south, north)
        d = math.hypot(x - a, y - b)
        if d == 0:
            return height(x, y)
        # Fade only the correction at the grid edge. Keep real valley gradients.
        t = clamp(d / 192, 0, 1)
        delta = height(a, b) - (raw(a, b) - ref) if t < 1 else 0
        return raw(x, y) - ref + (1 - t * t * (3 - 2 * t)) * delta

    xs = list(range(west - 2688, east + 2689, 32))
    ys = list(range(south - 2496, north + 2497, 32))
    # North-south extent (1168 m) is not an exact multiple of 32.
    ys = sorted(set(ys + [north]))
    vs, fs, lookup = [], [], {}
    def vert(x, y):
        if (x, y) not in lookup:
            lookup[x, y] = len(vs)
            vs.append((x, y, elevation(x, y)))
        return lookup[x, y]

    for a, c in zip(xs, xs[1:]):
        for b, d in zip(ys, ys[1:]):
            if west <= a < east and south <= b < north:
                continue
            corners = [(a, b), (c, b), (c, d), (a, d)]
            seam = ((a == east or c == west) and south <= b < north or
                    (b == north or d == south) and west <= a < east)
            if seam:
                ring = []
                for (x, y), (u, v) in zip(corners, corners[1:] + corners[:1]):
                    n = 1
                    if x == u and x in (west, east) and south <= min(y, v) < north:
                        n = abs(y - v) // 4
                    elif y == v and y in (south, north) and west <= min(x, u) < east:
                        n = abs(x - u) // 4
                    ring.extend(vert(x + (u-x)*k/n, y + (v-y)*k/n) for k in range(n))
                j = vert((a+c)*.5, (b+d)*.5)
                fs.extend((j, m, n) for m, n in zip(ring, ring[1:] + ring[:1]))
            else:
                p, q, r, s = [vert(*pt) for pt in corners]
                fs.extend([(p, q, s), (q, r, s)])
    out.push(vs, fs, '7AA856_hill', True)

    def surface(x, y):
        if west <= x <= east and south <= y <= north:
            return height(x, y)
        # Match the two terrain triangles rather than the finer DEM underneath.
        import bisect
        i, j = bisect.bisect_right(xs, x)-1, bisect.bisect_right(ys, y)-1
        a, c = xs[i:i+2]
        b, d = ys[j:j+2]
        u, v = (x-a)/(c-a), (y-b)/(d-b)
        if u + v < 1:
            return elevation(a,b)*(1-u-v) + u*elevation(c,b) + v*elevation(a,d)
        return elevation(c,d)*(u+v-1) + (1-u)*elevation(a,d) + (1-v)*elevation(c,b)

    def usable(x, y):
        return (xs[0]+20 < x < xs[-1]-20 and ys[0]+20 < y < ys[-1]-20
                and not inside(x, y, boundary))

    mapped, segments = [], []
    footprints = []
    for uid, tags, groups in features(root, 'buildings'):
        if not tags.get('building') or tags.get('building') == 'no':
            continue
        for group in groups:
            if len(group) != 1:  # Don't fill courtyard holes.
                continue
            poly = list(decode(group[0]))
            if len(poly) < 4 or poly[0] != poly[-1]:
                continue
            poly.pop()
            if not all(usable(*v) for v in poly):
                continue
            x, y = [sum(a)/len(a) for a in zip(*poly)]
            if not usable(x, y):
                continue
            try:
                h = float(tags.get('height', '').strip(' m'))
                source = 'height'
            except (ValueError, AttributeError):
                source = 'estimate'
                try:
                    h = 3.2 * float(tags['building:levels'])
                    source = 'levels'
                except (ValueError, TypeError, KeyError):
                    h = {'house': 6.4, 'apartments': 19.2, 'industrial': 8, 'retail': 8}.get(tags['building'], 11.2)
            z = [surface(*v) for v in poly]
            top = max(z) + clamp(h, 3, 125)
            out.prism(poly, min(z)-1, top, ('B4B3AA_stucco','ADB1B0_stucco','BFBAB0_stucco')[int(uid[1:])%3])
            out.prism(poly, top, top+.26, '91979B_stone')
            mapped.append(poly)
            footprints.append([uid,round(x),round(y),source])

    streets = []
    for uid,tags,groups in features(root,'roads'):
        kind = tags.get('highway','').removesuffix('_link')
        if kind not in WIDTHS or tags.get('tunnel','no') != 'no':
            continue
        half = WIDTHS[kind] * (.32 if tags['highway'].endswith('_link') else .5)
        drew = False
        for group in groups:
            line = list(decode(group[0]))
            for (x,y),(u,v) in zip(line,line[1:]):
                dx,dy = u-x,v-y
                length = math.hypot(dx,dy)
                if length < .4 or min(x,u)>xs[-1] or max(x,u)<xs[0] or min(y,v)>ys[-1] or max(y,v)<ys[0]:
                    continue
                ax,ay = -dy/length*half, dx/length*half
                segments.append((x,y,u,v,half))
                n = math.ceil(length/12)
                seg, faces = [], []
                prev = False
                for i in range(n+1):
                    a,b = x+dx*i/n, y+dy*i/n
                    if not usable(a,b) or not usable(a+ax,b+ay) or not usable(a-ax,b-ay):
                        prev=False
                        continue
                    k = len(seg)
                    for p,q in ((a-ax,b-ay),(a+ax,b+ay)):
                        seg.append((p,q,surface(p,q)+.24))
                    if prev:
                        faces.extend([(k-2,k,k+1),(k-2,k+1,k-1)])
                    prev=True
                if faces:
                    out.push(seg,faces,'77797A_asphalt')
                    drew=True
        if drew:
            streets.append(uid)
    print('LOCAL BACKDROP',len(footprints),'footprints',len(streets),'roads')
    context = cluster(city,root,boundary,mapped,segments,surface,usable)
    return dict(context=context,footprints=footprints, roads=streets, terrain='Terrarium z13', heightStatus='[参考估算]')

