"""Generate the full Shanxi Institute of Technology (Yangquan Campus) 3D scene from archived
OSM footprints, Terrarium elevation tiles, V0.3/V0.4 spatial archive records, and reference video details.

Strictly preserves:
- South-axis plan coordinates. Vertical exaggeration in scenic_rise is artistic [参考估算].
- User-confirmed names & locations: Q01=致学楼, Q02=思贤楼, R04=大学生双创中心 (between L02 & S02),
  H08=小二楼 (2nd floor of F05 学汇苑餐厅, co-located without duplicating building), H16=体育馆一层
- Overlap candidates (H10->B03, H12->B07, H13->B06, H14->B02, S07->S01) & unlocated gap items
  kept as metadata records without fabricating duplicate or unlocated buildings
- Survey status tags ([参考估算] / [待核实], measuredHeight=None)

Run: blender -b --factory-startup --python-exit-code 1 -P blender/scripts/campus.py
"""
import os, sys, random
sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
from kit import *
from surroundings import build_surroundings
import landmarks, frontages
from functools import lru_cache

reset()
rng = random.Random(1984)
src = json.loads((ROOT / 'campus/sxit-review-data-v0.3.json').read_text(encoding='utf8'))
records = {a['id']: a for a in src['items']}
visual = []
places = []
ground = Batch()
solid = Batch()
grass = Batch()
roads = Batch()

fontpath = next(
    (
        p
        for p in [
            os.getenv('CAMPUS_FONT'),
            'C:/Windows/Fonts/simkai.ttf',
            'C:/Windows/Fonts/simhei.ttf',
            '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        ]
        if p and Path(p).is_file()
    ),
    None,
)
if not fontpath:
    raise Exception('Set CAMPUS_FONT to a Chinese font file')
font = bpy.data.fonts.load(fontpath)
front_font = bpy.data.fonts.load('C:/Windows/Fonts/simhei.ttf') if Path('C:/Windows/Fonts/simhei.ttf').is_file() else font


def place(batch, id, zone, pos, info, extra=None):
    a = records[id]
    if batch is not None:
        ob = batch.finish(id)
        ob['placeId'] = id
        visual.append(ob)
    entry = dict(
        id=id,
        name=a['name'],
        zone=zone,
        anchor=pos,
        info=info,
        note=a['note'],
        where=a['where'],
        floor=a['floor'],
        ref=a['ref'],
    )
    if extra:
        entry.update(extra)
    places.append(entry)


def smooth(t):
    t = min(1.0, max(t, 0.0))
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return a + (b - a) * t


def box_mask(x, y, cx, cy, hw, hh, feather=24.0):
    return (1.0 - smooth((abs(x - cx) - hw) / feather)) * (1.0 - smooth((abs(y - cy) - hh) / feather))


# Sample cached z13 Terrarium Terrain Tiles, RGB data kept linear.
@lru_cache(None)
def tile(ix, iy):
    im = bpy.data.images.load(str(ROOT / f'public/sxit-data/elevation/13/{ix}/{iy}.png'))
    im.colorspace_settings.name = 'Non-Color'
    p = list(im.pixels[:])
    bpy.data.images.remove(im)
    return [
        round(p[j] * 255) * 256 + round(p[j + 1] * 255) + round(p[j + 2] * 255) / 256 - 32768
        for j in range(0, len(p), 4)
    ]


def raw(x, y):
    lon = 113.6003004 + x / 87973.01176
    lat = 37.8775676 + y / 110994.24488
    u = (lon + 180) / 360 * 8192 * 256 - 0.5
    v = (1 - math.asinh(math.tan(radians(lat))) / pi) * 4096 * 256 - 0.5
    i, j = int(u), int(v)

    def q(p, r):
        return tile(p // 256, r // 256)[(255 - r % 256) * 256 + p % 256]

    return mix(mix(q(i, j), q(i + 1, j), u - i), mix(q(i, j + 1), q(i + 1, j + 1), u - i), v - j)


ref = raw(0, 0)
assert 400 < ref < 1200, ref


def north_terraces(x, y, z):
    """User-confirmed relative levels. All terrace boundaries and grades [参考估算]."""
    if y <= 608:
        return z
    # Lower approach from the west courts; keep S03, S02 and their link level.
    low = 16.
    # Keep R01 and the west courts on their old level, taper in the clear
    # triangular space between the two oblique outlines S04 and S03.
    west = smooth((y-752+min(0,(x+288)*.85))/16) * (1-smooth((x+256)/24))
    approach = smooth((y-720)/48) * (1-smooth((x+132)/24))
    z = mix(z, low, max(west, approach) * smooth((x+412)/48))
    if y <= 732:
        return z
    # Two athletic benches and a gently climbing longitudinal access road.
    # Leave the old gym, park and S01 intact. R04 has its own flat landing.
    r04 = 22. - 6.*smooth((y-780)/16)
    west_pad = mix(low, r04, smooth((x+144)/40))
    # The road rises from the park junction to the CD10 courtyard.
    road = 25. + 11.*smooth((y-740)/200)
    upper = 30. + 6.*smooth((y-852)/16)
    east = mix(road, upper, smooth((x-28)/8))
    # A battered face below the road, tapering into the north approach.
    foot = mix(west_pad, road, smooth((y-948)/100))
    # R04's eastern relation ring extends to x=17.8 at y=754..775.
    # Keep both rings on the same level before introducing the cut.
    cut = mix(smooth((x-20)/4), smooth((x-12)/8), smooth((y-780)/12))
    top = mix(foot, east, cut)
    start = mix(732., 736., smooth((x-12)/8))
    reach = smooth((y-start)/12)
    # Keep the west pad continuous right up to the boundary.
    return mix(z, top, reach * smooth((x+280)/24) * (1-smooth((x-280)/92)))


PLAZA_RISE=14.
def scenic_rise(x,y):
    # Extra relief [参考估算]. Keep the forecourt, major plazas, sports terraces
    # and east/west height difference intact. Fade into the sampled outskirts.
    a=8*smooth((y-36)/104)+6*smooth((y-148)/96)
    early=smooth((y-288)/112)
    late=smooth((y-420)/44)
    b=6*mix(late,early,smooth((x+65)/47))
    return (a+b)*smooth((x+440)/90)*(1-smooth((x-310)/178))

def sample(x, y):
    # Original South-Axis terrain formula preserved verbatim for y <= 430, |x| <= 210
    h = raw(x, y) - ref
    t = (
        0
        if y <= 10
        else (y - 10) * 0.054
        if y < 148
        else 7.452 + (y - 148) * 0.038
        if y <= 270
        else 12.088 + (y - 270) * 0.053
        if y <= 420
        else 20.038 + (y - 420) * 0.012
    )
    k = smooth((abs(x) - 19) / 134)
    z = mix(t, h, k * (0.57 if y <= 430 else 0.28))
    z = mix(z, 12.088, (1 - smooth((abs(y - 270) - 13) / 24)) * (1 - smooth((abs(x) - 18) / 55)))
    z = mix(z, 13.4, (1 - smooth((abs(x + 106) - 47) / 31)) * (1 - smooth((abs(y - 318) - 27) / 22)))
    z = mix(z, 15.1, (1 - smooth((abs(x + 106) - 44) / 28)) * (1 - smooth((abs(y - 381) - 28) / 14)))
    z = mix(z, 0, (1 - smooth((abs(y) - 15) / 22)) * (1 - smooth((abs(x) - 30) / 22)))

    # Extended Campus Terraces (only active outside South-Axis core so check.html heights stay exact!)
    north_blend = smooth((y - 432) / 36)
    west_blend = smooth((-x - 215) / 32)
    east_blend = smooth((x - 205) / 35)

    if north_blend > 0:
        # B04 Gymnasium & S01 East Stadium flat athletic terrace (z = 21.8m)
        z = mix(z, 21.8, north_blend * box_mask(x, y, 88, 608, 155, 118, 28))
        # Mid-West Shangneng Dormitory & Canteen terrace (z = 21.2m)
        z = mix(z, 21.2, north_blend * box_mask(x, y, -135, 545, 95, 72, 26))
        # R04 Innovation Center, S02 West Stadium, S05 North Courts & CD01-13 Chongde Dormitory plateau (z = 25.0m)
        z = mix(z, 25.0, north_blend * box_mask(x, y, 65, 875, 215, 138, 32))
        # S03 NW Ball Sports Arena terrace (z = 25.4m)
        z = mix(z, 25.4, north_blend * box_mask(x, y, -232, 835, 88, 65, 28))

    if west_blend > 0:
        # R02 Engineering Innovation, R01 Engineering Training Center & S04 West Basketball Courts terrace
        z = mix(z, 17.6, west_blend * box_mask(x, y, -295, 395, 55, 68, 24))
        z = mix(z, 21.6, west_blend * box_mask(x, y, -325, 635, 64, 132, 26))

    if east_blend > 0:
        # R03 Rose Tech Park & G02 East Gate gentle approach road terrace
        east_target = mix(15.2, 11.4, smooth((x - 210) / 235))
        z = mix(z, east_target, east_blend * box_mask(x, y, 335, 330, 125, 85, 30))

    # Street video 00:05–00:29. The clinic lane sits below the gym terrace.
    # Two 3.2 m rises with a level intermediate landing [参考估算].
    if -97 < x < 111 and 444 < y < 644:
        blend = (smooth((x+97)/49) * (1-smooth((x-72)/39)) *
                 smooth((y-444)/16) * (1-smooth((y-604)/40)))
        lift = max(0,min(8,y-472)) + max(0,min(8,y-484))
        z = mix(z,21.4 + lift*.4, blend)
    # Keep the south podium and first riser level within the existing plaza.
    if 128 < x < 200 and 385 < y < 465:
        z = mix(z,22.25,box_mask(x,y,164,425,28,30,9))

    # L02: continuous south hollow, asymmetric ridge and level pads. All heights
    # are visual estimates (not survey data). Bake before the shared grid is built.
    if -280 < x < 16 and 603 < y < 752:
        mask = box_mask(x, y, -132, 677, 106, 45, 24)
        ridge = math.exp(-(((x+137)/86)**2 + ((y-689)/37)**2))
        spur = math.exp(-(((x+47)/50)**2 + ((y-700)/26)**2))
        hollow = math.exp(-(((x+102)/19)**2 + ((y-638)/17)**2))
        hill = 22.6 + 12.7*ridge + 4.8*spur - 3.35*hollow
        for px,py,r,fade,z0 in [(-178,682,7,13,32.4),(-128,686,12,13,35.2),
                                (-18,704,6,14,28.3),(-102,638,10,16,20.65)]:
            hill = mix(hill,z0,1-smooth((math.hypot(x-px,y-py)-r)/fade))
        # A smooth run under the visible stair treads. Small landings at each end.
        ramp = 24.6 + 10.6 * max(0,min(1,(y-652)/24))
        hill = mix(hill,ramp,box_mask(x,y,-136,664,4,12,10))
        z = mix(z,hill,mask)
    # Dining forecourts meet the lower residential lane. Stop the gym bench
    # east of the restaurant, leaving a planted transition along its rear.
    z=mix(z,21.2,box_mask(x,y,-74,546,30,24,17))
    z=mix(z,21.2,box_mask(x,y,-158,478,20,36,22))
    return north_terraces(x,y,z)+scenic_rise(x,y)


# Grid aligned on multiples of 4m so [-256..256, -80..544] vertices match Stage-2 grid 100%!
step = 4
left = -440
bottom = -96
cols = 233  # -440 .. +488
rows = 293  # -96 .. +1072
grid = [[sample(left + i * step, bottom + j * step) for i in range(cols)] for j in range(rows)]


def height(x, y):
    a = max(0.0, min(cols - 1.001, (x - left) / step))
    b = max(0.0, min(rows - 1.001, (y - bottom) / step))
    i, j = int(a), int(b)
    u = a - i
    v = b - j
    t = grid[j]
    w = grid[j + 1]
    if u + v <= 1:
        return t[i] * (1 - u - v) + u * t[i + 1] + v * w[i]
    return w[i + 1] * (u + v - 1) + (1 - u) * w[i] + (1 - v) * t[i + 1]


print('TERRAIN G01 raw', ref, 'profile', [round(height(0, y), 2) for y in (0, 90, 150, 270, 410, 565, 760, 940)])
verts = [(left + i * step, bottom + j * step, z) for j, row in enumerate(grid) for i, z in enumerate(row)]
fs = []
for j in range(rows - 1):
    for i in range(cols - 1):
        p = j * cols + i
        fs.extend([(p, p + 1, p + cols), (p + 1, p + 1 + cols, p + cols)])
from grassmesh import adaptive
grass.push(*adaptive(verts,cols,rows), '7AA856_grass', True)
ground.push(verts, fs, '888888')
visual.append(grass.finish('Lawn', False, uv_scale=0.125))

# ---------------------------------------------------------------------------
# Semantic Material Palette
# ---------------------------------------------------------------------------
MAT_ASPHALT_MAIN = '4D535C_asphalt'
MAT_ASPHALT_SEC = '596069_asphalt'
MAT_CURB_YELLOW = 'DFC16D_stone'
MAT_CURB_STONE = 'CFC7B8_stone'
MAT_PAVER_WARM = 'C5AB94_paver'
MAT_PAVER_PATH = 'D5C7B2_paver'
MAT_MARK_WHITE = 'F2F4F0_mark'
MAT_MARK_YELLOW = 'F4CA59_mark'

MAT_GRANITE_LIGHT = 'EAE5DC_granite'
MAT_GRANITE_WARM = 'DDD4C5_granite'
MAT_GRANITE_MID = 'BEB4A4_granite'
MAT_GRANITE_DARK = '5E6166_granite'
MAT_PLAZA_TILE = 'DCD4C6_plaza'
MAT_PLAZA_JOINT = 'ABA293_stone'
MAT_STEP_STONE = 'CFCBC3_granite'
MAT_WALL_STONE = '958A7B_stone'
MAT_BRICK_RED = '9E4738_paver'

MAT_RED_WALL = 'B92D2A_redwall'
MAT_RED_DEEP = '9A2220_redwall'
MAT_CORAL_WALL = 'C84338_redwall'
MAT_TERRACOTTA = 'B54C3D_redwall'
MAT_ORANGE_IND = 'D95B2B_redwall'
MAT_BLUE_ACCENT = '215EAB_stucco'
MAT_ORANGE_ACCENT = 'E57B28_stucco'
MAT_CREAM_WALL = 'EFEAE0_stucco'
MAT_YELLOW_CANTEEN = 'F2DFAC_stucco'
MAT_BUFF_WALL = 'EAD3AA_stucco'
MAT_GOLD_BUFF = 'E3BE7A_stucco'
MAT_WHITE_TRIM = 'F6F4EF_stucco'
MAT_SILVER_CLAD = 'D4DBE0_metal'
MAT_SOFFIT = 'DFD3BE_metal'
MAT_ROOF_SLATE = '67737D_stone'
MAT_ROOF_RED = 'A64438_redwall'
MAT_ROOF_BLUE = '2C82C9_metal'
MAT_AQUA_WALL = '3AA89E_stucco'

MAT_TRACK_RED = 'BC4336_paver'
MAT_TURF_DARK = '3C8438_grass'
MAT_TURF_LIGHT = '4E9B43_grass'
MAT_COURT_GREEN = '2E7B52_paver'
MAT_COURT_BLUE = '2968A8_paver'

MAT_GLASS_CURTAIN = '1F5582_glass'
MAT_GLASS_BLUE = '2C6693_glass'
MAT_GLASS_LIGHT = '4C86B0_glass'
MAT_GLASS_DARK = '173A59_glass'
MAT_MULLION = 'C8D0D7_metal'
MAT_DARK_METAL = '3D454F_metal'
MAT_BRONZE = '8B5A36_metal'
MAT_GOLD = 'E5AE4E_gold'
MAT_LACQUER_RED = 'D9251D_lacquer'
MAT_LACQUER_BRIGHT = 'EE3D2C_lacquer'
MAT_FLAME_CORE = 'FF9624_emissive'
MAT_LAMP_GLOW = 'FFF5C0_lamp'
MAT_WOOD_DARK = '5A3826_wood'
MAT_WOOD_WARM = 'B8834A_wood'
MAT_PERGOLA = 'E4BE74_wood'
MAT_CAR_WHITE = 'F4F7FA_car'
MAT_CAR_BLUE = '1F63C6_car'
MAT_CAR_SILVER = 'C6CDD4_car'
MAT_CAR_DARK = '2B313A_car'


# ---------------------------------------------------------------------------
# Full-Campus Road Network (All 14 Campus Highway Segments + Connectors)
# ---------------------------------------------------------------------------
def stripe(x, y, u, v, start, end, dz, c, batch=roads):
    dx, dy = u - x, v - y
    L = math.hypot(dx, dy)
    if L < 0.05:
        return
    nx, ny = -dy / L, dx / L
    along = max(1, math.ceil(L / (0.72 if -252 < x < 0 and 620 < y < 739 else 2.2)))
    across = max(1, math.ceil(abs(end - start) / (0.75 if -252 < x < 0 and 620 < y < 739 else 2.0)))
    vs = []
    fs_local = []
    for j in range(along + 1):
        for i in range(across + 1):
            w = mix(start, end, i / across)
            a = x + dx * j / along + nx * w
            b = y + dy * j / along + ny * w
            vs.append((a, b, height(a, b) + dz))
            if i and j:
                k = len(vs) - 1
                fs_local.append((k - across - 2, k - 1, k, k - across - 1))
    batch.push(vs, fs_local, c, True)


def road_joint_cap(x, y, r, dz, c):
    n = 16
    zc = height(x, y) + dz
    vs = [(x, y, zc)]
    for i in range(n):
        a = 2 * pi * i / n
        px, py = x + r * cos(a), y + r * sin(a)
        vs.append((px, py, height(px, py) + dz))
    roads.push(vs, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], c, True)


def clip_road(pts):
    return [(x, y) for x, y in pts if -425 <= x <= 465 and -85 <= y <= 1045]


def path(coords, half, main=False):
    coords = clip_road(coords)
    if len(coords) < 2:
        return
    surf = MAT_ASPHALT_MAIN if main else MAT_ASPHALT_SEC
    off = 0.056 if main else 0.042
    for idx, (x, y) in enumerate(coords):
        if 0 < idx < len(coords) - 1:
            road_joint_cap(x, y, half + (3.1 if main else 1.8), off - 0.012, MAT_PAVER_WARM)
            road_joint_cap(x, y, half, off - 0.002, surf)
    for (x, y), (u, v) in zip(coords, coords[1:]):
        stripe(x, y, u, v, -half, half, off, surf)
        for s in (-1, 1):
            def edge(a, b, z, c):
                stripe(x, y, u, v, *sorted((s * a, s * b)), off + z, c)

            edge(half, half + 0.22, 0.024, MAT_CURB_YELLOW if main else MAT_CURB_STONE)
            edge(half + 0.22, half + (3.25 if main else 1.95), 0.006, MAT_PAVER_WARM)
            edge(half + (3.25 if main else 1.95), half + (3.45 if main else 2.12), 0.014, MAT_CURB_STONE)
            if main:
                edge(half - 0.45, half - 0.33, 0.009, MAT_MARK_WHITE)
        if not main:
            continue
        L = math.hypot(u - x, v - y)
        for j in range(3, int(L) - 4, 8):
            a = x + (u - x) * j / L
            b = y + (v - y) * j / L
            if abs(b - 270) < 18 or b < 18 or abs(b - 151) < 8:
                continue
            stripe(a, b, a + (u - x) * 3.2 / L, b + (v - y) * 3.2 / L, -0.075, 0.075, 0.068, MAT_MARK_YELLOW)
            if j % 40 == 3 and b > 38:
                for s in (-1, 1):
                    lane_off = s * 2.85
                    stripe(a, b, a + (u - x) * 2.4 / L, b + (v - y) * 2.4 / L, lane_off - 0.09, lane_off + 0.09, 0.069, MAT_MARK_WHITE)
                    stripe(a + (u - x) * 2.2 / L, b + (v - y) * 2.2 / L, a + (u - x) * 3.1 / L, b + (v - y) * 3.1 / L, lane_off - 0.34, lane_off + 0.34, 0.069, MAT_MARK_WHITE)


# Adjust only the upper lane's bend by a few metres to clear the bank [参考估算].
for line in src['roads']:
    for point in line:
        if abs(point[0]-21.61)<.1 and abs(point[1]-741.01)<.1:
            point[0] = 27.
main = src['roads'][1][2:]
# Build all campus roads across South, Central, East, West, and North zones!
for index in (8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 23):
    path(src['roads'][index], 4.4 if index in (9, 10, 11, 13, 15, 18) else 4.0)
path(src['roads'][17][:15], 5.5, True)
path(main, 6.1, True)
# North extension connecting central axis (5.34, 415) -> B04 Gymnasium plaza (5, 498)
path([(46.0, 417.0), (46.0, 467.25)], 3.45)
# Paving and kerbs of the lower service lane. Maintain a clear view down the steps.
stripe(-49,467.23,73,467.23,-3.12,3.12,.065,'858688_asphalt')
stripe(-49,462,73,462,-2.22,2.11,.062,'BBA593_paver')
stripe(-49,471.57,73,471.57,-1.22,1.18,.064,'C1B6A4_paver')
for l,r in ((-49,36.2),(55.8,73)):
    for cy in (464.07,470.39):
        stripe(l,cy,r,cy,-.12,.12,.089,MAT_CURB_STONE)
stripe(37,446,55,446,-22,18,.049,'C0B19D_paver')
stripe(-44,498.67,69,495.1,-6.82,-4.48,.088,'BC8F78_paver')
stripe(-44,498.67,69,495.1,4.48,7.34,.088,'BC8F78_paver')
stripe(-44,498.67,69,495.1,7.42,7.66,.10,MAT_CURB_STONE)
stripe(-30,519,68,516,-10.82,12.55,.047,'B3AAA1_paver')
stripe(137.6,784.85,137.6,851.68,-12.28,.3,.061,'AAA7A0_paver')
stripe(161,396,182,396,-6,6,.058,MAT_PLAZA_TILE)
for tx in (139.4,143.2,147.):
    stripe(tx,785,tx,851.55,-.018,.018,.069,'807E79_stone')
for ty in range(788,852,5):
    stripe(137.65,ty,149.8,ty,-.014,.014,.07,'807E79_stone')
# Northwest road connecting West Loop (-267, 693) -> S03 Ball Sports Arena & S02 West Stadium
path([(-250.0, 728.0), (-265.0, 765.0), (-155.0, 842.0), (-102.0, 842.0)], 4.0)
path([(-104.0, 746.0), (-104.0, 800.0), (7.0, 798.0)], 3.8)

# Building & Dormitory Courtyard Connector Walkways
for x0, y0, x1, y1 in [
    (10, 110, 52, 110), (9, 200, 144, 200), (-11, 159, -80, 159),
    (-13, 197, -87, 197), (-11, 241, -89, 241),
    # B06 思辨楼 east-west axial walkways & north axial walkway to 博学广场 / 思齐楼 (matches official map!)
    (9, 358, 50, 358), (123, 358, 160, 358), (87.7, 368.5, 87.7, 408),
    # Q01 致学楼 & B02 勤学楼 courtyard perimeter walkways
    (46, 208, 148, 208), (44, 153, 44, 208), (146, 153, 146, 208),
    (-23, 315, -23, 408), (-103, 278, -103, 302), (-65, 313, 2, 313),
    # North Chongde dormitory courtyard walkways (y=941.5 avenue in front of C-shaped CD10!)
    (83, 784.8, 198, 784.8), (80, 798, 94, 798),
    (84, 826, 96, 826), (107.6,784.8,107.6,789.6), (83, 902, 258, 902), (83, 941.5, 258, 941.5),
    (103, 941.5, 103, 947.2), (179, 941.5, 179, 947.2), (141, 941.5, 141, 973.5),
    # Mid-west Shangneng dormitory & canteen walkways
    (-262, 542, -113, 542), (-264, 580, -111, 580), (-113, 546, -97, 546), (-159,433,-158.7,460),
    # Forecourt of B04, west side connection to the indoor pool guide.
    (3.5, 514, 3.5, 536.6), (3.5, 519, 42, 519),
]:
    stripe(x0, y0, x1, y1, -2.35, 2.35, 0.056, MAT_PAVER_PATH)
    for s in (-1, 1):
        stripe(x0, y0, x1, y1, *sorted((s * 2.35, s * 2.52)), 0.064, MAT_CURB_STONE)

# Roadside & campus parking lots (South Gate East Parking, North Dorm Parking, B04 Gym Parking)
for x0, y0, x1, y1, w0, w1 in [
    (6.2, 108, 6.8, 130, 0.0, 3.3),
    (14.0, -24, 26.0, -24, -4.5, 4.5),
    (-28.0, -22, -16.0, -22, -4.5, 4.5),
    (16.0, 44.0, 66.0, 44.0, -14.0, 14.0),  # Official map: 停车场 immediately south of 朝阳广场!
    (39.0, 833.0, 71.0, 833.0, -24.0, 24.0),  # Official map: North 生活区停车场 south of 北篮球场!
    (38.0, 267, 68.0, 266, 4.2, 9.2),
    (-10.0, 514, 58.0, 511, -3.8, 3.8),  # Parking plaza south of B04 Gymnasium (video 01:58!)
]:
    stripe(x0, y0, x1, y1, w0, w1, 0.052, MAT_ASPHALT_SEC)

# Parking bay crisp white stall markings (South Gate East Lot & North Lot)
for px_lot in range(20, 64, 4):
    stripe(px_lot, 32.5, px_lot, 37.5, -0.07, 0.07, 0.068, MAT_MARK_WHITE)
    stripe(px_lot, 50.5, px_lot, 55.5, -0.07, 0.07, 0.068, MAT_MARK_WHITE)
for py_lot in range(813, 855, 4):
    stripe(41.5, py_lot, 46.8, py_lot, -0.07, 0.07, 0.068, MAT_MARK_WHITE)
    stripe(63.2, py_lot, 68.5, py_lot, -0.07, 0.07, 0.068, MAT_MARK_WHITE)

# Winding garden footpaths: B06 思辨楼 South-West S-curve + South-East X-cross ring paths + East slope path + L02 Park
garden_paths = [
    # 1) B06 South-West lawn S-curved garden path sweeping through the small cultural stone circle (46.5, 306)
    [(12, 344), (24, 336), (35, 322), (46.5, 306), (59, 294), (77, 286)],
    [(15, 280), (29, 291), (46.5, 306)],
    # 2) B06 South-East lawn X-cross radial paths converging on the Concentric Small Ring Rotunda (126, 307)!
    [(99, 336), (126, 307), (150, 277)],
    [(150, 336), (126, 307), (99, 277)],
    # 3) East Gate north greenbelt winding footpath (z2_sibian_eastgate.png!)
    [(176, 286), (171, 314), (174, 344), (171, 376), (178, 398)],
    # 4) Library East Garden winding footpath
    [(-16, 282), (-26, 292), (-38, 302), (-52, 308), (-68, 312)],
    # 5) L02 Geological Culture Park winding white-stone footpaths (indices [6:] exported as parkPaths!)
    [(-102, 623), (-102, 636), (-102, 643)],
    [(-102, 629), (-117, 631), (-132, 640), (-135, 652)],
    [(-116, 630), (-138, 634), (-163, 646), (-177, 663), (-178,682), (-165,695), (-144,697), (-128,692)],
    [(-178,682), (-192,688), (-216,668), (-238,650)],
    [(-135,676), (-134,682), (-135,688), (-128,692)],
    [(-102, 628), (-86, 637), (-75, 655), (-86, 667), (-114,674), (-122,684), (-128,692)],
    [(-114, 674), (-86, 689), (-56, 692), (-29, 696), (-24, 704), (-12, 713)],
    [(-134, 688), (-142, 712), (-132, 728)],
]
for gp in garden_paths:
    for (x, y), (u, v) in zip(gp, gp[1:]):
        stripe(x, y, u, v, -1.25, 1.25, 0.054, MAT_PAVER_PATH)
        for s in (-1, 1):
            stripe(x, y, u, v, *sorted((s * 1.25, s * 1.40)), 0.062, MAT_GRANITE_LIGHT)

# Zebra crosswalks
for y in [34, 141, 159, 248, 291, 408]:
    x = -3.3 + 0.039 * y if y < 270 else -0.8 if y < 350 else 4.8
    for k in range(-5, 6):
        stripe(x + k - 0.27, y, x + k - 0.27, y + 3.5, -0.54, 0, 0.08, MAT_MARK_WHITE)

# South Gate Forecourt Plaza (迎宾广场)
stripe(-27, -6, 22, -6, -34, 21, 0.078, MAT_PLAZA_TILE)
for y in range(-38, 16, 3):
    stripe(-27, y, 22, y, -0.024, 0.024, 0.089, MAT_PLAZA_JOINT)
for x in range(-25, 22, 3):
    stripe(x, -38, x, 14, -0.024, 0.024, 0.089, MAT_PLAZA_JOINT)
for x in (-17, -12, 4, 9, 14):
    stripe(x, -38, x, 15, -0.11, 0.11, 0.092, MAT_GRANITE_MID)

stripe(-1, 529, 8, 529, -7.5, 7.5, .073, MAT_PLAZA_TILE)
stripe(10, 520, 36, 520, -5, 6, .071, MAT_PLAZA_TILE)

# Official Map Plazas:
# 1) 朝阳广场 (Chaoyang Plaza in front of B01 行知楼, x=15..95, y=64..107)
stripe(15, 85.5, 95, 85.5, -21.5, 21.5, 0.068, MAT_PLAZA_TILE)
for y_cy in range(66, 106, 5):
    stripe(16, y_cy, 94, y_cy, -0.04, 0.04, 0.076, MAT_PLAZA_JOINT)
for x_cy in range(20, 95, 6):
    stripe(x_cy, 65, x_cy, 106, -0.04, 0.04, 0.076, MAT_PLAZA_JOINT)

# 2) B02 勤学楼 formal academic courtyard plaza (x=42..146, y=153..197)
stripe(42, 175, 146, 175, -22.0, 22.0, 0.064, MAT_PLAZA_TILE)
for x_qx in range(48, 145, 8):
    stripe(x_qx, 154, x_qx, 196, -0.04, 0.04, 0.072, MAT_PLAZA_JOINT)

# 3) B06 思辨楼 South Axial Promenade (x=87.7, y=270..350), Wrap-around Oval Terrace & North Connection!
stripe(79.5, 311, 96.0, 311, -39.5, 39.5, 0.068, MAT_PLAZA_TILE)
for s_pr in (-1, 1):
    stripe(87.75 + s_pr * 8.35, 271.5, 87.75 + s_pr * 8.35, 349.5, -0.18, 0.18, 0.078, MAT_GRANITE_MID)
for y_pr in range(276, 348, 6):
    stripe(80.0, y_pr, 95.5, y_pr, -0.04, 0.04, 0.076, MAT_PLAZA_JOINT)
# Wrap-around paved terrace around B06 思辨楼
stripe(43, 358.5, 131, 358.5, -14.5, 14.5, 0.064, MAT_PLAZA_TILE)
# Perimeter walkways framing the SE Small Ring Quadrant (x=99..150, y=277..336)
for x0_r, y0_r, x1_r, y1_r in [(99, 277, 150, 277), (99, 336, 150, 336), (99, 277, 99, 336), (150, 277, 150, 336)]:
    stripe(x0_r, y0_r, x1_r, y1_r, -1.15, 1.15, 0.056, MAT_PAVER_PATH)

# 4) 博学广场 (Boxue Plaza spanning in front of B07 思源楼, B08 思齐楼, Q02 思贤楼, x=-24..190, y=401..425)
stripe(-24, 413.0, 190, 413.0, -11.5, 11.5, 0.068, MAT_PLAZA_TILE)
for x_bx in range(-20, 190, 8):
    stripe(x_bx, 402, x_bx, 424, -0.04, 0.04, 0.076, MAT_PLAZA_JOINT)
for y_bx in (406, 413, 420):
    stripe(-23, y_bx, 189, y_bx, -0.05, 0.05, 0.076, MAT_GRANITE_MID)

# 5) B08 U-courtyard, CD02 South Plaza & CD10 C-courtyard
stripe(72, 426, 107, 426, -6.5, 6.5, 0.070, MAT_PLAZA_TILE)
stripe(96, 756, 136, 756, -9.5, 9.5, 0.066, MAT_PLAZA_TILE)
stripe(116, 958, 166, 958, -14.0, 14.0, 0.066, MAT_PLAZA_TILE)
visual.append(roads.finish('Avenue', False, uv_scale=0.35))


def block(batch, p, size, c, angle=0):
    batch.box(p, size, c, angle)
    solid.box(p, size, '777777', angle)


# ---------------------------------------------------------------------------
# Gates: G01 南校门, G02 东门, G03 北门
# ---------------------------------------------------------------------------
g = Batch()
cx = -3.4
for s in (-1, 1):
    x = cx + s * 12.4
    for a in [0, 3.3, 6.35]:
        px = x + s * a
        ht = 10.45 - a * 0.69
        w = 2.15 if not a else 1.78
        d = 2.75 if not a else 2.45
        block(g, (px, 1.2, ht / 2), (w, d, ht), MAT_GRANITE_LIGHT)
        for z_m, h_m, t_m, c_m in [
            (0.32, 0.64, 0.42, MAT_GRANITE_DARK),
            (0.76, 0.22, 0.26, MAT_GRANITE_MID),
            (ht - 0.36, 0.20, 0.24, MAT_GRANITE_DARK),
            (ht + 0.04, 0.28, 0.44, MAT_GRANITE_LIGHT),
        ]:
            g.box((px, 1.2, z_m), (w + t_m, d + t_m, h_m), c_m)
        for face_y in (-0.19, 2.59):
            for u in (-0.36, 0.36):
                g.box((px + u * w, face_y, ht * 0.52), (0.075, 0.06, ht - 1.15), MAT_GRANITE_DARK)
            for i in range(1, int(ht / 1.05)):
                g.box((px, face_y, i * 1.05), (w + 0.04, 0.04, 0.028), MAT_GRANITE_MID)
        if a == 0:
            for r_e, py_e, c_e in [
                (0.90, -0.20, MAT_BRONZE),
                (0.82, -0.23, '1556A6_lacquer'),
                (0.65, -0.26, MAT_GRANITE_LIGHT),
                (0.56, -0.29, '1556A6_lacquer'),
            ]:
                g.tube([(px, py_e + 0.02, 8.05), (px, py_e - 0.018, 8.05)], r_e, c_e, 36)
            for i in range(16):
                t = 2 * pi * i / 16
                g.egg((px + 0.73 * sin(t), -0.26, 8.05 + 0.73 * cos(t)), (0.032, 0.018, 0.032), MAT_GRANITE_LIGHT, 6, 4)
            g.panel(
                [
                    (px + u, 8.05 + v)
                    for u, v in [
                        (-0.48, -0.12), (-0.18, 0.21), (0, 0.04), (0.15, 0.21), (0.48, -0.12),
                        (0.33, -0.12), (0.15, 0.055), (0, -0.105), (-0.18, 0.055), (-0.32, -0.12),
                    ]
                ],
                -0.33, 0.035, MAT_GRANITE_LIGHT,
            )
            g.text('1984', px, -0.35, 8.39, 0.43, MAT_GRANITE_LIGHT, -1)

    gx = cx + s * 23.5
    block(g, (gx, 1.2, 1.65), (7.9, 3.2, 3.3), MAT_GRANITE_WARM)
    g.box((gx, 1.2, 0.26), (8.15, 3.4, 0.52), MAT_GRANITE_DARK)
    g.box((gx, 1.2, 3.38), (8.55, 3.75, 0.24), MAT_GRANITE_LIGHT)
    g.box((gx, 1.2, 3.55), (8.3, 3.5, 0.12), MAT_DARK_METAL)
    for wx in (-2.2, 0.0, 2.2):
        g.box((gx + wx, -0.43, 1.75), (1.55, 0.08, 1.35), MAT_GLASS_BLUE)
        g.box((gx + wx, -0.45, 1.75), (1.66, 0.04, 0.08), MAT_MULLION)
    bx = x + s * 2.15
    g.box((bx, -1.6, 0.08), (1.35, 1.35, 0.16), MAT_GRANITE_MID)
    g.disk((bx, -1.6, 1.35), 0.045, 2.4, MAT_MULLION, 10)
    g.disk((bx, -1.6, 2.58), 1.18, 0.36, MAT_CAR_BLUE, 4, 0.08)

    bar_x = x - s * 1.45
    g.box((bar_x, 1.85, 0.58), (0.38, 0.38, 1.16), 'E07A28_lacquer')
    g.box((bar_x, 1.85, 1.18), (0.42, 0.42, 0.10), MAT_DARK_METAL)
    g.tube([(bar_x, 1.85, 1.08), (bar_x - s * 0.85, 1.85, 4.35)], 0.042, MAT_WHITE_TRIM, 8)
    for seg in range(1, 5, 2):
        t0, t1 = seg / 5.0, (seg + 0.8) / 5.0
        g.tube([(bar_x - s * 0.85 * t0, 1.85, 1.08 + 3.27 * t0), (bar_x - s * 0.85 * t1, 1.85, 1.08 + 3.27 * t1)], 0.046, MAT_RED_WALL, 8)

    for dx in (-0.9, 0, 0.9):
        x1 = cx + s * 10.12 + dx
        g.disk((x1, -0.3, 0.52), 0.13, 0.93, MAT_GRANITE_DARK, 14)
        g.disk((x1, -0.3, 0.89), 0.136, 0.09, MAT_GOLD, 14)
        solid.disk((x1, -0.3, 0.46), 0.135, 1.0, '777777', 8)

    wall_x = cx + s * 28.2
    g.box((wall_x, -23.0, 0.62), (0.65, 28.0, 1.28), MAT_WALL_STONE)
    g.box((wall_x, -23.0, 1.30), (0.82, 28.2, 0.14), MAT_GRANITE_LIGHT)
    for post_y in range(-36, -8, 6):
        g.box((wall_x, post_y, 0.78), (0.88, 0.88, 1.56), MAT_GRANITE_WARM)

block(g, (cx, 0.4, 0.32), (14.65, 2.85, 0.62), MAT_GRANITE_DARK)
block(g, (cx, 0.55, 1.42), (13.75, 1.6, 1.76), MAT_GRANITE_LIGHT)
for s in (-1, 1):
    g.box((cx + s * 6.95, 0.55, 1.48), (1.05, 1.82, 1.92), MAT_GRANITE_WARM)
    g.box((cx + s * 6.95, 0.55, 2.48), (1.22, 1.98, 0.14), MAT_GRANITE_LIGHT)
g.box((cx, 0.55, 2.34), (14.15, 1.82, 0.15), MAT_GRANITE_WARM)
g.box((cx, -0.316, 0.69), (13.94, 0.23, 0.12), MAT_BRONZE)
g.text('山 西 工 程 技 术 学 院', cx, -0.28, 1.70, 11.65, MAT_LACQUER_RED, -1, 0.024, font)
g.text('S H A N X I    I N S T I T U T E    O F    T E C H N O L O G Y', cx, -0.283, 1.01, 7.36, MAT_BRONZE, -1, 0.008)
place(g, 'G01', '校园入口', [cx, -0.1, 2.55], '学院路南端的校园主入口。两侧花岗岩门柱配校徽浮雕、门卫室与道闸，入校即达南门主轴。')


def build_secondary_gate(gid, gx_c, gy_c, gaz, label, desc, arch=False):
    gb = Batch()
    gz = height(gx_c, gy_c)
    ca, sa = cos(gaz), sin(gaz)
    def gp(lx, ly, lz):
        return (gx_c + lx * ca - ly * sa, gy_c + lx * sa + ly * ca, gz + lz)
    for s in (-1, 1):
        block(gb, gp(s * 7.8, 0, 3.6), (1.85, 2.1, 7.2), MAT_GRANITE_LIGHT, gaz)
        gb.box(gp(s * 7.8, 0, 0.35), (2.15, 2.4, 0.7), MAT_GRANITE_DARK, gaz)
        gb.box(gp(s * 7.8, 0, 7.32), (2.3, 2.55, 0.28), MAT_GRANITE_WARM, gaz)
        # Boom barrier
        gb.box(gp(s * 6.1, 0.6, 0.58), (0.36, 0.36, 1.15), 'E07A28_lacquer', gaz)
        gb.tube([gp(s * 6.1, 0.6, 1.05), gp(s * 5.3, 0.6, 4.1)], 0.04, MAT_RED_WALL, 8)
    if arch:
        # Iconic tall white parabolic arch gateway shown on the official campus map East Gate photo inset!
        arch_pts = []
        for k_a in range(25):
            ang_a = pi * k_a / 24.0
            lx_a = -7.8 * cos(ang_a)
            lz_a = 6.8 + 11.2 * sin(ang_a)
            arch_pts.append(gp(lx_a, 0.0, lz_a))
        gb.tube(arch_pts, 0.62, MAT_WHITE_TRIM, 12)
        gb.tube([gp(0.0, 0.0, 17.9), gp(0.0, 0.0, 20.4)], [0.16, 0.05], MAT_GOLD, 8)
    # Guardhouse on one side & sign wall on the other
    block(gb, gp(12.2, 0, 1.65), (5.6, 3.2, 3.3), MAT_GRANITE_WARM, gaz)
    gb.box(gp(12.2, 0, 3.42), (6.1, 3.6, 0.24), MAT_GRANITE_LIGHT, gaz)
    gb.box(gp(12.2, -1.63, 1.75), (3.4, 0.08, 1.35), MAT_GLASS_BLUE, gaz)
    block(gb, gp(-13.2, 0, 1.15), (7.6, 1.1, 2.3), MAT_GRANITE_LIGHT, gaz)
    gb.box(gp(-13.2, 0, 2.38), (8.0, 1.35, 0.18), MAT_GRANITE_WARM, gaz)
    sx, sy, sz = gp(-13.2, -0.62, 1.32)
    gb.text(label, sx, sy, sz, 6.2, MAT_LACQUER_RED, -1, 0.022, font, gaz)
    place(gb, gid, '校园入口', [gx_c, gy_c, gz + 4.2], desc)


build_secondary_gate('G02', 436.0, 269.0, pi * 0.5 - 0.13, '山西工程技术学院·东门', '东侧引道尽头的校园东门，配标志性高耸白色拱门与门卫室，接李白路方向。门体尺寸与通行状态 [待核实]。', arch=True)
build_secondary_gate('G03', 56.0, 1007.0, 0.0, '山西工程技术学院·北门', '北部生活区北缘出入口参考点位。实际门体与通行状态 [待核实]。')

# ---------------------------------------------------------------------------
# L01 能源之火 & L03 图书馆南广场
# ---------------------------------------------------------------------------
f = Batch()
z_l01 = height(0, 270)
for h, r, d, c, r2 in [
    (0.18, 10.2, 0.36, MAT_GRANITE_WARM, 10.2),
    (0.42, 9.75, 0.26, '5D9B45_grass', 9.6),
    (0.58, 7.4, 0.24, '9E2B3B_redwall', 7.2),
    (0.72, 4.85, 0.64, MAT_GRANITE_DARK, 4.55),
    (1.16, 3.85, 0.34, MAT_GRANITE_LIGHT, 3.85),
]:
    f.disk((0, 270, z_l01 + h), r, d, c, 64, r2, smooth=True)
solid.disk((0, 270, z_l01 + 0.55), 4.7, 1.16, MAT_GRANITE_DARK, 32)
for i in range(4):
    a = i * pi * 0.5 + 0.37
    rings = []
    for h, rad, w, tw in [
        (1.3, 1.19, 0.78, 0), (2.9, 2.77, 1.1, 0.12), (4.62, 3.16, 1.72, 0.33),
        (5.6, 2.93, 1.35, 0.52), (7.32 if i % 2 else 8.2, 2.13, 0.65, 0.85),
        (8.14 if i % 2 else 10.55, 2.29 if i % 2 else 0.64, 0.024, 1.29),
    ]:
        r = a + tw
        rings.append([(cos(r) * (rad + 0.32 * cos(t) * w) - sin(r) * w * sin(t), 270 + sin(r) * (rad + 0.32 * cos(t) * w) + cos(r) * w * sin(t), z_l01 + h + 0.16 * cos(t)) for t in [j * pi / 6 for j in range(12)]])
    f.loft(rings, MAT_LACQUER_RED if i % 2 else MAT_LACQUER_BRIGHT, True)
    solid.loft(rings, MAT_GRANITE_DARK)
f.egg((0, 270, z_l01 + 3.82), (1.53, 1.53, 2.59), MAT_FLAME_CORE, 24, 14)
solid.disk((0, 270, z_l01 + 3.98), 1.48, 5.32, MAT_GRANITE_DARK)
place(f, 'L01', '校园景观', [0, 270, z_l01 + 10.9], '南门主轴与东西横路的交会处。高光中国红镂空火焰环绕金色内芯，花岗岩圆形基座外圈配双色绿篱花带。')

l = Batch()
l.box((-106, 318, 13.1), (74, 46, 0.82), MAT_PLAZA_TILE)
for sx in (-143.2, -68.8):
    l.box((sx, 318, 13.53), (0.55, 46.4, 0.12), MAT_GRANITE_WARM)
for sy in (294.8, 341.2):
    l.box((-106, sy, 13.53), (74.8, 0.55, 0.12), MAT_GRANITE_WARM)
for x in range(-141, -69, 6):
    l.box((x, 318, 13.52), (0.08, 46, 0.018), MAT_PLAZA_JOINT)
for y in range(296, 342, 5):
    l.box((-106, y, 13.52), (74, 0.08, 0.018), MAT_PLAZA_JOINT)
for x in [-126, -87]:
    l.box((x, 318, 13.535), (0.65, 46, 0.022), MAT_GRANITE_MID)
for j in range(11):
    l.box((-106, 335 + j * 0.57, 13.54 + j * 0.16), (28, 13.94 - j * 1.14, 0.17), MAT_STEP_STONE)
for hx in (-113.5, -98.5):
    l.tube([(hx, 328.4, 14.25), (hx, 341.0, 15.95)], 0.048, MAT_MULLION, 8)
    for k in range(5):
        l.box((hx, mix(328.8, 340.6, k / 4), mix(13.62, 15.32, k / 4) + 0.32), (0.07, 0.07, 0.64), MAT_GRANITE_DARK)
for rx in (-122.4, -89.6):
    l.loft([[(rx - 2.1, 328.2, 13.52), (rx + 2.1, 328.2, 13.52), (rx + 2.1, 328.2, 13.85), (rx - 2.1, 328.2, 13.85)], [(rx - 2.1, 341.2, 13.52), (rx + 2.1, 341.2, 13.52), (rx + 2.1, 341.2, 15.48), (rx - 2.1, 341.2, 15.48)]], MAT_GRANITE_WARM)
    l.loft([[(rx - 1.65, 328.6, 13.86), (rx + 1.65, 328.6, 13.86), (rx + 1.65, 328.6, 14.18), (rx - 1.65, 328.6, 14.18)], [(rx - 1.65, 340.8, 15.20), (rx + 1.65, 340.8, 15.20), (rx + 1.65, 340.8, 15.72), (rx - 1.65, 340.8, 15.72)]], '4F8D3F_grass')
l.box((-128.5, 329.0, 13.72), (4.2, 2.8, 0.42), MAT_GRANITE_DARK)
l.egg((-128.5, 329.0, 15.15), (1.85, 1.15, 1.55), '7E8286_stone', 11, 7, 0.85, (0.12, -0.08, 0.25), False)
l.egg((-127.4, 328.8, 14.75), (1.15, 0.92, 1.12), '70757A_stone', 9, 6, 0.9, (-0.1, 0.15, -0.3), False)
l.v=[(x,y,z+PLAZA_RISE) for x,y,z in l.v]
solid.loft([[(-120, y, 13.35+PLAZA_RISE), (-92, y, 13.35+PLAZA_RISE), (-92, y, h+PLAZA_RISE), (-120, y, h+PLAZA_RISE)] for y, h in [(328, 13.42), (334, 15.16), (344, 15.16)]], MAT_GRANITE_DARK)
place(l, 'L03', '阅读与交流', [-105, 314, 14.3+PLAZA_RISE], '图书馆南侧的开敞花岗岩铺装广场。北接带两侧斜坡绿植池的大台阶与景观泰山石，东南连通能源之火路口。')


# ---------------------------------------------------------------------------
# Architectural Helper: Exterior Steel Fire-Escape Stairs (Video 02:47!),
# Rooftop Structures, Curved Vault Roofs, and All 22 OSM Buildings + R04 Wings
# ---------------------------------------------------------------------------
def add_fire_escape(b, x_pos, y_pos, base_z, levels, pitch, az):
    # Realistic open-frame dark-grey steel exterior fire-escape staircase seen in video 02:47!
    ca, sa = cos(az), sin(az)
    def fp(lx, ly, lz):
        return (x_pos + lx * ca - ly * sa, y_pos + lx * sa + ly * ca, base_z + lz)
    total_h = levels * pitch
    for px in (-1.35, 1.35):
        for py in (0.15, 1.75):
            b.box(fp(px, py, total_h * 0.5), (0.11, 0.11, total_h + 0.9), MAT_DARK_METAL, az)
    for lv in range(levels):
        z0 = lv * pitch
        z_mid = z0 + pitch * 0.5
        z1 = (lv + 1) * pitch
        # Landings & guardrails
        b.box(fp(0, 0.95, z1), (2.8, 1.7, 0.10), MAT_DARK_METAL, az)
        b.box(fp(0, 1.78, z1 + 0.52), (2.8, 0.06, 0.95), MAT_DARK_METAL, az)
        b.box(fp(0, 0.95, z_mid), (2.8, 0.85, 0.09), MAT_DARK_METAL, az)
        # Diagonal flights
        for st in range(5):
            ft = (st + 0.5) / 5.0
            b.box(fp(-0.68, mix(0.25, 1.55, ft), mix(z0, z_mid, ft)), (1.15, 0.28, 0.07), MAT_MULLION, az)
            b.box(fp(0.68, mix(1.55, 0.25, ft), mix(z_mid, z1, ft)), (1.15, 0.28, 0.07), MAT_MULLION, az)


def add_curved_vault_roof(b, cx, cy, top, span_w, span_d, az, roof_c=MAT_ROOF_BLUE):
    # Sky-blue standing-seam curved barrel-vault roof for B04 体育馆 & S03 球类体育馆 (video 01:59, 03:17, 03:43!)
    ca, sa = cos(az), sin(az)
    segs = 16
    arch_h = min(6.2, span_d * 0.115)
    ring_front = []
    ring_back = []
    for k in range(segs + 1):
        u = -0.5 + k / segs
        ly = u * (span_d + 2.4)
        lz = top + 0.35 + arch_h * (1.0 - (2.0 * u) ** 2)
        for s_end, ring in [(-0.5 * (span_w + 2.2), ring_front), (0.5 * (span_w + 2.2), ring_back)]:
            ring.append((cx + s_end * ca - ly * sa, cy + s_end * sa + ly * ca, lz))
    # Extrude vault shell thickness
    n_pts = len(ring_front)
    shell_front = ring_front + [(px, py, pz - 0.38) for px, py, pz in reversed(ring_front)]
    shell_back = ring_back + [(px, py, pz - 0.38) for px, py, pz in reversed(ring_back)]
    b.loft([shell_front, shell_back], roof_c, smooth=True)
    # Standing-seam structural ribs along vault
    for rib_i in range(-3, 4):
        sx = rib_i * (span_w * 0.145)
        rib_pts = []
        for k in range(segs + 1):
            u = -0.5 + k / segs
            ly = u * (span_d + 2.5)
            lz = top + 0.48 + arch_h * (1.0 - (2.0 * u) ** 2)
            rib_pts.append((cx + sx * ca - ly * sa, cy + sx * sa + ly * ca, lz))
        b.tube(rib_pts, 0.14, MAT_WHITE_TRIM, 6)


def add_pitched_gable_roof(b, cx, cy, top, span_w, span_d, az, roof_c=MAT_ROOF_RED):
    # Pitched terracotta-red hipped/gable roof retained on R04 双创中心 (video 02:11, 03:22!)
    ca, sa = cos(az), sin(az)
    def rp(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, top + lz)
    hw = span_w * 0.5 + 0.65
    hd = span_d * 0.5 + 0.65
    rh = min(2.85, span_d * 0.18)
    ring0 = [rp(-hw, -hd, 0.25), rp(hw, -hd, 0.25), rp(hw, hd, 0.25), rp(-hw, hd, 0.25)]
    ring1 = [rp(-hw + 1.8, -0.18, 0.25 + rh), rp(hw - 1.8, -0.18, 0.25 + rh), rp(hw - 1.8, 0.18, 0.25 + rh), rp(-hw + 1.8, 0.18, 0.25 + rh)]
    b.loft([ring0, ring1], roof_c)
    b.box(rp(0, 0, 0.14), (span_w + 1.45, span_d + 1.45, 0.24), MAT_WHITE_TRIM, az)


def add_rooftop_details(b, cx, cy, top, span_x, span_y, style, az=0.0, bldg_id=''):
    if style in ('gym', 'arena'):
        add_curved_vault_roof(b, cx, cy, top, span_x, span_y, az, MAT_ROOF_BLUE if style == 'gym' else '4F7B9E_metal')
        return
    if style == 'shuangchuang' or bldg_id in ( 'MZ01', 'MZ02', 'MZ03'):
        # Reality-verified terracotta-red pitched roofs on 双创中心 and 明哲园1-3号 (063-065)!
        add_pitched_gable_roof(b, cx, cy, top, span_x, span_y, az, MAT_ROOF_RED)
        return
    if bldg_id == 'H03':
        # Reality-verified bright sky-blue pitched steel industrial roof on H03 实习工厂 (058 in north_scan & map)!
        add_pitched_gable_roof(b, cx, cy, top, span_x, span_y, az, MAT_ROOF_BLUE)
        return
    if style in ('dorm_north', 'shangneng'):
        if bldg_id != 'CD10':
            b.box((cx, cy, top + 0.5), (span_x - 0.32, span_y - 0.32, 0.08), '9FA6A9_membrane', az)
        return
    if style == 'workshop':
        if bldg_id == 'R01':
            # Reality-verified 7 transverse industrial clerestory skylight monitors across R01 工程训练中心 (048)!
            ca, sa = cos(az), sin(az)
            for k_m in range(-3, 4):
                lx_m = k_m * 16.5
                mx_r = cx + lx_m * ca
                my_r = cy + lx_m * sa
                b.box((mx_r, my_r, top + 0.95), (6.4, span_y * 0.78, 1.25), MAT_SILVER_CLAD, az)
                b.box((mx_r, my_r, top + 1.62), (6.9, span_y * 0.80, 0.18), MAT_DARK_METAL, az)
                b.box((mx_r + 3.22 * ca, my_r + 3.22 * sa, top + 0.98), (0.12, span_y * 0.74, 0.86), MAT_GLASS_LIGHT, az)
        else:
            b.box((cx, cy, top + 0.95), (span_x * 0.32, span_y * 0.72, 1.15), MAT_SILVER_CLAD, az)
            b.box((cx, cy, top + 1.58), (span_x * 0.36, span_y * 0.74, 0.18), MAT_DARK_METAL, az)
        return

    if bldg_id == 'B03':
        # Reality-verified large rectangular glass atrium skylight vault atop B03 图书馆 south reading hall (737)!
        sk_x, sk_y = -106.5, 362.0
        b.box((sk_x, sk_y, top + 0.65), (28.5, 14.2, 0.85), MAT_GRANITE_LIGHT)
        sk_eave = [(sk_x - 13.8, sk_y - 6.7, top + 1.08), (sk_x + 13.8, sk_y - 6.7, top + 1.08),
                   (sk_x + 13.8, sk_y + 6.7, top + 1.08), (sk_x - 13.8, sk_y + 6.7, top + 1.08)]
        sk_ridge = [(sk_x - 9.5, sk_y - 0.35, top + 3.35), (sk_x + 9.5, sk_y - 0.35, top + 3.35),
                    (sk_x + 9.5, sk_y + 0.35, top + 3.35), (sk_x - 9.5, sk_y + 0.35, top + 3.35)]
        b.loft([sk_eave, sk_ridge], MAT_GLASS_CURTAIN)
        for rx_s in range(-12, 13, 4):
            b.tube([(sk_x + rx_s, sk_y - 6.7, top + 1.12), (sk_x + rx_s * 0.7, sk_y, top + 3.38), (sk_x + rx_s, sk_y + 6.7, top + 1.12)], 0.10, MAT_WHITE_TRIM, 6)
        return

    if bldg_id == 'B01':
        # Reality-verified bright crimson polygonal auditorium roof over B01 行知楼 east conference wing (053)!
        aud_poly = [(102.1, 100.8), (118.6, 100.9), (128.6, 116.3), (120.1, 131.8), (100.3, 132.0), (96.5, 116.5)]
        acx = sum(p[0] for p in aud_poly) / len(aud_poly)
        acy = sum(p[1] for p in aud_poly) / len(aud_poly)
        r0 = [(px, py, top + 0.55) for px, py in aud_poly]
        r1 = [(mix(px, acx, 0.72), mix(py, acy, 0.72), top + 3.15) for px, py in aud_poly]
        b.loft([r0, r1], MAT_LACQUER_RED)
        b.prism([(p[0], p[1]) for p in r1], top + 3.10, top + 3.32, MAT_RED_DEEP)

    pw, pd, ph = min(7.5, span_x * 0.24), min(5.4, span_y * 0.30), 2.65
    if pw > 2.4 and pd > 2.0 and style != 'qinxue':
        b.box((cx, cy, top + ph * 0.5 + 0.45), (pw, pd, ph), MAT_CREAM_WALL if style != 'xingzhi' else MAT_RED_WALL, az)
        b.box((cx, cy, top + ph + 0.55), (pw + 0.45, pd + 0.45, 0.22), MAT_WHITE_TRIM, az)
        for k in (-1, 1):
            ux = cx + k * (pw * 0.5 + 1.45) * cos(az)
            uy = cy + k * (pw * 0.5 + 1.45) * sin(az)
            b.box((ux, uy, top + 1.05), (1.45, 1.15, 1.15), MAT_MULLION, az)
            b.disk((ux, uy, top + 1.66), 0.42, 0.08, MAT_DARK_METAL, 12)
    if style == 'qinxue':
        # Reality-verified stepped central 10-story landmark tower rising 3 floors above the 7-story side wings (046)!
        tw_x0, tw_x1, tw_y0, tw_y1 = 76.2, 113.2, 163.3, 186.8
        tw_poly = [(tw_x0, tw_y0), (tw_x1, tw_y0), (tw_x1, tw_y1), (tw_x0, tw_y1)]
        tw_pitch = 3.82
        tw_top = top + 3 * tw_pitch
        b.prism(tw_poly, top - 0.2, tw_top, MAT_BUFF_WALL)
        solid.prism(tw_poly, top - 0.2, tw_top + 0.5, MAT_GRANITE_DARK)
        b.prism(tw_poly, tw_top, tw_top + 0.48, MAT_ROOF_SLATE)
        b.box(((tw_x0 + tw_x1) * 0.5, (tw_y0 + tw_y1) * 0.5, tw_top + 0.35), (tw_x1 - tw_x0 + 0.9, tw_y1 - tw_y0 + 0.9, 0.36), MAT_RED_WALL)
        # Central curtain wall & crimson side piers continuing up floors 8-10
        tcx = (tw_x0 + tw_x1) * 0.5
        b.box((tcx, tw_y0 - 0.62, (top + tw_top) * 0.5), (21.0, 1.35, tw_top - top + 0.6), MAT_GLASS_CURTAIN)
        for s_p in (-1, 1):
            b.box((tcx + s_p * 11.2, tw_y0 - 0.72, (top + tw_top) * 0.5), (1.55, 1.65, tw_top - top + 0.8), MAT_RED_WALL)
            b.box((tcx + s_p * 17.6, (tw_y0 + tw_y1) * 0.5, (top + tw_top) * 0.5), (1.8, tw_y1 - tw_y0 + 0.4, tw_top - top), MAT_RED_WALL)
        for lv_t in range(3):
            zz_t = top + (lv_t + 0.55) * tw_pitch
            b.box((tcx, tw_y0 - 1.32, top + (lv_t + 1) * tw_pitch), (21.4, 0.26, 0.18), MAT_MULLION)
            # North & side windows on upper tower floors 8-10
            for wx_t in (-14.2, 14.2):
                b.box((tcx + wx_t, tw_y0 - 0.08, zz_t), (2.4, 0.18, tw_pitch * 0.56), MAT_GLASS_BLUE)
            for nx_i in range(-4, 5):
                b.box((tcx + nx_i * 3.6, tw_y1 + 0.08, zz_t), (2.4, 0.18, tw_pitch * 0.56), MAT_GLASS_BLUE)
        # Signature cylindrical blue-glass dome crown & twin masts atop the 10F central tower!
        b.disk((94.8, 172.5, tw_top + 2.45), 6.2, 4.2, MAT_GLASS_CURTAIN, 28, smooth=True)
        b.disk((94.8, 172.5, tw_top + 4.65), 6.55, 0.36, MAT_RED_WALL, 28)
        for mx in (78.5, 111.0):
            b.tube([(mx, 174.0, tw_top + 0.5), (mx, 174.0, tw_top + 6.8)], 0.14, MAT_MULLION, 8)
            for hz in (tw_top + 3.8, tw_top + 5.6):
                b.box((mx, 174.0, hz), (1.35, 0.22, 0.42), MAT_WHITE_TRIM)
    elif style in ('apart', 'dorm_west') and max(span_x, span_y) > 24:
        ca, sa = cos(az), sin(az)
        span_main = max(span_x, span_y)
        for off_s in range(int(-span_main * 0.32), int(span_main * 0.33), 6):
            sx = cx + off_s * ca
            sy = cy + off_s * sa
            b.box((sx, sy, top + 1.05), (2.2, 1.35, 0.12), MAT_GLASS_DARK, az)
            b.box((sx + 0.35 * sa, sy - 0.35 * ca, top + 1.35), (2.1, 0.38, 0.38), MAT_MULLION, az)


def add_glass_double_door(b, mx, my, nx, ny, az, base_z, width=5.2, height_d=3.15, off=0.16):
    """Detailed architectural glass double-door vestibule with warm night lobby glow."""
    tx, ty = -ny, nx  # tangent along wall
    def dp(along, out, z):
        return (mx + tx * along + nx * out, my + ty * along + ny * out, z)
    # Recessed warm-lit interior lobby glow panel (visible at dusk/night)
    b.box(dp(0, off - 0.06, base_z + height_d * 0.50), (width - 0.36, 0.06, height_d - 0.24), MAT_LAMP_GLOW, az)
    # Dark anodized outer frame
    b.box(dp(0, off + 0.04, base_z + height_d + 0.09), (width + 0.32, 0.24, 0.18), MAT_DARK_METAL, az)
    for s in (-1, 1):
        b.box(dp(s * (width * 0.5 + 0.08), off + 0.04, base_z + height_d * 0.5), (0.18, 0.24, height_d + 0.16), MAT_DARK_METAL, az)
    # Tinted double-door glass + sidelights
    b.box(dp(0, off + 0.03, base_z + height_d * 0.50), (width - 0.12, 0.08, height_d - 0.08), MAT_GLASS_DARK, az)
    # Transom bar & vertical mullions
    transom_z = base_z + min(2.35, height_d * 0.74)
    b.box(dp(0, off + 0.09, transom_z), (width, 0.10, 0.10), MAT_MULLION, az)
    for frac in (-0.26, 0.0, 0.26):
        b.box(dp(frac * width, off + 0.09, base_z + height_d * 0.5), (0.08, 0.10, height_d), MAT_MULLION, az)
    # Twin vertical stainless/gold door push handles
    for s in (-1, 1):
        b.box(dp(s * 0.24, off + 0.16, base_z + 1.12), (0.05, 0.09, 0.72), MAT_GOLD, az)


def add_grounded_entrance_stairs(b, mx, my, nx, ny, az, base_z, width=8.4, landing_depth=3.0, start_off=0.0, cheek_mat=MAT_GRANITE_WARM, walkable=True):
    """Build a solid granite entrance landing and grounded steps descending to actual terrain (never floating)."""
    tx, ty = -ny, nx
    def sp(along, out, z):
        return (mx + tx * along + nx * out, my + ty * along + ny * out, z)

    land_end = start_off + landing_depth
    # Sample terrain right in front of landing and along projected stair run
    gz_probe = min(
        height(mx + nx * (land_end + d), my + ny * (land_end + d))
        for d in (0.4, 1.8, 3.6, 5.5)
    )
    rise = max(0.0, base_z - gz_probe)
    n_steps = 0 if rise < 0.18 else max(2, min(26, math.ceil(rise / 0.18)))
    step_run = 0.36
    total_run = n_steps * step_run
    end_off = land_end + total_run
    end_z = min(
        gz_probe,
        height(mx + nx * (end_off + 0.4), my + ny * (end_off + 0.4)),
        height(mx + tx * (width * 0.35) + nx * (end_off + 0.4), my + ty * (width * 0.35) + ny * (end_off + 0.4)),
        height(mx - tx * (width * 0.35) + nx * (end_off + 0.4), my - ty * (width * 0.35) + ny * (end_off + 0.4)),
    )
    actual_rise = max(0.0, base_z - end_z + 0.10)
    if actual_rise >= 0.18:
        n_steps = max(2, min(28, math.ceil(actual_rise / 0.18)))
        total_run = n_steps * step_run
        end_off = land_end + total_run

    # 1) Solid granite landing podium extending deep into the terrain (no air gap!)
    podium_bottom = end_z - 0.75
    podium_h = max(0.45, base_z - podium_bottom)
    b.box(
        sp(0, start_off + landing_depth * 0.5, podium_bottom + podium_h * 0.5),
        (width + 0.7, landing_depth + 0.3, podium_h),
        cheek_mat,
        az,
    )
    b.box(
        sp(0, start_off + landing_depth * 0.5, base_z + 0.03),
        (width + 0.85, landing_depth + 0.38, 0.08),
        MAT_STEP_STONE,
        az,
    )

    if n_steps > 0:
        # 2) Solid stepped granite treads + continuous underside wedge so stairs look solid from the side
        for st in range(n_steps):
            frac = (st + 1) / n_steps
            sz_top = base_z - frac * actual_rise
            s_out = land_end + (st + 0.5) * step_run
            tread_h = max(0.24, sz_top - (end_z - 0.55))
            b.box(sp(0, s_out, sz_top - tread_h * 0.5), (width - 0.35, step_run + 0.06, tread_h), MAT_STEP_STONE, az)

        # 3) Side retaining cheek walls & sleek dark-metal handrails
        for side in (-1, 1):
            c_along = side * (width * 0.5 + 0.12)
            # Sloped cheek wall loft
            b.loft([
                [sp(c_along - 0.24, land_end, podium_bottom), sp(c_along + 0.24, land_end, podium_bottom),
                 sp(c_along + 0.24, land_end, base_z + 0.22), sp(c_along - 0.24, land_end, base_z + 0.22)],
                [sp(c_along - 0.24, end_off + 0.12, podium_bottom), sp(c_along + 0.24, end_off + 0.12, podium_bottom),
                 sp(c_along + 0.24, end_off + 0.12, end_z + 0.18), sp(c_along - 0.24, end_off + 0.12, end_z + 0.18)],
            ], cheek_mat)
            # Handrail tube & posts
            r_along = side * (width * 0.5 - 0.22)
            p_top = sp(r_along, land_end + 0.08, base_z + 0.92)
            p_bot = sp(r_along, end_off - 0.06, end_z + 0.88)
            b.tube([p_top, p_bot], 0.042, MAT_DARK_METAL, 8)
            for k_post in range(3):
                ft = k_post / 2.0
                px_o = mix(land_end + 0.08, end_off - 0.06, ft)
                pz_o = mix(base_z, end_z, ft)
                b.box(sp(r_along, px_o, pz_o + 0.46), (0.06, 0.06, 0.92), MAT_DARK_METAL, az)

    # 4) Walkable continuous BVH ground surface for landing + ramp so player can walk up to the doors!
    if walkable:
        hw = width * 0.5
        ground.push([
            sp(-hw, start_off, base_z + 0.04), sp(hw, start_off, base_z + 0.04),
            sp(hw, land_end, base_z + 0.04), sp(-hw, land_end, base_z + 0.04),
        ], [(0, 1, 2), (0, 2, 3)], '888888')
        if n_steps > 0:
            ground.push([
                sp(-hw, land_end, base_z + 0.04), sp(hw, land_end, base_z + 0.04),
                sp(hw, end_off + 0.35, end_z - 0.02), sp(-hw, end_off + 0.35, end_z - 0.02),
            ], [(0, 1, 2), (0, 2, 3)], '888888')

    return end_z


def build_detailed_polygon_building(b, id, poly, levels, color, style, sign_label=''):
    floors = [height(*p) for p in poly]
    minF, maxF = min(floors), max(floors)
    bottomZ = minF - 1.1
    base = 15.12+PLAZA_RISE if id == 'B03' else maxF + 0.18
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    cx = sum(xs) / len(xs)
    cy = sum(ys) / len(ys)

    # Principal orientation from longest polygon edge
    edges = [((x, y), (u, v), math.hypot(u - x, v - y), math.atan2(v - y, u - x)) for (x, y), (u, v) in zip(poly, poly[1:] + poly[:1])]
    longest = max(edges, key=lambda e: e[2])
    main_az = longest[3]
    ca_m, sa_m = cos(-main_az), sin(-main_az)
    lxs = [(px - cx) * ca_m - (py - cy) * sa_m for px, py in poly]
    lys = [(px - cx) * sa_m + (py - cy) * ca_m for px, py in poly]
    span_w = max(lxs) - min(lxs)
    span_d = max(lys) - min(lys)

    pitch = (
        4.45 if id == 'B03'
        else 5.4 if style in ('gym', 'arena')
        else 6.2 if style == 'workshop'
        else 3.95 if style == 'canteen'
        else 3.82 if id == 'B02'
        else 3.48 if style in ('apart', 'dorm_north', 'dorm_west', 'shangneng')
        else 3.72
    )
    top = base + levels * pitch

    # Foundation plinth / terraced stone embankment
    b.prism(poly, bottomZ, base + 0.44, MAT_GRANITE_DARK if style not in ('apart', 'dorm_west') else MAT_WALL_STONE)
    if style == 'workshop':
        # Video 01:16-01:17: Safety-orange ribbed lower hall + silver-white vertical corrugated clerestory fascia!
        split_z = base + (top - base) * 0.68
        b.prism(poly, base + 0.44, split_z, MAT_ORANGE_IND)
        b.prism(poly, split_z, top + 0.35, MAT_SILVER_CLAD)
    else:
        b.prism(poly, base + 0.44, top, color, smooth=(style == 'curved'))

    solid.prism(poly, bottomZ, top + 0.55, MAT_GRANITE_DARK)
    if style not in ('gym', 'arena', 'shuangchuang') and id not in ( 'MZ01', 'MZ02', 'MZ03', 'H03'):
        roof_mat = MAT_ROOF_RED if style in ('apart', 'sixian', 'canteen') else MAT_ROOF_SLATE
        b.prism(poly, top, top + 0.48, roof_mat)
    add_rooftop_details(b, cx, cy, top, span_w, span_d, style, main_az, id)

    area = sum(x * v - y * u for (x, y), (u, v) in zip(poly, poly[1:] + poly[:1]))
    stair_placed = False

    # Pre-select EXACTLY ONE canonical main entrance edge per building so no building gets 0 or 3 doors!
    edge_info = []
    for idx_e, ((x, y), (u, v)) in enumerate(zip(poly, poly[1:] + poly[:1])):
        dx, dy = u - x, v - y
        L = math.hypot(dx, dy)
        if L < 0.35:
            edge_info.append(None)
            continue
        az = math.atan2(dy, dx)
        nx, ny = (dy / L, -dx / L) if area > 0 else (-dy / L, dx / L)
        out_az = math.atan2(nx, -ny)
        edge_info.append((idx_e, x, y, u, v, L, az, nx, ny, out_az))

    valid_edges = [e for e in edge_info if e is not None and e[5] >= 10.0]
    main_ent_idx = None
    if id not in ('B03', 'B04') and style not in ('dorm_north', 'shangneng') and valid_edges:
        if id == 'F05':
            main_ent_idx = min(valid_edges,key=lambda e:e[7])[0]
        elif id == 'B08':
            # B08 思齐楼: ONLY the central courtyard south-facing edge (longest south edge, mid_x ~ 89)!
            south_cands = [e for e in valid_edges if e[8] < -0.75 and e[5] > 14.0]
            if south_cands:
                main_ent_idx = max(south_cands, key=lambda e: e[5])[0]
        elif id == 'B01':
            # B01 行知楼: South entrance closest to main avenue walkway (x ~ 66)
            south_cands = [e for e in valid_edges if e[8] < -0.75 and e[5] > 20.0]
            if south_cands:
                main_ent_idx = min(south_cands, key=lambda e: abs((e[1] + e[3]) * 0.5 - 66.0))[0]
        elif id == 'Q01':
            # Q01 致学楼: Central south entrance facing勤学楼/courtyard (x ~ 96)
            south_cands = [e for e in valid_edges if e[8] < -0.75 and e[5] > 20.0]
            if south_cands:
                main_ent_idx = min(south_cands, key=lambda e: abs((e[1] + e[3]) * 0.5 - 96.0))[0]
        elif id == 'R01':
            # R01 工程训练中心: East road-facing main entrance (nx > 0.8)
            east_cands = [e for e in valid_edges if e[7] > 0.8]
            if east_cands:
                main_ent_idx = max(east_cands, key=lambda e: e[5])[0]
        elif id == 'R02':
            # R02 工程创新中心: South campus-facing entrance (ny < -0.75)
            south_cands = [e for e in valid_edges if e[8] < -0.75]
            if south_cands:
                main_ent_idx = max(south_cands, key=lambda e: e[5])[0]
        else:
            south_cands = [e for e in valid_edges if e[8] < -0.45 and e[5] >= 12.0]
            if south_cands:
                main_ent_idx = max(south_cands, key=lambda e: e[5])[0]
            else:
                main_ent_idx = max(valid_edges, key=lambda e: e[5])[0]

    for e_item in edge_info:
        if e_item is None:
            continue
        idx_e, x, y, u, v, L, az, nx, ny, out_az = e_item
        is_main_ent = (idx_e == main_ent_idx)

        def trim(t, z_pos, w, h, d, c, off=0.0):
            b.box((mix(x, u, t) + nx * off, mix(y, v, t) + ny * off, z_pos), (w, d, h), c, az)

        # Roof parapet / cornice
        if style == 'xingzhi':
            trim(0.5, top + 0.32, L + 1.8, 0.34, 2.35, MAT_SOFFIT, 0.85)
            trim(0.5, top + 0.56, L + 1.9, 0.22, 2.45, MAT_RED_WALL, 0.88)
        elif style == 'curved':
            trim(0.5, top - 0.32, L, 0.78, 0.36, MAT_RED_WALL, 0.08)
            trim(0.5, top + 0.24, L + 0.3, 0.28, 0.72, MAT_WHITE_TRIM, 0.16)
        elif style == 'canteen':
            # Video 02:04, 02:08: Bold crimson-red traditional overhanging eaves on cream-yellow dining halls!
            trim(0.5, top - 0.18, L + 0.6, 0.62, 0.95, MAT_LACQUER_RED, 0.32)
            trim(0.5, top + 0.22, L + 0.9, 0.24, 1.25, MAT_RED_DEEP, 0.42)
        elif style in ('dorm_north','shangneng'):
            trim(.5, top+.54, L+.1, .46, .32, 'CCD1D3_stucco', .03)
            trim(.5, top+.79, L+.18, .09, .42, '858D94_stone', .05)
            trim(.5, base+.46, L, .55, .16, 'A1A7AA_stone', .04)
            if style == 'shangneng':
                for j in range(1,levels):
                    trim(.5, base+j*pitch, L, .115, .12, 'AE3B38_redwall', .055)
            if L > 20:
                for t in (.025,.975):
                    trim(t, base+levels*pitch*.5, .10, levels*pitch, .16, 'B9C2C6_stone', .12)
        elif style in ('apart', 'dorm_west'):
            trim(0.5, top + 0.18, L + 0.5, 0.38, 0.95, MAT_ROOF_RED, 0.22)
            trim(0.5, base + pitch * 2.0, L + 0.16, 0.26, 0.28, MAT_CORAL_WALL, 0.08)  # Coral waist stripe (video 02:47!)
        elif style not in ('gym', 'arena', 'workshop', 'shuangchuang', 'dorm_north'):
            trim(0.5, top + 0.22, L + 0.4, 0.38, 1.18, MAT_WHITE_TRIM, 0.22)

        if L < 2.2:
            continue

        # Exterior Steel Fire-Escape Staircase on Gable End of Dormitories & Apartments (video 02:47!)
        if style in ('apart', 'dorm_west', 'shangneng') and not stair_placed and 9.5 <= L <= 20.5 and levels >= 4:
            if style == 'shangneng':
                # Local +y must project outwards on this CCW rectangle.
                add_fire_escape(b, (x+u)/2+nx*.15, (y+v)/2+ny*.15, base, levels-1, pitch, az+pi)
                solid.box(((x+u)/2+nx*1.05,(y+v)/2+ny*1.05,base+(levels-1)*pitch/2),
                          (2.8,1.9,(levels-1)*pitch+1.1), MAT_DARK_METAL,az)
            else:
                add_fire_escape(b, mix(x, u, 0.5) + nx * 0.15, mix(y, v, 0.5) + ny * 0.15, base, levels - 1, pitch, az)
            stair_placed = True

        # 1) B03 Library South Monumental Portal (video 01:06-01:11)
        if id == 'B03' and ny < -0.85 and L > 50:
            frame_h = top - base + 3.4
            frame_top = base + frame_h
            trim(0.085, base + frame_h * 0.5, 11.5, frame_h, 3.6, MAT_GRANITE_WARM, 1.35)
            trim(0.915, base + frame_h * 0.5, 9.5, frame_h, 3.6, MAT_GRANITE_WARM, 1.35)
            trim(0.5, frame_top - 0.65, L + 1.2, 1.35, 6.8, MAT_GRANITE_WARM, 2.75)
            for pg in range(15):
                trim(0.17 + 0.66 * (pg / 14.0), frame_top - 0.68, 0.42, 1.05, 6.4, MAT_GRANITE_LIGHT, 2.75)
            for col_t in (0.19, 0.30, 0.41, 0.59, 0.70, 0.81):
                trim(col_t, base + (frame_h - 1.3) * 0.5, 1.18, frame_h - 1.3, 1.28, MAT_GRANITE_LIGHT, 4.95)
            cw_w = L * 0.58
            trim(0.5, base + pitch * (levels * 0.5 + 0.18), cw_w, pitch * (levels - 0.45), 2.4, MAT_GLASS_CURTAIN, 1.85)
            for mj in range(19):
                trim(0.21 + 0.58 * (mj / 18.0), base + pitch * (levels * 0.5 + 0.18), 0.13, pitch * (levels - 0.42), 0.22, MAT_MULLION, 3.08)
            for lv in range(1, levels):
                trim(0.5, base + lv * pitch + 0.2, cw_w + 0.2, 0.22, 0.26, MAT_MULLION, 3.08)
            pier_x, pier_y = mix(x, u, 0.085) + nx * 3.22, mix(y, v, 0.085) + ny * 3.22
            for idx_ch, ch in enumerate(('图', '书', '馆')):
                b.text(ch, pier_x, pier_y, top - 2.2 - idx_ch * 3.45, 2.35, MAT_DARK_METAL, -1, 0.03, font, out_az)
            midX, midY = mix(x, u, 0.5), mix(y, v, 0.5)
            trim(0.5, base + 2.4, 16.5, 4.6, 2.6, MAT_GLASS_DARK, 1.9)
            trim(0.5, base + 4.95, 19.5, 0.75, 4.4, MAT_GRANITE_DARK, 2.95)
            solid.box((midX + nx * 2.6, midY + ny * 2.6, base + 4.95), (19.5, 4.4, 0.9), MAT_GRANITE_DARK, az)
            trim(0.81, base + 3.65, 24.0, 0.88, 5.6, MAT_RED_WALL, 3.85)
            trim(0.81, base + 4.15, 24.4, 0.18, 5.8, MAT_WHITE_TRIM, 3.88)
            for c_idx in range(5):
                trim(0.68 + c_idx * 0.065, base + 1.65, 0.58, 3.4, 0.58, MAT_WHITE_TRIM, 6.1)
            continue

        # 2) B04 体育馆 South Monumental Facade (video 01:58-02:02: Rust-Terracotta Giant Portal + Grand Stairs + Blue Glass Wings!)
        if style == 'gym' and ny < -0.8 and L > 65:
            # Left & Right 3-story blue reflective curtain-wall wings with white structural grid
            for side_s, t_wing in [(-1, 0.20), (1, 0.80)]:
                ww = L * 0.32
                trim(t_wing, base + (top - base) * 0.54, ww, (top - base) * 0.82, 0.55, MAT_GLASS_CURTAIN, 0.32)
                for lv in range(1, 4):
                    trim(t_wing, base + lv * 4.4, ww + 0.6, 0.45, 0.95, MAT_WHITE_TRIM, 0.48)
                for col_i in range(6):
                    ct = t_wing - 0.15 + col_i * 0.06
                    trim(ct, base + (top - base) * 0.5, 0.62, top - base, 0.92, MAT_WHITE_TRIM, 0.52)
            # Central rust-terracotta monumental portal frame + golden "体 育 馆" + grand 2nd-floor podium staircase!
            portal_h = top - base + 1.4
            trim(0.5, base + portal_h * 0.5, 26.5, portal_h, 4.2, MAT_TERRACOTTA, 1.9)
            trim(0.5, base + portal_h * 0.44, 17.5, portal_h * 0.66, 1.2, MAT_GLASS_CURTAIN, 3.55)
            # Grand wide stone stairs rising to 2nd-floor lobby (video 02:00-02:01!)
            for st in range(24):
                st_d = 11.5 - st * 0.37
                trim(0.5, base + 0.012 + st * 0.175, 20.5, 0.23, st_d, MAT_STEP_STONE, 4.2 + st_d * 0.5)
            for hr_s in (-1, 1):
                trim(0.5 + hr_s * (9.8 / L), base + 2.4, 0.28, 1.2, 10.5, MAT_WHITE_TRIM, 9.2)
            sx, sy = mix(x, u, 0.5) + nx * 4.08, mix(y, v, 0.5) + ny * 4.08
            # Wayfinding overlay on B04 ground floor, not a surveyed door location.
            pitch_t = .5 + (18/L if u<x else -18/L)
            trim(pitch_t,base+1.70,5.3,3.14,.48, MAT_GLASS_DARK,.98)
            for k in (-1,0,1):
                trim(pitch_t+k*2.5/L,base+1.70,.13,3.12,.26,MAT_MULLION,1.24)
            trim(pitch_t,base+3.8,7.4,1.18,.64,'16476C_stucco',1.31)
            trim(pitch_t,base+4.5,7.8,.16,2.35,MAT_SILVER_CLAD,1.75)
            hx = mix(x,u,pitch_t)+nx*1.68
            hy = mix(y,v,pitch_t)+ny*1.68
            b.text('一层 · 游泳馆',hx,hy,base+3.79,5.85,MAT_WHITE_TRIM,-1,.025,font,out_az)
            solid.box((hx-nx*.9,hy-ny*.9,base+1.9),(5.3,1.0,4.05), MAT_DARK_METAL,az)
            solid.box((mix(x,u,.5)+nx*1.9,mix(y,v,.5)+ny*1.9,base+portal_h*.5),(26.5,4.2,portal_h),MAT_DARK_METAL,az)
            def stair_edge(distance, k, z):
                return (mix(x,u,.5)+nx*distance+k*ny,mix(y,v,.5)+ny*distance-k*nx,z)
            solid.loft([[stair_edge(d,-10.25,base-.65),stair_edge(d,10.25,base-.65),
                         stair_edge(d,10.25,z),stair_edge(d,-10.25,z)]
                        for d,z in [(15.85,base-.19),(6.95,base+4.13),(4.18,base+4.13)]], MAT_STEP_STONE)
            b.text('体  育  馆', sx, sy, base + portal_h - 2.35, 10.8, MAT_GOLD, -1, 0.04, font, out_az)
            continue

        # 3) R01 工程训练中心 & H03 实习工厂 Industrial Facade (video 01:16-01:17!)
        if style == 'workshop':
            count = max(1, round(L / 6.2))
            run = L / count
            midX, midY = mix(x, u, 0.5), mix(y, v, 0.5)
            for i in range(count):
                t = (i + 0.5) / count
                if is_main_ent and i == count // 2:
                    # Industrial bay door + pedestrian glass double-door + silver canopy + grounded steps!
                    trim(t, base + 2.35, min(5.4, run * 0.85), 4.4, 0.26, MAT_WHITE_TRIM, 0.12)
                    trim(t, base + 4.75, min(7.2, run * 1.15), 0.36, 2.25, MAT_SILVER_CLAD, 1.05)
                    add_glass_double_door(b, mix(x, u, t), mix(y, v, t), nx, ny, az, base, min(4.2, run * 0.72), 3.05, 0.22)
                    add_grounded_entrance_stairs(b, mix(x, u, t), mix(y, v, t), nx, ny, az, base, min(7.0, run * 1.1), 2.6)
                    if sign_label:
                        sx, sy = mix(x, u, t) + nx * 0.32, mix(y, v, t) + ny * 0.32
                        b.text(sign_label, sx, sy, top - 1.45, min(14.0, L * 0.26), '184A8C_lacquer', -1, 0.03, font, out_az)
                    continue
                # Tall industrial blue-glass windows with top-hung open awning sash (video 01:16!)
                trim(t, base + 3.2, min(2.8, run * 0.52), 3.6, 0.18, MAT_GLASS_BLUE, 0.06)
                trim(t, base + 3.2, min(2.96, run * 0.55), 0.10, 0.26, MAT_DARK_METAL, 0.10)
                trim(t, base + 3.2, 0.10, 3.65, 0.26, MAT_DARK_METAL, 0.10)
                if i % 2 == 0:
                    # Open angled hopper window pane catching sky reflection!
                    trim(t, base + 4.2, min(2.6, run * 0.48), 0.95, 0.55, MAT_GLASS_LIGHT, 0.28)
            continue

        # 4) Canteen / Dining Hall Facade (F01, F03, F04, F05: Video 02:04, 02:08: Cream-Yellow + Crimson Pilasters & Arched Windows!)
        if style == 'canteen':
            count = max(1, round(L / 4.6))
            if is_main_ent and id in ('F05','F03') and count%2==0:
                count+=1
            if id in ('F03','F05'):
                for k in range(1,levels+1):
                    trim(.5,base+pitch*k-.14,L,.16,.57,MAT_WHITE_TRIM,.14)
                trim(.5,top+.16,L+.54,.34,.85,MAT_RED_DEEP,.24)
                trim(.5,top+.38,L+.64,.08,.93,MAT_GOLD_BUFF,.26)
            run = L / count
            for i in range(count + 1):
                if i < count:
                    t = (i + 0.5) / count
                    if is_main_ent and i == count // 2:
                        # Projecting crimson-and-glass vestibule + double glass door + grounded stairs + signboard!
                        ex, ey = mix(x, u, t), mix(y, v, t)
                        trim(t, base + 2.1, min(6.8, run * 1.45), 3.9, 2.4, MAT_GLASS_BLUE, 1.15)
                        trim(t, base + 4.25, min(7.6, run * 1.6), 0.55, 2.9, MAT_LACQUER_RED, 1.35)
                        add_glass_double_door(b, ex, ey, nx, ny, az, base, min(4.8, run * 1.05), 3.1, 2.32)
                        add_grounded_entrance_stairs(b, ex, ey, nx, ny, az, base, min(7.4, run * 1.5), 2.8, start_off=2.3)
                        if sign_label:
                            sx, sy = ex + nx * 2.85, ey + ny * 2.85
                            b.text(sign_label, sx, sy, base + 5.04, min(7.1, L * 0.42), MAT_LACQUER_RED, -1, 0.03, front_font, out_az)
                        # Light stone sign backing and slender posts carry the projecting eave.
                        trim(t,base+5.04,9.4,1.68,.18,MAT_GRANITE_LIGHT,2.72)
                        for side in (-1,1):
                            trim(t+side*3.19/L,base+2.04,.32,4.08,.32,MAT_GRANITE_LIGHT,2.53)
                        # If F05 学汇苑餐厅, also add 2nd-floor "小二楼" terrace sign!
                        if id == 'F05':
                            sx2, sy2 = ex + nx * 0.35, ey + ny * 0.35
                            trim(t,base+pitch+2.85,6.4,1.15,.25,MAT_RED_DEEP,.16)
                            b.text('二层 · 小二楼', sx2, sy2, base + pitch + 2.85, 5.31, MAT_WHITE_TRIM, -1, 0.025, front_font, out_az)
                        continue
                    for j in range(levels):
                        zz = base + (j + 0.52) * pitch
                        trim(t, zz, min(2.7, run * 0.62), pitch * 0.58, 0.18, MAT_GLASS_BLUE, 0.05)
                        trim(t, zz + pitch * 0.29, min(2.85, run * 0.65), 0.26, 0.28, MAT_WHITE_TRIM, 0.10)
                        trim(t, zz, 0.09, pitch * 0.58, 0.24, MAT_WHITE_TRIM, 0.09)
                # Crimson vertical pilasters framing bays (video 02:04!)
                if L > 12:
                    trim(i / count, (base + top) * 0.5, 0.46, top - base, 0.34, MAT_LACQUER_RED, 0.12)
            continue

        # CD/SN room modules. Only group appearance is confirmed, bays are estimates.
        if style in ('dorm_north', 'shangneng'):
            north = style == 'dorm_north'
            has_auto_door = (ny < -0.6 and L > 20 and (id != 'CD10' or L > 45))
            if id != 'CD10' and ny<-.6 and L>20:
                stripe(cx, cy-span_d*.5-10, cx, cy-span_d*.5+.45,-2.85,2.85,.07,MAT_PAVER_PATH,b)
                for side in (-1,1):
                    stripe(cx,cy-span_d*.5-10,cx,cy-span_d*.5,side*2.85,side*2.85+.12,.095,MAT_CURB_STONE,b)
            count = 1 if L < 15 else max(3,round(L/3.45))
            run = L/count
            for i in range(count):
                t = (i+.5)/count
                for j in range(levels):
                    if has_auto_door and j==0 and abs(t-.5) < .065:
                        continue
                    zz = base + (j+.54)*pitch
                    w = min(2.55 if north else 1.84, run*(.77 if north else .54)) if L>=15 else 1.18
                    h = pitch*(.55 if north else .51)
                    trim(t, zz, w+.16, h+.16, .10, 'B6BEC2_stone', .04)
                    trim(t, zz, w, h, .06, '476476_glass' if north else '354F6A_glass', .10)
                    trim(t, zz, .065, h, .06, MAT_WHITE_TRIM, .15)
                    trim(t, zz+h*.22, w, .065, .06, MAT_WHITE_TRIM, .15)
                    trim(t, zz-h*.5, w+.22, .09, .24, 'D9DDDE_stone', .13)
            if has_auto_door:
                trim(.5,base+1.64,3.55,2.95,.20,MAT_GLASS_DARK,.15)
                trim(.5,base+3.16,5.0,.21,2.4,'939EA6_stone',1.15)
                trim(.5,base+1.65,.095,2.9,.12,MAT_MULLION,.28)
            continue

        # 5) R04 大学生双创中心 Modern Blue-Orange-White Facade (video 02:11, 02:53, 03:22, 03:24!)
        if style == 'shuangchuang':
            if L < 22 and sign_label and style == 'shuangchuang':
                # White gable wall with vertical "大学生双创中心" lettering (video 03:24!)
                gx_p, gy_p = mix(x, u, 0.5) + nx * 0.24, mix(y, v, 0.5) + ny * 0.24
                b.disk((gx_p, gy_p, top - 2.6), 1.25, 0.12, '1858A8_lacquer', 20)
                for idx_ch, ch in enumerate(('大', '学', '生', '双', '创', '中', '心')):
                    b.text(ch, gx_p, gy_p, top - 5.0 - idx_ch * 1.95, 1.38, MAT_DARK_METAL, -1, 0.024, font, out_az)
            count = max(1, round(L / 3.8))
            run = L / count
            for lv in range(1, levels):
                trim(0.5, base + lv * pitch, L, 0.26, 0.36, MAT_WHITE_TRIM, 0.09)
            for i in range(count):
                t = (i + 0.5) / count
                accent = (
                    MAT_ORANGE_ACCENT if i in (1, count - 2)
                    else MAT_BLUE_ACCENT if (i % 3 == 0)
                    else MAT_WHITE_TRIM
                )
                trim(t, (base + top) * 0.5, run * 0.92, top - base - 0.2, 0.16, accent, 0.05)
                for j in range(levels):
                    zz = base + (j + 0.53) * pitch
                    trim(t, zz, min(2.45, run * 0.68), pitch * 0.55, 0.22, MAT_GLASS_BLUE, 0.09)
                    trim(t, zz, 0.09, pitch * 0.56, 0.28, MAT_WHITE_TRIM, 0.12)
                if i > 0:
                    trim(i / count, (base + top) * 0.5, 0.34, top - base, 0.38, MAT_WHITE_TRIM, 0.14)
            if is_main_ent:
                midX, midY = mix(x, u, 0.5), mix(y, v, 0.5)
                trim(0.5, base + 3.55, 8.6, 0.52, 3.2, MAT_BLUE_ACCENT, 1.55)
                trim(0.5, base + 3.85, 8.9, 0.14, 3.35, MAT_WHITE_TRIM, 1.60)
                for s in (-1, 1):
                    trim(0.5 + s * 3.6 / L, base + 1.75, 0.34, 3.5, 0.34, MAT_WHITE_TRIM, 2.85)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 5.2, 3.2, 0.18)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, 8.6, 3.2)
                if sign_label:
                    px_s, py_s = midX + nx * 3.22, midY + ny * 3.22
                    b.text(sign_label, px_s, py_s, base + 3.62, 6.2, MAT_WHITE_TRIM, -1, 0.022, font, out_az)
            continue

        # 6) Standard & Academic Elevations (B01, B02, Q01, B06, B07, B08, Q02, R02, S03, Apartments, West Dorms)
        is_qinxue_south = id == 'B02' and ny < -0.9 and L > 62
        count = max(1, round(L / 3.6))
        run = L / count

        if L > 10:
            for lv in range(1, levels):
                band_c = MAT_GOLD_BUFF if (style == 'curved' and lv % 2 == 0) else MAT_WHITE_TRIM
                trim(0.5, base + lv * pitch, L, 0.42 if style == 'curved' else 0.24, 0.42, band_c, 0.08)

        if style == 'qinxue' and L > 14:
            for pt_pier in (0.04, 0.18, 0.82, 0.96):
                trim(pt_pier, (base + top) * 0.5, min(3.2, L * 0.07), top - base, 0.48, MAT_RED_WALL, 0.14)
        if id == 'B02' and nx < -0.85 and L > 14:
            gx_pos, gy_pos = mix(x, u, 0.5) + nx * 0.24, mix(y, v, 0.5) + ny * 0.24
            for idx_ch, ch in enumerate(('勤', '学', '楼')):
                b.text(ch, gx_pos, gy_pos, top - 6.5 - idx_ch * 3.1, 2.05, MAT_RED_WALL, -1, 0.025, font, out_az)

        for i in range(count):
            t = (i + 0.5) / count
            if is_qinxue_south and abs(t - 0.5) < 0.145:
                continue
            if style in ('siqi', 'siyuan', 'sixian') and L > 28 and i in (2, count - 3):
                trim(t, base + pitch * (levels * 0.5 + 0.1), run * 0.58, pitch * (levels - 0.45), 0.26, MAT_GLASS_CURTAIN, 0.10)
                trim(t, base + pitch * (levels * 0.5 + 0.1), run * 0.68, pitch * (levels - 0.40), 0.12, MAT_WHITE_TRIM, 0.16)
                continue
            if id == 'B03':
                trim(i / count, (base + top) * 0.5, 0.72, top - base, 0.95, MAT_GRANITE_WARM, 0.36)
                for j in range(levels):
                    zz = base + (j + 0.54) * pitch
                    trim(t, zz, run * 0.72, pitch * 0.62, 0.18, MAT_GLASS_CURTAIN, 0.06)
                    trim(t, zz, 0.10, pitch * 0.62, 0.24, MAT_MULLION, 0.10)
                continue

            for j in range(levels):
                zz = base + (j + 0.53) * pitch
                win_w = min(2.62, run * (0.82 if style in ('curved', 'arena') else 0.66))
                win_h = pitch * (0.52 if style in ('apart', 'dorm_west') else 0.57)
                pane = MAT_GLASS_LIGHT if (i + j * 2) % 7 == 0 else MAT_GLASS_BLUE
                trim(t, zz, win_w, win_h, 0.16, pane, 0.03)
                if L > 12:
                    trim(t, zz, 0.09, win_h, 0.23, MAT_MULLION, 0.06)
                    trim(t, zz - win_h * 0.53, win_w + 0.22, 0.13, 0.36, MAT_WHITE_TRIM, 0.09)
                    if style in ('xingzhi', 'siyuan', 'siqi', 'sixian', 'qinxue'):
                        trim(t, zz + win_h * 0.53, win_w + 0.22, 0.11, 0.30, MAT_WHITE_TRIM, 0.08)
                if style in ('apart', 'dorm_west') and L > 22 and j > 0 and i % 2 == 0:
                    trim(t, zz - win_h * 0.35, win_w + 0.28, 0.42, 0.44, MAT_WHITE_TRIM, 0.20)
                elif style in ('xingzhi', 'apart', 'dorm_west') and L > 18 and (i + j) % 5 == 0 and j < levels - 1:
                    trim(t + (0.24 / count), zz - 0.35, 0.72, 0.52, 0.34, MAT_MULLION, 0.22)

            if style in ('xingzhi', 'siqi', 'siyuan', 'arena') and L > 18 and i > 0:
                trim(i / count, (base + top) * 0.5, 0.42, top - base - 0.3, 0.36, MAT_WHITE_TRIM, 0.11)

        # Building-Specific Main Porticoes & 3D Signage (EXACTLY ONE grounded main entrance per building!)
        if is_main_ent:
            midX, midY = mix(x, u, 0.5), mix(y, v, 0.5)
            if is_qinxue_south:
                w = 21.0
                trim(0.5, (base + top) / 2 + 0.6, w, top - base + 1.4, 1.45, MAT_GLASS_CURTAIN, 0.68)
                for j in range(11):
                    trim(0.5 + ((j - 5) * 1.9) / L, (base + top) / 2 + 0.6, 0.13, top - base + 1.4, 0.22, MAT_MULLION, 1.42)
                for j in range(1, levels + 1):
                    trim(0.5, base + j * pitch, w + 0.3, 0.18, 0.26, MAT_MULLION, 1.44)
                for s in (-1, 1):
                    trim(0.5 + s * 11.2 / L, (base + top) * 0.5 + 0.4, 1.55, top - base + 1.0, 1.75, MAT_RED_WALL, 0.78)
                    for lv in range(1, levels):
                        trim(0.5 + s * 13.5 / L, base + lv * pitch + 0.25, 3.2, 0.20, 1.35, MAT_WHITE_TRIM, 0.62)
                    block(b, (midX + s * 8.6, midY - 4.2, base + 2.6), (0.72, 0.72, 5.25), MAT_WHITE_TRIM, az)
                    # Stone column plinth seated squarely on the grounded granite terrace
                    b.box((midX + s * 8.6, midY - 4.2, base + 0.32), (1.02, 1.02, 0.64), MAT_GRANITE_DARK, az)
                trim(0.5, base + 5.35, 22.8, 1.05, 6.5, MAT_RED_DEEP, 2.75)
                solid.box((midX, midY - 2.6, base + 5.29), (22, 1.23, 6.35), MAT_GRANITE_DARK, az)
                trim(0.5, base + 5.95, 23.4, 0.26, 6.8, MAT_WHITE_TRIM, 2.82)
                b.text('勤 学 楼', midX, midY - 6.18, base + 5.36, 5.1, MAT_GOLD, -1, 0.022, font)
                # Real double glass entrance doors + grounded terrace & grand staircase down to actual terrain!
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 7.6, 3.6, 1.48)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, 19.6, 5.4, start_off=0.0, cheek_mat=MAT_GRANITE_WARM)
            elif id == 'B01':
                # 行知楼 Monumental Administrative Entrance (fixes +4.69m float with grounded terrace & grand stairs!)
                trim(0.5, base + 4.85, 14.6, 0.92, 4.4, MAT_RED_DEEP, 2.15)
                trim(0.5, base + 5.40, 15.2, 0.24, 4.65, MAT_SOFFIT, 2.22)
                for s in (-1, 1):
                    trim(0.5 + s * 5.8 / L, base + 2.35, 0.76, 4.7, 0.76, MAT_GRANITE_LIGHT, 3.85)
                    trim(0.5 + s * 5.8 / L, base + 0.32, 1.02, 0.64, 1.02, MAT_GRANITE_DARK, 3.85)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 6.4, 3.55, 0.20)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, 13.8, 4.5, start_off=0.0, cheek_mat=MAT_GRANITE_WARM)
                px_s, py_s = midX + nx * 4.42, midY + ny * 4.42
                b.text('行 知 楼', px_s, py_s, base + 4.88, 5.2, MAT_GOLD, -1, 0.025, font, out_az)
            elif id == 'B07':
                # 思源楼 2-story white glass podium + NEW grand entrance doors, canopy & grounded steps!
                podium_h = pitch * 2.15
                trim(0.5, base + podium_h * 0.5, 22.0, podium_h, 5.2, MAT_WHITE_TRIM, 2.5)
                for pk in (-3, -2, 2, 3):
                    trim(0.5 + (pk * 2.8) / L, base + podium_h * 0.48, 2.1, podium_h - 1.1, 0.25, MAT_GLASS_BLUE, 5.05)
                # Upper podium window above entrance canopy
                trim(0.5, base + podium_h * 0.78, 8.2, podium_h * 0.36, 0.25, MAT_GLASS_CURTAIN, 5.05)
                trim(0.5, base + podium_h + 0.22, 23.2, 0.38, 5.8, MAT_WHITE_TRIM, 2.65)
                # Projecting entrance canopy + twin doors + grounded steps at podium front (off=5.05)
                trim(0.5, base + 3.85, 10.4, 0.52, 3.2, MAT_RED_WALL, 6.55)
                trim(0.5, base + 4.18, 10.8, 0.16, 3.4, MAT_WHITE_TRIM, 6.62)
                for s in (-1, 1):
                    trim(0.5 + s * 4.4 / L, base + 1.85, 0.48, 3.7, 0.48, MAT_WHITE_TRIM, 7.85)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 6.6, 3.45, 5.12)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, 11.2, 3.2, start_off=5.05, cheek_mat=MAT_GRANITE_LIGHT)
                px_s, py_s = midX + nx * 5.15, midY + ny * 5.15
                b.text('思 源 楼', px_s, py_s, base + podium_h + 1.15, 5.6, MAT_LACQUER_RED, -1, 0.03, font, out_az)
            elif id == 'B08':
                # 思齐楼: Single central courtyard portico + real doors + grounded terrace & stairs (fixes 3-door & +2.36m float!)
                pw_b08 = min(14.5, L * 0.80)
                trim(0.5, base + 4.2, pw_b08, 0.78, 4.4, MAT_WHITE_TRIM, 2.15)
                trim(0.5, base + 4.65, pw_b08 + 0.4, 0.18, 4.6, MAT_RED_WALL, 2.20)
                for s in (-1, 1):
                    trim(0.5 + s * min(5.2, L * 0.30) / L, base + 2.0, 0.68, 4.1, 0.68, MAT_WHITE_TRIM, 3.95)
                    trim(0.5 + s * min(5.2, L * 0.30) / L, base + 0.28, 0.92, 0.56, 0.92, MAT_GRANITE_DARK, 3.95)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 5.6, 3.35, 0.18)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, pw_b08 - 0.8, 4.5, start_off=0.0, cheek_mat=MAT_GRANITE_WARM)
                px_s, py_s = midX + nx * 4.42, midY + ny * 4.42
                b.text('思 齐 楼', px_s, py_s, base + 4.25, 4.6, MAT_LACQUER_RED, -1, 0.022, font, out_az)
            elif id in ('Q01', 'B06'):
                # 致学楼 & 思辨楼: Curved-academic red-and-cream twin-column portico + grounded steps!
                can_w = min(13.2, L * 0.62)
                trim(0.5, base + 4.15, can_w, 0.72, 3.9, MAT_RED_WALL, 1.9)
                trim(0.5, base + 4.60, can_w + 0.45, 0.20, 4.15, MAT_GOLD_BUFF, 1.95)
                for s in (-1, 1):
                    trim(0.5 + s * (can_w * 0.38) / L, base + 1.95, 0.58, 3.9, 0.58, MAT_WHITE_TRIM, 3.45)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, 5.6, 3.35, 0.18)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, can_w - 0.6, 3.9, start_off=0.0, cheek_mat=MAT_GRANITE_WARM)
                if sign_label:
                    px_s, py_s = midX + nx * 3.92, midY + ny * 3.92
                    b.text(sign_label, px_s, py_s, base + 4.20, 4.8, MAT_GOLD, -1, 0.024, font, out_az)
            else:
                # Standard grounded portico for R02, S03, H04, MZ01-03, RZ01-02, YH01-03, R03
                can_c = MAT_RED_WALL if style in ('curved', 'xingzhi', 'arena') else MAT_WHITE_TRIM
                can_w = min(10.2, L * 0.68)
                trim(0.5, base + 3.65, can_w, 0.54, 3.3, can_c, 1.6)
                for s in (-1, 1):
                    trim(0.5 + s * (can_w * 0.40) / L, base + 1.75, 0.36, 3.5, 0.36, MAT_WHITE_TRIM, 2.95)
                add_glass_double_door(b, midX, midY, nx, ny, az, base, min(5.0, can_w * 0.56), 3.15, 0.16)
                add_grounded_entrance_stairs(b, midX, midY, nx, ny, az, base, can_w - 0.4, 3.3, start_off=0.0)
                if sign_label:
                    px_s, py_s = midX + nx * 3.32, midY + ny * 3.32
                    b.text(sign_label, px_s, py_s, base + 3.72, min(6.2, len(sign_label) * 1.15), MAT_GOLD if can_c == MAT_RED_WALL else MAT_RED_DEEP, -1, 0.02, font, out_az)

    return base, top


# 1) All 22 Archived OSM Building Polygons!
osm_profiles = {
    'B01': (6, MAT_RED_WALL, 'xingzhi', '行政治理', '行知楼', '主轴东侧折形枣红真石漆建筑，配白窗框、蓝玻幕墙、东翼红色多边形报告厅屋顶与宽挑檐门廊。'),
    'B02': (7, MAT_BUFF_WALL, 'qinxue', '教学区', '勤学楼', '行知楼以北标志性阶梯式教学主楼：东西两翼 7 层，中央 10 层塔楼配半圆柱蓝玻顶冠与贯通幕墙。'),
    'Q01': (6, MAT_CREAM_WALL, 'curved', '教学区', '致学楼', '勤学楼以北弧形转角教学楼，米白与暖金横带配深红檐口。已按用户确认标为致学楼。'),
    'B03': (6, MAT_TERRACOTTA, 'library', '图书与学习', '图书馆', '南广场北侧标志性图书馆，巨型米白洞石门框与 6 柱托起镂空采光格栅，中央凸出蓝玻幕墙。'),
    'B04': (3, MAT_CREAM_WALL, 'gym', '体育运动', '体育馆', '东操场西侧综合性体育馆，一层设游泳馆（H16），蓝色弧形金属拱顶配红褐色巨型主入口门框与大台阶。'),
    'B06': (6, MAT_CREAM_WALL, 'curved', '教学区', '思辨楼', '主轴东侧圆端弧形教学楼，米白与暖金横带相间，顶部与底层设中国红挑檐。'),
    'B07': (6, MAT_RED_WALL, 'siyuan', '教学区', '思源楼', '南北主轴北端红白教学楼，南侧设两层白色玻璃门厅裙房与屋顶红色“思源楼”字样。'),
    'B08': (7, MAT_RED_WALL, 'siqi', '教学区', '思齐楼', '思源楼以东红色围合教学建筑，配白色横腰线、竖向深蓝楼梯间玻璃窗与白色双层方柱门廊。'),
    'Q02': (6, MAT_CORAL_WALL, 'sixian', '教学区', '思贤楼', '思齐楼以东红墙蓝玻教学楼，南设“思贤楼”门廊与白石栏杆台阶。楼名由用户确认。'),
    'R01': (2, MAT_ORANGE_IND, 'workshop', '实验实训', '工程训练中心', '园区西侧大型实训厂房，橙红工业外墙配银白竖纹压型钢板高侧檐、上悬开启蓝玻高窗与卷帘门。'),
    'R02': (5, MAT_CREAM_WALL, 'apart', '实验实训', '', '图书馆以西、工程训练中心以南的多翼实验楼。具体楼名与用途 [待核实]，不与双创中心混同。'),
    'S03': (2, MAT_CREAM_WALL, 'arena', '体育运动', '球类体育馆', '校区西北斜边大跨弧顶球类体育场馆，配高侧采光带窗与主入口雨棚。细部 [待核实]。'),
    'H03': (2, MAT_CREAM_WALL, 'workshop', '实验实训', '实习工厂', '东操场东北侧工业实训厂房建筑。正式楼名、用途及檐高 [待核实]。'),
    'H04': (3, MAT_CREAM_WALL, 'apart', '配套设施', '', '图书馆东北侧独立配套建筑。名称及用途 [待核实]。'),
    'MZ01': (5, MAT_CREAM_WALL, 'apart', '居住区', '明哲园1号', '南门主轴西侧台地公寓楼，配深红檐口、内凹阳台、疏散钢梯与太阳能集热器。编号对应 [待核实]。'),
    'MZ02': (5, MAT_CREAM_WALL, 'apart', '居住区', '明哲园2号', '南门主轴西侧台地公寓楼，配深红檐口、内凹阳台、疏散钢梯与太阳能集热器。编号对应 [待核实]。'),
    'MZ03': (5, MAT_CREAM_WALL, 'apart', '居住区', '明哲园3号', '南门主轴西侧台地公寓楼，配深红檐口、内凹阳台、疏散钢梯与太阳能集热器。编号对应 [待核实]。'),
    'RZ01': (4, MAT_CREAM_WALL, 'apart', '居住区', '润泽园1号', '图书馆东侧浅色多层公寓/配套楼。楼号及用途 [待核实]。'),
    'RZ02': (4, MAT_CREAM_WALL, 'apart', '居住区', '润泽园2号', '图书馆东侧折形浅色多层建筑。楼号及用途 [待核实]。'),
    'YH01': (5, MAT_CREAM_WALL, 'dorm_west', '居住区', '育慧园1号', '地质文化园东侧、网球场以北多层住宅/公寓楼。实际用途及门牌 [待核实]。'),
    'YH02': (5, MAT_CREAM_WALL, 'dorm_west', '居住区', '育慧园2号', '地质文化园东侧、网球场以北多层住宅/公寓楼。实际用途及门牌 [待核实]。'),
    'YH03': (5, MAT_CREAM_WALL, 'dorm_west', '居住区', '育慧园3号', '地质文化园东侧、网球场以北多层住宅/公寓楼。实际用途及门牌 [待核实]。'),
}

for id, (levels, color, style, zone, sign_lbl, info) in osm_profiles.items():
    a = records[id]
    poly = a['poly'][:-1]
    b = Batch()
    if id == 'Q02':
        base, top = frontages.sixian(b, solid, ground, height, poly, front_font)
    else:
        base, top = build_detailed_polygon_building(b, id, poly, levels, color, style, sign_lbl)
    if id=='Q02':
        info='博学广场东侧。砖红墙面、白色挑檐和转角玻璃幕墙，入口有中英文楼名、白石栏杆和成组灯柱。裙楼与高楼的分层及高度 [参考估算]。'
    eff_top = top + (3 * 3.82 if id == 'B02' else 0.0)
    place(
        b, id, zone, [a['pt'][0], a['pt'][1], round(eff_top + 1.3, 2)], info,
        {'outline': poly, 'outlineKind': 'osm', **({'arrival':[168.9,393.0,0.0]} if id=='Q02' else {}), 'visualHeightEstimate': round(eff_top - base, 2), 'heightStatus': '[参考估算]', 'measuredHeight': None},
    )

# 2) R04 大学生双创中心 — User-confirmed between L02 地质文化园 & S02 西操场 (OSM relation/21201876 two candidate rings, video 02:11, 03:22, 03:24!)
r04_b = Batch()
rel_polys = [ring[:-1] for ring in src['rel']]
r04_top = 25.0
for idx_r, rpoly in enumerate(rel_polys):
    base_r, top_r = build_detailed_polygon_building(
        r04_b, 'R04', rpoly, 6, MAT_WHITE_TRIM, 'shuangchuang', '大学生双创中心' if idx_r == 1 else ''
    )
    r04_top = max(r04_top, top_r)
place(
    r04_b, 'R04', '教学科研', [-65, 766, round(r04_top + 1.3, 2)],
    '用户确认位于地质文化园以北、西操场以南。白框红坡顶配橙蓝立面色块与山墙“大学生双创中心”字样；两块候选外环与 A 座精确对应关系 [待核实]。',
    {'outline': rel_polys[1], 'outlineKind': 'relation_candidate', 'visualHeightEstimate': 20.88, 'heightStatus': '[参考估算]', 'measuredHeight': None},
)


# ---------------------------------------------------------------------------
# 3) All 7 Campus Sports Venues, Cultural Parks & Tech Grounds (key === 'land')
# ---------------------------------------------------------------------------
def build_basketball_court(batch, cx_c, cy_c, az=0.0):
    cz = height(cx_c, cy_c) + 0.065
    ca, sa = cos(az), sin(az)
    def cp(lx, ly, lz=0.0):
        return (cx_c + lx * ca - ly * sa, cy_c + lx * sa + ly * ca, cz + lz)
    # Outer red apron + emerald green court + red painted key lanes + white boundary lines + hoops (video 03:43, 03:53!)
    batch.box(cp(0, 0, 0.02), (18.4, 31.4, 0.06), MAT_TRACK_RED, az)
    batch.box(cp(0, 0, 0.045), (15.2, 28.2, 0.05), MAT_COURT_GREEN, az)
    for s_end in (-1, 1):
        batch.box(cp(0, s_end * 11.2, 0.06), (4.9, 5.8, 0.04), MAT_TRACK_RED, az)
        # Backboard post, arm, glass backboard & orange rim
        batch.box(cp(0, s_end * 15.1, 1.65), (0.18, 0.18, 3.3), MAT_CAR_BLUE, az)
        batch.box(cp(0, s_end * 14.3, 3.15), (0.14, 1.65, 0.14), MAT_CAR_BLUE, az)
        batch.box(cp(0, s_end * 13.5, 3.15), (1.82, 0.08, 1.08), MAT_WHITE_TRIM, az)
        batch.disk(cp(0, s_end * 13.15, 2.88), 0.25, 0.05, MAT_ORANGE_IND, 12)
    # Regulation-style paint markings and perimeter lines, common to all courts.
    for s in (-1,1):
        batch.box(cp(7.46*s,0,.088),(.082,28,.014),MAT_MARK_WHITE,az)
        batch.box(cp(0,s*13.94,.088),(14.96,.092,.014),MAT_MARK_WHITE,az)
        for r in (-1,1):
            batch.box(cp(r*2.43,11.12*s,.088),(.068,5.68,.014),MAT_MARK_WHITE,az)
        batch.box(cp(0,s*8.31,.088),(4.92,.082,.014),MAT_MARK_WHITE,az)
        for rad,dist,start,end in [(1.8,8.31,0,pi),(6.75,12.43,-.23,pi+.23)]:
            line=[cp(rad*cos(t),s*(dist-rad*sin(t)),.088) for t in [start+(end-start)*k/30 for k in range(31)]]
            batch.tube(line,.035,MAT_MARK_WHITE,4)
    batch.box(cp(0,0,.084),(14.89,.086,.014),MAT_MARK_WHITE,az)
    # White center circle & sidelines
    batch.disk(cp(0, 0, 0.065), 1.85, 0.03, MAT_MARK_WHITE, 20)
    batch.disk(cp(0, 0, 0.07), 1.68, 0.03, MAT_COURT_GREEN, 20)


# S01 东操场（东体育场）— Video 03:42-03:53: 400m Red Track, Two-Tone Striped Soccer Turf, 5-Cone White Tensile VIP Stand, Curved Aqua/Blue Bleachers!
s01 = Batch()
s01_cx, s01_cy = 152.5, 613.0
s01_az = -0.089  # Aligned with OSM polygon orientation!
s01_z = height(s01_cx, s01_cy) + 0.06
ca1, sa1 = cos(s01_az), sin(s01_az)
def sp1(lx, ly, lz=0.0):
    return (s01_cx + lx * ca1 - ly * sa1, s01_cy + lx * sa1 + ly * ca1, s01_z + lz)

# Outer paved stadium concourse
s01.prism(records['S01']['poly'][:-1], s01_z - 0.6, s01_z, MAT_PAVER_PATH)
# 400m oval red synthetic track (straight 84.4m, outer radius 45.5m, inner radius 36.5m)
oval_outer = []
oval_inner = []
for i in range(48):
    ang = 2 * pi * i / 48
    off_y = 42.2 if sin(ang) >= 0 else -42.2
    oval_outer.append(sp1(45.8 * cos(ang), off_y + 45.8 * sin(ang))[:2])
    oval_inner.append(sp1(36.2 * cos(ang), off_y + 36.2 * sin(ang))[:2])
s01.prism(oval_outer, s01_z + 0.01, s01_z + 0.09, MAT_TRACK_RED)
s01.prism(oval_inner, s01_z + 0.03, s01_z + 0.13, MAT_TURF_DARK)
# Two-tone mowed emerald soccer turf stripes + white field lines & soccer goals (video 03:48-03:51!)
for st_i in range(-7, 8):
    if st_i % 2 == 0:
        s01.box(sp1(0, st_i * 6.8, 0.13), (66.0, 6.6, 0.03), MAT_TURF_LIGHT, s01_az)
for s_side in (-1, 1):
    s01.box(sp1(s_side * 33.0, 0, 0.145), (0.16, 102.0, 0.02), MAT_MARK_WHITE, s01_az)
    s01.box(sp1(0, s_side * 51.0, 0.145), (66.16, 0.16, 0.02), MAT_MARK_WHITE, s01_az)
    # White soccer goalposts
    s01.box(sp1(0, s_side * 51.2, 2.48), (7.32, 0.14, 0.14), MAT_WHITE_TRIM, s01_az)
    for gp_s in (-3.6, 3.6):
        s01.box(sp1(gp_s, s_side * 51.2, 1.24), (0.14, 0.14, 2.48), MAT_WHITE_TRIM, s01_az)
s01.box(sp1(0, 0, 0.145), (66.0, 0.16, 0.02), MAT_MARK_WHITE, s01_az)

# West VIP Grandstand with Crimson Seating & 5 White Tensile Membrane Conical Peaks (video 03:43-03:45!)
for tier in range(6):
    s01.box(sp1(-49.5 - tier * 1.15, 0, 0.45 + tier * 0.55), (1.3, 56.0, 0.9 + tier * 1.1), MAT_LACQUER_RED if tier > 0 else MAT_AQUA_WALL, s01_az)
solid.box(sp1(-52.5, 0, 2.8), (8.5, 56.5, 5.6), MAT_GRANITE_DARK, s01_az)
for cone_i in range(-2, 3):
    cy_off = cone_i * 10.8
    s01.disk(sp1(-53.2, cy_off, 7.6), 6.8, 3.4, MAT_WHITE_TRIM, 16, 0.18, smooth=True)
    s01.tube([sp1(-55.8, cy_off, 0.5), sp1(-53.2, cy_off, 9.5)], 0.18, MAT_MULLION, 8)

# Curved North & South Bowl Bleachers with Aqua-Teal Retaining Wall & Blue/Pink Seating Tiers (video 03:49-03:53!)
for s_end in (-1, 1):
    for seg_i in range(14):
        a0 = (seg_i / 14.0) * pi
        a1 = ((seg_i + 1) / 14.0) * pi
        am = (a0 + a1) * 0.5
        for tr in range(4):
            rad_b = (46.8 + tr*.71) if s_end<0 else 48.0 + tr * 1.45
            bx_p = rad_b * cos(am)
            by_p = s_end * (42.2 + rad_b * sin(am))
            seat_c = MAT_AQUA_WALL if tr == 0 else (MAT_CAR_BLUE if seg_i % 2 == 0 else 'E6A8B2_stucco')
            s01.box(sp1(bx_p, by_p, 0.5 + tr * 0.48), (.74 if s_end<0 else 1.5, 10.8, 0.95 + tr * 0.95), seat_c, s01_az + am * s_end)
# 4 Tall Stadium Floodlight Masts
for fx_s in (-52, 52):
    for fy_s in (-64, 64):
        s01.tube([sp1(fx_s, fy_s, 0), sp1(fx_s, fy_s, 21.5)], 0.28, MAT_MULLION, 8)
        s01.box(sp1(fx_s, fy_s, 21.8), (1.2, 3.4, 1.4), MAT_LAMP_GLOW, s01_az)
# Two South-West Basketball Courts inside S01 complex (S07 reference point, video 03:43 bottom-left!)
for cx_court in (-35.8,-.2):
    build_basketball_court(s01,*sp1(cx_court,-101.8)[:2],s01_az+pi/2)
landmarks.courts(s01,solid,sp1,s01_az)
place(
    s01, 'S01', '体育运动', [155, 615, round(s01_z + 3.0, 2)],
    '体育馆以东标准田径运动场。含 400 米红跑道、双色条纹足球场、西侧五锥白色张拉膜主席台、南北弧形蓝青看台及南侧双篮球场。金属球网围栏在长边中段留通道，朝向和细部尺寸 [待核实]。',
    {'outline': records['S01']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# L02 地质文化园 — Video 02:09-03:15: Sunken White-Tile Portal ("地质文化园"), Wooden Archway ("抱芝不曲"),
# White Scholar Statue, Hexagonal Upturned-Eave Pavilion, Blue-White Mushroom Water Tower, Rock Pedestals & Gabion Walls!
l02 = Batch()
# 1) Sunken White-Tiled Main Entrance Portal on South Edge (-102, 636) (video 02:11, 02:20-02:21!)
ez_l02 = height(-102, 637)
for s_w in (-1, 1):
    block(l02, (-102 + s_w * 9.5, 641, ez_l02 + 1.8), (1.4, 11.5, 3.8), MAT_WHITE_TRIM, 0.05)
block(l02, (-102, 646.5, ez_l02 + 2.4), (19.5, 2.2, 4.8), MAT_WHITE_TRIM)
l02.box((-102, 637.5, ez_l02 + 0.08), (18.0, 12.0, 0.22), MAT_PLAZA_TILE)
l02.text('地 质 文 化 园', -102, 645.2, ez_l02 + 3.15, 11.2, MAT_LACQUER_RED, -1, 0.04, font)

# 2) Traditional Chinese Timber Archway ("抱芝不曲" 牌坊, video 02:18-02:19!) + Stone Hillside Steps
pz_arch = height(-135, 652)
for px_a in (-4.4, -1.6, 1.6, 4.4):
    block(l02, (-135 + px_a, 652, pz_arch + 2.1), (0.34, 0.34, 4.2), MAT_WOOD_DARK)
l02.box((-135, 652, pz_arch + 3.65), (9.8, 0.45, 0.48), MAT_WOOD_DARK)
l02.box((-135, 652, pz_arch + 4.35), (5.2, 1.35, 0.45), MAT_DARK_METAL)
for s_wing in (-1, 1):
    l02.box((-135 + s_wing * 3.2, 652, pz_arch + 3.95), (3.4, 1.15, 0.38), MAT_DARK_METAL)
l02.text('抱芝不曲', -135, 651.7, pz_arch + 3.68, 2.2, MAT_GOLD, -1, 0.015, font)
# 60 shallow treads over a continuous 24 m ramp. Ground has no step edges.
for st_i in range(60):
    sy_s = 652 + (st_i+.5)*.4
    l02.box((-135, sy_s, height(-135, sy_s)-.075), (4.6, .405, .36), MAT_STEP_STONE)
for side in (-1,1):
    xrail = -135+side*2.34
    rail = [(xrail,y,height(xrail,y)+1.02) for y in range(652,677,2)]
    l02.tube(rail,.055,MAT_DARK_METAL,8)
    for xx,yy,zz in rail:
        block(l02,(xx,yy,zz-.55),(.10,.10,1.10),MAT_DARK_METAL)

# 3) Tall White Stone Scholar Statue on Circular Plaza (-128, 686) (video 02:23-02:25, 03:00!)
sz_st = height(-128, 686)
l02.disk((-128, 686, sz_st + 0.02), 9.5, 0.12, MAT_PLAZA_TILE, 32)
l02.disk((-128, 686, sz_st - 0.05), 9.7, 0.20, MAT_GRANITE_LIGHT, 32)
block(l02, (-128, 686, sz_st + 1.05), (2.2, 2.2, 1.8), MAT_GRANITE_LIGHT)
l02.tube([(-128, 686, sz_st + 1.95), (-128, 686, sz_st + 5.15)], [0.68, 0.56], MAT_GRANITE_LIGHT, 14)
l02.egg((-128, 686, sz_st + 5.65), (0.42, 0.42, 0.54), MAT_GRANITE_LIGHT, 14, 10)

# 4) Traditional Hexagonal Upturned-Eave Chinese Pavilion (-178, 682) (video 02:13-02:15!)
hz_pv = height(-178, 682)
l02.disk((-178, 682, hz_pv - 0.04), 4.4, 0.25, MAT_GRANITE_WARM, 6)
for hi in range(6):
    ha = hi * pi / 3
    hx_p, hy_p = -178 + 3.4 * cos(ha), 682 + 3.4 * sin(ha)
    block(l02, (hx_p, hy_p, hz_pv + 1.67), (0.26, 0.26, 3.30), MAT_WOOD_DARK)
for hi in range(6):
    def point(k,r,z):
        a=k*pi/3
        return (-178+r*cos(a),682+r*sin(a),hz_pv+z)
    ridge=[point(hi,0,4.72),point(hi,2.8,3.59),point(hi,4.3,3.38),point(hi,5.3,3.84)]
    l02.tube(ridge,.11,MAT_DARK_METAL,8)
    l02.tube([point(hi,3.4,3.15),point(hi+1,3.4,3.15)],.15,MAT_WOOD_DARK,8)
l02.disk((-178, 682, hz_pv + 3.75), 4.95, 1.35, MAT_ROOF_SLATE, 6, 0.25)
l02.egg((-178, 682, hz_pv + 4.55), (0.25, 0.25, 0.38), MAT_GOLD, 10, 6)

# 5) Iconic Blue-and-White Striped Mushroom Observation / Water Tower (-18, 704) (video 02:10, 02:16-02:17, 03:14!)
wt_x, wt_y = -18.0, 704.0
wt_z = height(wt_x, wt_y)
solid.disk((wt_x, wt_y, wt_z + 11.0), 2.4, 22.0, MAT_GRANITE_DARK, 12)
for stripe_i in range(12):
    ang_w = stripe_i * (2 * pi / 12)
    c_wt = MAT_CAR_BLUE if stripe_i % 2 == 0 else MAT_WHITE_TRIM
    wx_s, wy_s = wt_x + 1.65 * cos(ang_w), wt_y + 1.65 * sin(ang_w)
    l02.box((wx_s, wy_s, wt_z + 11.2), (0.92, 0.92, 22.4), c_wt, ang_w)
# Flared umbrella observation deck bowl & top cupola
l02.disk((wt_x, wt_y, wt_z + 23.4), 2.1, 2.6, MAT_CAR_BLUE, 28, 6.8, smooth=True)
l02.disk((wt_x, wt_y, wt_z + 25.0), 6.85, 0.65, MAT_WHITE_TRIM, 28)
l02.disk((wt_x, wt_y, wt_z + 25.8), 6.75, 0.95, MAT_DARK_METAL, 28, 6.75)
l02.disk((wt_x, wt_y, wt_z + 25.9), 2.8, 1.5, MAT_WHITE_TRIM, 16)
l02.disk((wt_x, wt_y, wt_z + 26.85), 3.2, 0.55, MAT_ROOF_SLATE, 16, 0.2)

# 6) Red-Brick Rock Specimen Display Pedestals (video 03:09-03:11) & Gabion/Strata Walls (video 02:54-02:59)
for rk_i in range(6):
    rx_p = -96 + rk_i * 6.5
    ry_p = 678 + sin(rk_i) * 1.25
    rz_p = height(rx_p, ry_p)
    block(l02, (rx_p, ry_p, rz_p + 0.52), (1.15, 1.15, 1.04), MAT_BRICK_RED)
    l02.box((rx_p, ry_p, rz_p + 1.08), (1.28, 1.28, 0.10), MAT_GRANITE_LIGHT)
    l02.egg((rx_p, ry_p, rz_p + 1.48), (0.48, 0.38, 0.36), rng.choice(['5D6268_stone', 'B6894C_stone', '8A7968_stone']), 8, 5, 0.85, (0.2, 0.1, rk_i), False)
for gb_i in range(4):
    gx_w = -72 + gb_i * 9.5
    gy_w = 708.0
    gz_w = height(gx_w, gy_w)
    block(l02, (gx_w, gy_w, gz_w + 1.25), (6.8, 0.65, 2.5), MAT_WALL_STONE)
    l02.box((gx_w, gy_w - 0.36, gz_w + 1.35), (2.4, 0.08, 1.45), MAT_DARK_METAL)

# 7) Official Map L02 Park Enhancements: Twin Circular Plazas (Pavilion & Water Tower), Symmetric Reflecting Pools & North Timber Galleries!
for pcx, pcy, prad in [(-178.0, 682.0, 7.6), (-18.0, 704.0, 8.2)]:
    pz_c = height(pcx, pcy)
    l02.disk((pcx, pcy, pz_c + 0.03), prad, 0.12, MAT_PLAZA_TILE, 28)
    l02.disk((pcx, pcy, pz_c + 0.06), prad - 0.55, 0.08, MAT_GRANITE_LIGHT, 28)
# Symmetric reflecting pools flanking L02 south entrance (clear of parkPaths!)
for wpx, wpy in [(-119.0, 650.0), (-86.0, 652.0)]:
    wpz = height(wpx, wpy)
    l02.disk((wpx, wpy, wpz + 0.06), 5.2, 0.24, MAT_GRANITE_LIGHT, 20)
    l02.disk((wpx, wpy, wpz + 0.14), 4.6, 0.14, MAT_GLASS_LIGHT, 20)
# North ridge timber viewing galleries along y=720 (off all walkable paths)
for gx_t in (-186.0, -76.0):
    gz_t = height(gx_t, 720.0)
    l02.box((gx_t, 720.0, gz_t + 3.05), (26.0, 2.6, 0.22), MAT_WOOD_DARK)
    for k_p in range(-3, 4):
        l02.box((gx_t + k_p * 4.0, 720.0, gz_t + 1.5), (0.24, 0.24, 3.0), MAT_WOOD_DARK)

place(
    l02, 'L02', '校园景观', [-125, 685, round(sz_st + 6.8, 2)],
    '校区中北部核心园林景观区。含“地质文化园”白砖红字下沉入口、“抱芝不曲”木牌坊、人物白石雕像、古建六角凉亭、红砖矿石标本台、石笼岩层景墙及东侧蓝白伞形水塔。台地高差 [参考估算]，细部位置 [待核实]。',
    {'outline': records['L02']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# S02 西操场 (North Athletic Field / Plaza north of R04 双创中心, video 03:20-03:22!)
s02 = Batch()
# Stone-faced east bank in 4 m bays. Rail and its blocker follow the same
# crest. Descend on the west lane past R04 or around the north return.
for ya in range(780, 1024, 4):
    yb = ya + 4
    for xa in (12,16):
        xb = xa+4
        corners = [(xa,ya),(xb,ya),(xb,yb),(xa,yb)]
        s02.push([(x,y,height(x,y)+.065) for x,y in corners],
                 [(0,1,3),(1,2,3)], '958D81_stone' if (ya//4)%2 else '928A7E_stone')
    za,zb = height(20,ya),height(20,yb)
    s02.box((20,ya,za+.6),(.14,.14,1.28), MAT_DARK_METAL)
    for dz in (.45,1.15):
        s02.tube([(20,ya,za+dz),(20,yb,zb+dz)],.055,MAT_DARK_METAL,6)
    solid.box((20,ya+2,(za+zb)/2+.5),(.18,4.02,1.4), MAT_DARK_METAL)
s02_cx, s02_cy = -45.5, 871.0
s02_z = height(s02_cx, s02_cy) + 0.06
s02.prism(records['S02']['poly'][:-1], s02_z - 0.5, s02_z, MAT_PAVER_PATH)
# Stepped south embankment stairs facing R04 双创中心 (seen in video 03:22!)
for st_s in range(6):
    s02.box((s02_cx, 801.0 - st_s * 1.1, s02_z + 0.15 - st_s * 0.12), (88.0, 1.2, 0.28), MAT_GRANITE_DARK)
# S02 | Both banks are stands. The five tensile bays repeat the S01 motif.
# Bay widths, seat pattern, gate positions and riser counts are illustrative.
def north_field():
    cx,cy,z=s02_cx,873.,s02_z
    def ring(r):
        return [(cx+r*cos(a), cy+side*29+r*sin(a))
                for side,start in [(1,0),(-1,pi)]
                for a in [start+pi*j/44 for j in range(45)]]
    def ribbon(outer,inner,h,col):
        n=len(outer)
        s02.push([(x,y,z+h) for x,y in outer+inner],
            [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],col)
    ribbon(ring(40),ring(32.6),.046,MAT_TRACK_RED)
    for i in range(7):
        r=32.7+1.19*i
        ribbon(ring(r+.112),ring(r),.069,MAT_MARK_WHITE)
    s02.prism(ring(32.65),z+.006,z+.043,MAT_TURF_DARK)
    for i in range(-5,6,2):
        s02.box((cx,cy+i*8,z+.048),(48,7.94,.01),MAT_TURF_LIGHT)
    def mark(x,y,w,d):
        s02.box((cx+x,cy+y,z+.075),(w,d,.025),MAT_MARK_WHITE)
    mark(0,0,48,.13)
    for side in (-1,1):
        mark(24*side,0,.135,88)
        mark(0,44*side,48,.14)
        mark(0,31*side,29,.145)
        mark(0,39*side,14,.145)
        mark(side*36.3,27,7.21,.15)
        for k in (-1,1):
            mark(k*14.5,side*37.5,.14,13)
            mark(k*7,side*41.5,.14,5)
            s02.box((cx+k*3.6,cy+44*side,z+1.26),(.12,.12,2.42),MAT_WHITE_TRIM)
        s02.box((cx,cy+44*side,z+2.47),(7.31,.13,.13),MAT_WHITE_TRIM)
    circle=lambda r:[(cx+r*cos(i*pi/26),cy+r*sin(i*pi/26)) for i in range(52)]
    ribbon(circle(7.3),circle(7.16),.073,MAT_MARK_WHITE)
    for side in (-1,1):
        east=side>0
        front=cx+side*42.8
        bays=([(812,840),(844,901),(905,933)] if east else
              [(812,839),(845,867),(873,900),(904,933)])
        for lo,hi in bays:
            vip=east and lo==844
            rows=12 if east else 10
            run,rise=1.08,.365
            width=hi-lo
            mid=(hi+lo)/2
            rear=front+side*rows*run
            cap=z+rows*rise
            # A continuous walking slope below the treads and open gaps between bays.
            ground.push([(front,lo,z),(rear,lo,cap),(rear,hi,cap),(front,hi,z)],
                        [(0,1,2),(0,2,3)],'888888')
            for y in (lo,hi):
                # Solid cheek walls prevent slipping sideways beneath the sloped seating.
                solid.loft([[(x,y-.12,z-.28),(x,y+.12,z-.28),(x,y+.12,t+.56),(x,y-.12,t+.56)]
                         for x,t in [(front,z),(rear,cap)]],MAT_GRANITE_DARK)
                s02.tube([(front,y,z+.82),(rear,y,cap+.82)],.055,MAT_MULLION,6)
            for row in range(rows):
                d=(row+0.5)*run
                x=front+side*d
                top=z+(row+1)*rise
                s02.box((x,mid,(z+top)/2-.1),(run,width,top-z+.2),MAT_GRANITE_MID)
                for y in (lo,hi):
                    s02.box((x,y,top+.12),(run,.28,.43),MAT_GRANITE_LIGHT)
                    if row%2==0:
                        s02.box((x,y,top+.32),(.08,.08,.75),MAT_MULLION)
                tint=(('A6353B_redwall' if row%4 else 'D7A84C_lacquer') if vip else
                      ['22689A_lacquer','308596_lacquer','56B4BE_lacquer','C1DDE2_stucco'][row//3])
                sections=4 if vip else 2
                for j in range(sections):
                    y=lo+(j+.5)*width/sections
                    span=width/sections-1.8
                    s02.box((x+.18*side,y,top+.082),(.54,span,.16),tint)
                    s02.box((x+.4*side,y,top+.235),(.105,span,.295),tint)
                for j in range(sections+1):
                    y=lo+.58+j*(width-1.16)/sections
                    s02.box((x-.29*side,y,top+.008),(.13,1.03,.018),MAT_MARK_YELLOW)
            for target in (s02,solid):
                target.box((rear,mid,(z+cap)/2+.31),(.28,width,cap-z+1.14),MAT_GRANITE_WARM)
            s02.box((rear,mid,cap+.94),(.14,width,.08),MAT_MULLION)
            for y in range(lo,hi,2):
                s02.box((rear,y,cap+.61),(.07,.07,.69),MAT_MULLION)
            if vip:
                for k in range(-2,3):
                    y=mid+k*11.2
                    peak=(front+6.3,y,z+12.3)
                    # Fabric sails span the entire podium. Scalloped eaves dip between ribs.
                    edge=[]
                    for j in range(32):
                        a=j*pi/16
                        edge.append((front+6.2+7.32*signed(cos(a),.48),y+5.6*signed(sin(a),.48),z+8.7-.52*cos(4*a)))
                    s02.push([peak]+edge,[(0,j+1,(j+1)%32+1) for j in range(32)],MAT_WHITE_TRIM,True)
                    s02.tube([edge[-1]]+edge,.085,MAT_GRANITE_LIGHT,6)
                    for j in (4,12,20,28):
                        s02.tube([edge[j],peak],.065,MAT_GRANITE_LIGHT,6)
                    s02.tube([(rear,y,cap),(rear,y,z+8.1),peak],.145,MAT_MULLION,8)
                    s02.tube([peak,(peak[0],y,z+13.35)],.06,MAT_MULLION,6)
                    solid.box((front+6.2,y,z+8.49),(14.4,11.21,.36),MAT_GRANITE_DARK)
                for by in (mid-14,mid-7,mid,mid+7,mid+14):
                    s02.tube([(front-1.05,by,z+8.06),(front+3.5,by,z+9.75)],.09,MAT_MULLION,6)
                s02.box((front-1.1,mid,z+8.01),(.24,31,1.26),MAT_LACQUER_RED)
                s02.text('山 西 工 程 技 术 学 院',front-1.27,mid,z+8.03,14,MAT_WHITE_TRIM,-1,.03,front_font,-pi/2)
north_field()

place(
    s02, 'S02', '体育运动', [-45, 870, round(s02_z + 2.5, 2)],
    '双创中心以北，用户确认北操场与地图西操场为同一场地。东西两侧为阶梯看台，东侧主席台采用与东操场相近的五峰篷顶。场地及西侧比东侧低约 20 米 [参考估算]，排数与出入口 [待核实]。',
    {'name':'北操场（西操场）','arrival':[-38.,856.,1.136],'access':[dict(id='S02-W',label='西看台',arrival=[-74.,881.,-1.45]),dict(id='S02-E',label='主席台',arrival=[-23.,871.,1.48])],'note':'北操场为用户确认称呼，西操场为档案地图名。','outline': records['S02']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# S04 西篮球场 (+ Outdoor Ping-Pong Tables seen in video 03:39-03:41!)
s04 = Batch()
s04_z = height(-315, 705) + 0.05
s04.prism(records['S04']['poly'][:-1], s04_z - 0.5, s04_z, MAT_PAVER_PATH)
for bx_c, by_c in [(-318, 678), (-296, 678), (-324, 738)]:
    build_basketball_court(s04, bx_c, by_c, 0.0)
# Row of outdoor blue table-tennis tables (video 03:39-03:41!)
for pp_i in range(6):
    px_t, py_t = -316 + (pp_i % 3) * 5.2, 706 + (pp_i // 3) * 6.0
    pz_t = height(px_t, py_t) + 0.06
    s04.box((px_t, py_t, pz_t + 0.76), (1.55, 2.74, 0.08), MAT_CAR_BLUE)
    s04.box((px_t, py_t, pz_t + 0.88), (1.62, 0.04, 0.16), MAT_WHITE_TRIM)
    for lx_t in (-0.6, 0.6):
        for ly_t in (-1.0, 1.0):
            s04.box((px_t + lx_t, py_t + ly_t, pz_t + 0.38), (0.10, 0.10, 0.74), MAT_DARK_METAL)
place(
    s04, 'S04', '体育运动', [-315, 710, round(s04_z + 2.5, 2)],
    '地质文化园西侧室外红绿塑胶篮球场群与室外乒乓球活动区。当前片数与场线 [待核实]。',
    {'outline': records['S04']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# S05 北篮球场 (with perimeter dark-green fence posts & court floodlights)
s05 = Batch()
s05_z = height(55, 905) + 0.05
s05.prism(records['S05']['poly'][:-1], s05_z - 0.4, s05_z, MAT_PAVER_PATH)
build_basketball_court(s05, 56.0, 888.0, pi * 0.5)
build_basketball_court(s05, 56.0, 920.0, pi * 0.5)
for fx_5 in (38.0, 74.0):
    for fy_5 in range(872, 940, 8):
        s05.box((fx_5, fy_5, s05_z + 1.85), (0.12, 0.12, 3.7), '265838_metal')
for lx_5 in (38.0, 74.0):
    for ly_5 in (888.0, 920.0):
        s05.tube([(lx_5, ly_5, s05_z), (lx_5, ly_5, s05_z + 9.5)], 0.12, MAT_DARK_METAL, 8)
        s05.box((lx_5, ly_5, s05_z + 9.6), (0.65, 1.4, 0.35), MAT_LAMP_GLOW)
place(
    s05, 'S05', '体育运动', [55, 905, round(s05_z + 2.5, 2)],
    '西操场以东、北部崇德公寓区以西的室外标准篮球场群。片数及现状 [待核实]。',
    {'outline': records['S05']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# S06 网球场 (Video 01:13-01:15, 03:43: Blue-and-Green Acrylic Double Courts + Tall Green Mesh Fencing!)
s06 = Batch()
s06_z = height(41, 640) + 0.05
s06.prism(records['S06']['poly'][:-1], s06_z - 0.4, s06_z, MAT_COURT_GREEN)
for tx_off in (31.5, 49.5):
    s06.box((tx_off, 640.5, s06_z + 0.04), (11.0, 23.8, 0.05), MAT_COURT_BLUE, -0.04)
    s06.box((tx_off, 640.5, s06_z + 0.55), (11.6, 0.08, 1.02), MAT_WHITE_TRIM, -0.04)
for fx_p in (22.8, 59.5):
    for fy_p in range(624, 658, 6):
        s06.box((fx_p, fy_p, s06_z + 1.8), (0.10, 0.10, 3.6), '265838_metal')
place(
    s06, 'S06', '体育运动', [40, 640, round(s06_z + 2.5, 2)],
    '体育馆北侧、地质文化园东侧蓝绿双色塑胶网球场，外设墨绿高围网。球种与片数 [待核实]。',
    {'outline': records['S06']['poly'][:-1], 'outlineKind': 'osm_land'},
)

# R03 玫瑰科技园 / 劳动教育实践基地一带 (Video 03:54-04:08!)
r03 = Batch()
r03_z = height(275, 360)
# Low white-walled experimental workshop & red-white lab hall + "劳动教育实践基地" monument sign (video 03:59-04:07!)
r03_lab_poly = [(248, 355), (288, 342), (294, 358), (254, 371)]
build_detailed_polygon_building(r03, 'R03', r03_lab_poly, 3, MAT_RED_WALL, 'siqi', '')
r03_row_poly = [(262, 386), (312, 374), (315, 385), (265, 397)]
build_detailed_polygon_building(r03, 'R03', r03_row_poly, 1, MAT_WHITE_TRIM, 'apart', '')
# "劳动教育实践基地" 3D white letters on blue pedestal (video 03:59!)
mz_r03 = height(238, 346)
block(r03, (238, 346, mz_r03 + 0.42), (9.6, 1.1, 0.84), MAT_CAR_BLUE, -0.32)
r03.text('劳动教育实践基地', 238 - 0.2, 346 - 0.6, mz_r03 + 1.38, 8.2, MAT_WHITE_TRIM, -1, 0.04, font, -0.32)
place(
    r03, 'R03', '教学科研', [280, 365, round(r03_z + 12.0, 2)],
    '东门引道以北、教学区东侧的玫瑰科技园与劳动教育实践用地范围。园内各独立实验楼名与边界 [待核实]。',
    {'outline': records['R03']['poly'][:-1], 'outlineKind': 'osm_land'},
)


# ---------------------------------------------------------------------------
# 4) Located Student Dormitories (CD01-CD13 崇德公寓, SN01-SN04 尚能公寓),
# Dining Halls (F01, F03, F04, F05 + 2F H08 小二楼) & Service Strip (H01, H02)
# Explicitly tagged outlineKind='illustrative_poi' so POI provenance stays 100% transparent!
# ---------------------------------------------------------------------------
def rect_poly(cx_r, cy_r, w_r, d_r, az_r=0.0):
    ca, sa = cos(az_r), sin(az_r)
    hw, hd = w_r * 0.5, d_r * 0.5
    return [(round(cx_r + lx * ca - ly * sa, 2), round(cy_r + lx * sa + ly * ca, 2)) for lx, ly in [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]]


# Chongde Student Dormitories 1-13 (North Living Zone, white/grey flat roofs confirmed by user, 6F illustrative)
cd_specs = [
    ('CD01', 54, 762, 34, 13.5, '崇德1号'),
    ('CD02', 116, 774, 38, 13.5, '崇德2号'),
    ('CD03', 168, 758, 36, 13.5, '崇德3号'),
    ('CD04', 168, 796, 36, 13.5, '崇德4号'),
    ('CD05', 168, 834, 36, 13.5, '崇德5号'),
    ('CD06', 162, 884, 38, 13.5, '崇德6号'),
    ('CD07', 162, 922, 38, 13.5, '崇德7号'),
    ('CD08', 110, 884, 36, 13.5, '崇德8号'),
    ('CD09', 110, 922, 36, 13.5, '崇德9号'),
    ('CD10', 141, 975, 96, 15.2, '崇德10号'),
    ('CD11', 230, 882, 34, 13.5, '崇德11号'),
    ('CD12', 230, 920, 34, 13.5, '崇德12号'),
    ('CD13', 230, 972, 34, 13.5, '崇德13号'),
]
for cid, dx_c, dy_c, dw, dd, lbl in cd_specs:
    db = Batch()
    if cid == 'CD10':
        # True south-opening C-shaped (∏-shaped) 6-story building: Left Wing = 崇德10A, Right Wing = 崇德10B!
        c_poly = [
            (92.0, 947.0), (114.0, 947.0), (114.0, 973.5), (168.0, 973.5),
            (168.0, 947.0), (190.0, 947.0), (190.0, 988.0), (92.0, 988.0),
        ]
        base_d, top_d = build_detailed_polygon_building(db, cid, c_poly, 6, 'DEE1E0_stucco', 'dorm_north')
        # Clean convex 3-box roof membrane for C-shaped CD10 (zero concave triangulation seam!)
        db.box((103.0, 967.5, top_d + 0.51), (21.6, 40.6, 0.10), '9FA6A9_membrane')
        db.box((179.0, 967.5, top_d + 0.51), (21.6, 40.6, 0.10), '9FA6A9_membrane')
        db.box((141.0, 980.75, top_d + 0.51), (55.0, 14.1, 0.10), '9FA6A9_membrane')
        landmarks.wing(db, 103.0, 947.0, base_d, top_d, '崇德10A', font, inner_x=114.0, inner_dir=1)
        landmarks.wing(db, 179.0, 947.0, base_d, top_d, '崇德10B', font, inner_x=168.0, inner_dir=-1)
        wing_a_poly = [(92.0, 947.0), (114.0, 947.0), (114.0, 973.5), (141.0, 973.5), (141.0, 988.0), (92.0, 988.0)]
        wing_b_poly = [(141.0, 973.5), (168.0, 973.5), (168.0, 947.0), (190.0, 947.0), (190.0, 988.0), (141.0, 988.0)]
        wings = [
            dict(id='CD10A', label='崇德10A', outline=wing_a_poly, arrival=[103.0, 940.5, 0.0]),
            dict(id='CD10B', label='崇德10B', outline=wing_b_poly, arrival=[179.0, 940.5, 0.0]),
        ]
        place(
            db, cid, '居住区', [141, 975, round(top_d + 1.3, 2)],
            '朝南开口的 C 字型（∏ 型）六层学生公寓，从正面看左翼为崇德10A、右翼为崇德10B，两翼经北侧主楼连通并围合南向庭院。两个入口共用 CD10 档案，白灰平顶沿用组团特征，层高与门位细部 [参考估算]。',
            dict(
                outline=c_poly, parts=wings, name='崇德公寓10号楼 · 10A / 10B',
                where='崇德10A、崇德10B（C字型楼 · 左 A 右 B）',
                outlineKind='illustrative_poi', visualHeightEstimate=round(top_d - base_d, 2),
                heightStatus='[参考估算]', measuredHeight=None,
            ),
        )
        continue
    dpoly = rect_poly(dx_c, dy_c, dw, dd, -0.025)
    base_d, top_d = build_detailed_polygon_building(db, cid, dpoly, 6, 'E2E5E4_stucco', 'dorm_north', lbl)
    place(
        db, cid, '居住区', [dx_c, dy_c, round(top_d + 1.3, 2)],
        f'东操场以北崇德学生公寓区 {records[cid]["name"]}（组团白灰墙、平屋顶已确认。逐栋轮廓、窗型、基座和门牌 [待核实]，模型六层 [参考估算]）。',
        {'outline': dpoly, 'outlineKind': 'illustrative_poi', 'visualHeightEstimate': round(top_d - base_d, 2), 'heightStatus': '[参考估算]', 'measuredHeight': None},
    )

# Shangneng Student Dormitories 1-4 (Mid-West Living Zone, 6F ivory-white coral-striped dorms with fire-escape stairs, video 02:47, 03:30!)
sn_specs = [
    ('SN01', -162, 524, 42, 14.0, '尚能1号'),
    ('SN02', -174, 562, 42, 14.0, '尚能2号'),
    ('SN03', -188, 598, 42, 14.0, '尚能3号'),
    ('SN04', -72, 592, 38, 14.0, '尚能4号'),
]
for sid, dx_c, dy_c, dw, dd, lbl in sn_specs:
    db = Batch()
    dpoly = rect_poly(dx_c, dy_c, dw, dd, -0.03)
    base_d, top_d = build_detailed_polygon_building(db, sid, dpoly, 6, 'F0F0EC_stucco', 'shangneng', lbl)
    place(
        db, sid, '居住区', [dx_c, dy_c, round(top_d + 1.3, 2)],
        f'中西生活区 {records[sid]["name"]}（组团白墙、红色细腰线和室外钢梯已确认。屋顶、钢梯朝向和门牌 [待核实]，模型六层 [参考估算]）。',
        {'outline': dpoly, 'outlineKind': 'illustrative_poi', 'visualHeightEstimate': round(top_d - base_d, 2), 'heightStatus': '[参考估算]', 'measuredHeight': None},
    )

# Dining Halls: F01 学聚苑餐厅, F03 梦清苑餐厅, F04 梦华苑餐厅, F05 学汇苑餐厅 (2F = H08 小二楼!)
f01=Batch()
f01_outline,f01_base,f01_top=frontages.dining(f01,solid,ground,height,front_font)
place(f01,'F01','食堂餐饮',[117.5,824,round(f01_top+1.3,2)],
      '学聚苑主楼四层，侧面另有一层餐厅。沿蓝色拱棚扶梯向前走，从四层连廊左转到餐厅。灰白外墙、雨棚及门前坡道参考实拍，朝向和尺寸 [待核实]。',
      dict(outline=f01_outline,outlineKind='illustrative_poi',visualHeightEstimate=round(f01_top-f01_base,2),
           heightStatus='[参考估算]',measuredHeight=None,floor='主楼四层，侧餐厅一层',
           note='用户确认层数、外扶梯与侧餐厅。采购资料中综合楼约 9866 ㎡，模型分配面积 [参考估算]。与学致苑关系 [待核实]。',
           access=[dict(id='F01-LIFT',label='扶梯口',arrival=[147.2,796.7,0.]),dict(id='F01-SIDE',label='侧餐厅',arrival=[107.6,783.8,0.])]))
canteen_specs = [

    ('F03', -158, 485, 30, 52, 2, '梦清苑餐厅', '两层长楼，向北延至尚能 1 号公寓前。楼间距与餐厅轮廓 [参考估算]，立面和门位 [待核实]。'),
    ('F04', -78, 452, 30, 18, 3, '梦华苑餐厅', '中西生活区餐饮建筑（地图曾标后山综合楼一层，当前所在楼体边界与总层数 [待核实]）。'),
    ('F05', -72, 546, 48, 41, 3, '学汇苑餐厅', '主入口朝西，面向生活区南北道路。二层为“小二楼”（H08，共用本楼）。外廓 [参考估算]，总层数 [待核实]。'),
]
# Wider forecourt and a side walk follow the long hall rather than cutting through it.
stripe(-170,442,-146,442,-6.2,17.4,.07,MAT_PAVER_PATH)
stripe(-138,445,-136.5,513,-2.35,2.35,.071,MAT_PAVER_PATH)
stripe(-106,546,-96,546,-8.1,8.1,.078,MAT_PAVER_PATH)
f05_top = 34.0
for fid, fx_c, fy_c, fw, fd, flv, flbl, finfo in canteen_specs:
    fb = Batch()
    fpoly = rect_poly(fx_c, fy_c, fw, fd, 0 if fid=='F05' else -.025)
    access={}
    if fid=='F03':
        access=dict(floor='两层',arrival=[-158.7,445,0.],note='用户确认两层及向尚能 1 号公寓延伸。模型长 52 米 [参考估算]。')
    if fid=='F05':
        access=dict(arrival=[-111.5,546,pi/2],note='用户确认西门及二层小二楼。建筑占地与层高 [参考估算]。')
    base_f, top_f = build_detailed_polygon_building(fb, fid, fpoly, flv, MAT_YELLOW_CANTEEN, 'canteen', flbl)
    if fid == 'F05':
        f05_top = top_f
    place(
        fb, fid, '食堂餐饮', [fx_c, fy_c, round(top_f + 1.3, 2)], finfo,
        {'outline': fpoly, 'outlineKind': 'illustrative_poi', 'visualHeightEstimate': round(top_f - base_f, 2), **access, 'heightStatus': '[参考估算]', 'measuredHeight': None},
    )

# The storefronts share the lower street. Shop divisions remain illustrative.
for hid,cx,hw,description in [
    ('H01',24.,18.,'体育馆前台阶下方的服务街，白色墙板、蓝色檐口和侧墙宣传栏参考实拍。医务室门位及其与相邻店面的分界 [待核实]。'),
    ('H02',-18.,22.,'体育馆前服务街的快递点。沿下层街道向东可到台阶和医务室。分拣柜与店面布局 [参考估算]，准确门位 [待核实]。'),
]:
    hb=Batch()
    base_h,top_h=frontages.service(hb,solid,ground,height,front_font,hid,cx,hw)
    place(hb,hid,'后勤配套',[cx,478.,round(top_h+1.2,2)],description,
          dict(outline=rect_poly(cx,478.,hw,10.5),outlineKind='illustrative_poi',
               visualHeightEstimate=round(top_h-base_h,2),heightStatus='[参考估算]',measuredHeight=None,
               arrival=[cx,468.84 if hid=='H01' else 467.25,0.],where='体育馆前下层服务街',
               access=[dict(id=hid+'-STAIR',label='馆前台阶',arrival=[39.33,467.55,0.])]))

# ---------------------------------------------------------------------------
# 5) Register Co-Located / Overlapping Candidates & Pending-Location Archive
# Records (NO duplicate 3D buildings created — 100% archive-compliant!)
# ---------------------------------------------------------------------------
# H08 小二楼 (User-confirmed 2F of F05 学汇苑餐厅)
place(
    None, 'H08', '食堂餐饮', [-72, 546, round(f05_top - 3.5, 2)],
    '用户确认位于 F05 学汇苑餐厅二层，共用学汇苑楼体与导览落点，不重复创建独立建筑。二层入口细部 [待核实]。',
    {'parentAssetId':'F05','outlineKind':'indoor','arrival':[-111.5,546,pi/2]},
)

# The v0.3 point remains in the source archive. User correction overrides the overlap hypothesis.
place(None, 'H16', '体育运动', [3.5,535.3,round(height(3.5,535.3)+3.8,2)],
      '游泳馆位于体育馆一层，与 B04 共用楼体。传送至馆前导视点。门面和标牌为导览示意，泳池及室内动线 [待核实]。',
      {'parentAssetId':'B04','outlineKind':'indoor','floor':'一层','where':'B04 体育馆一层',
       'note':'用户已确认楼栋和楼层，具体入口方向与标牌样式 [待核实]。','arrival':[3.5,523.4,0.04]})

# Overlapping / Adjacent POI candidates (zero duplicate buildings!)
overlap_links = [
    ('H09', 'F01', [100, 815], '后勤配套', '北部生活区健身羽乒活动点参考位置，邻近学聚苑餐厅，是否与其他建筑同址 [待核实]，暂不单建楼体。'),
    ('H10', 'B03', [-130, 365], '图书与学习', '参考点落在 B03 图书馆轮廓内 [参考估算]，分馆/分翼关系 [待核实]，不重复计栋。'),
    ('H11', 'B07', [-40, 485], '实验实训', '思源楼北侧实验实训中心参考点位，可能与既有建筑同址 [待核实]，暂不单建楼体。'),
    ('H12', 'B07', [0, 435], '实验实训', '参考点落在 B07 思源楼轮廓内 [参考估算]，同址或楼内实验室关系 [待核实]，不重复计栋。'),
    ('H13', 'B06', [75, 360], '实验实训', '参考点落在 B06 思辨楼轮廓内 [参考估算]，楼名对应关系 [待核实]，不重复计栋。'),
    ('H14', 'B02', [75, 170], '教学区', '参考点落在 B02 勤学楼轮廓内 [参考估算]，新旧教学楼编号关系 [待核实]，不重复计栋。'),
    ('S07', 'S01', [118, 518], '体育运动', '东操场南侧两片室外篮球场。已设置铁丝网与立柱，两片球场的南北长边中间均留有入口。围栏高度、朝向与边界 [待核实]。'),
]
for oid, host_id, opt, ozone, oinfo in overlap_links:
    oz_pt = height(opt[0], opt[1])
    place(None, oid, ozone, [opt[0], opt[1], round(oz_pt + 4.0, 2)], oinfo, {'compareWith': host_id, 'outlineKind': 'overlap_candidate', **({'arrival':[86.3,524,1.94]} if oid=='S07' else {})})

# 10 Unlocated (pt=null) Archive Items — included in directory metadata with unlocated=True, zero fake coordinates!
for gap_id, gzone, gcompare in [
    ('F02', '食堂餐饮', 'F01'),
    ('F06', '食堂餐饮', ''),
    ('L04', '校园景观', ''),
    ('R04A', '教学科研', 'R04'),
    ('CD15', '居住区', 'CD13'),
    ('CD16', '居住区', 'CD13'),
    ('SN05', '居住区', 'SN04'),
    ('SN06', '居住区', 'SN04'),
    ('SN07', '居住区', 'SN04'),
    ('SN08', '居住区', 'SN04'),
]:
    place(
        None, gap_id, gzone, [0, 0, 0],
        records[gap_id]['note'] + '（当前缺少实测坐标，保留在全校档案名录中，未在三维场景内编造独立楼体）。',
        {'unlocated': True, 'compareWith': gcompare, 'outlineKind': 'unlocated'},
    )

print('TOTAL ARCHIVE PLACES REGISTERED:', len(places))


# ---------------------------------------------------------------------------
# Full-Campus Botanical Planting (Avenue Whitewashed Trees, Willows, Cherry
# Blossoms, Conifers & Shrubs across South, Central, West, East & North Zones)
# ---------------------------------------------------------------------------
plants = []
lamps = []
occupied_boxes = []
for p_item in places:
    if 'outline' in p_item and p_item.get('outlineKind') not in ('osm_land',):
        if p_item.get('parts'):
            occupied_boxes.extend([(89, 117, 944, 991), (165, 193, 944, 991), (89, 193, 971, 991)])
            continue
        poly_o = p_item['outline']
        occupied_boxes.append((min(q[0] for q in poly_o) - 3.5, max(q[0] for q in poly_o) + 3.5, min(q[1] for q in poly_o) - 3.5, max(q[1] for q in poly_o) + 3.5))


def hits_building(x, y):
    # Also keep sports pitches clear of random trees!
    if 80 < x < 226 and 496 < y < 730:
        return True
    if -104 < x < 14 and 796 < y < 947:
        return True
    if -350 < x < -280 and 656 < y < 766:
        return True
    if 20 < x < 62 and 620 < y < 660:
        return True
    if 36 < x < 77 and 868 < y < 941:
        return True
    return any(x0 < x < x1 and y0 < y < y1 for x0, x1, y0, y1 in occupied_boxes)


def path_clearance(x,y):
    for gp in garden_paths[6:]:
        for (a,b),(c,d) in zip(gp,gp[1:]):
            dx,dy=c-a,d-b
            t=max(0,min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
            if math.hypot(x-a-t*dx,y-b-t*dy)<2.15:
                return False
    return not (abs(x+135)<4 and 645<y<680 or math.hypot(x+178,y-682)<7
                or math.hypot(x+128,y-686)<12 or math.hypot(x+18,y-704)<6)

def plant(x, y, kind, size, *, curated=False):
    if (-182<x<-136 and 441<y<516 or -118<x<-44 and 519<y<571 or -110<x<20 and 790<y<948):
        rng.random()
        return
    if not curated and (-47 < x < 73 and 457 < y < 530 or 136 < x < 151 and 781 < y < 855):
        rng.random()
        return
    if not curated and ((84<x<146 and 782<y<853) or (89<x<193 and 944<y<991) or (83<x<164 and 497<y<528) or (-114<x<-90 and 613<y<648) or (-2<x<38 and 508<y<537) or (
        -253<x<0 and 638<y<734 and not path_clearance(x,y)
    ) or (
        # Keep official map plazas, B06 promenade, Small Ring Rotunda (126, 307), SW Circle (46.5, 306), Chaoyang/Boxue Plazas & Parking Lots clear!
        (14<x<96 and 28<y<108) or (41<x<147 and 152<y<198) or (77<x<98 and 270<y<410)
        or (41<x<133 and 343<y<374) or (-25<x<191 and 399<y<426) or (37<x<73 and 806<y<860)
        or math.hypot(x - 126.0, y - 307.0) < 13.5 or math.hypot(x - 46.5, y - 306.0) < 8.5
    )):
        rng.random()
        return
    # Keep trunks and their matching collision disks out of the north access
    # lane and its armoured bank. Preserve the seeded stream elsewhere.
    if 736 < y < 954 and 12 < x < 27 + .0185*(y-741) + 5.4:
        rng.random()
        return
    h = height(x, y)
    plants.append([round(x, 2), round(y, 2), round(h, 3), kind, round(size, 2), round(rng.random() * 6.28, 2)])
    if kind < 4:
        solid.disk((x, y, h + size * 0.24), 0.037 * size, 0.51 * size, MAT_GRANITE_DARK, 7)


# 1) South & Central Main Avenue planting + streetlights
for s in [-1, 1]:
    for y in range(24, 490, 10):
        if any(abs(y - t) < 9 for t in (27, 151, 270, 315, 415)):
            continue
        xc = y * 0.039 - 3.3 if y < 270 else ((y - 300) * 0.052 if y < 415 else 5.1)
        x = xc + s * (11.6 + rng.uniform(-0.45, 0.45))
        if not hits_building(x, y):
            plant(x, y, 0 if y % 20 == 4 else rng.choice((0, 0, 1, 2)), rng.uniform(7.2, 10.2))
            for j in range(3):
                plant(x + s * rng.uniform(-0.4, 0.8), y - 2.5 + 2.4 * j, 4 if j % 2 == 0 else 5, rng.uniform(1.1, 1.7))
        if y % 20 == 4 and abs(y - 270) > 30:
            lx = xc + s * 7.25
            h = height(lx, y)
            lamps.append((lx, y, h))
            solid.disk((lx, y, h + 2.9), 0.1, 5.8, MAT_GRANITE_DARK, 7)

    for i in range(6):
        plant(-3.4 + s * (18 + i * 2.55), 4.4, rng.choice((3, 2, 0)), rng.uniform(6.5, 10.2))
    for j in range(13):
        plant(-3.4 + s * (15 + j), -1.28, 4, rng.uniform(1.2, 1.9))
        plant(-3.4 + s * (15 + j), -2.22, 5, 0.85)
    for i in range(22):
        plant(-3.4 + s * rng.uniform(22, 46), rng.uniform(-23, 32), rng.choice((3, 1, 2, 0)), rng.uniform(5.5, 11.2))
    for x in range(-93, 390, 14):
        if abs(x) < 18:
            continue
        y = 270 - x * 0.045 + s * 9.8 if x < 160 else 274 + s * 9.2
        if not hits_building(x, y):
            plant(x, y, rng.choice((0, 1, 2, 3)), rng.uniform(6.4, 9.4))
        if x % 28 == 0 and x > 20:
            lh = height(x, y - s * 2.2)
            lamps.append((x, y - s * 2.2, lh))
    for x in range(-137, -72, 10):
        if abs(x + 106) < 19:
            continue
        plant(x, 314 + s * 15, 3 if abs(x + 106) < 35 else 2, rng.uniform(6.5, 10.2))

# North Campus Avenues, L02 Geological Culture Park Hilltop Cypresses & Blossoms (video 02:11-02:36!), and Dormitory Courtyards (video 03:30-03:37!)
for s in (-1, 1):
    for ny in range(515, 995, 18):
        for rx_road in (-112, 81, 204):
            tx = rx_road + s * 7.8
            if not hits_building(tx, ny):
                plant(tx, ny, rng.choice((0, 1, 2)), rng.uniform(6.8, 9.6))
            if ny % 36 == 11 and s == 1 and not (-114<tx<-90 and 613<ny<648):
                lamps.append((rx_road + 6.0, ny, height(rx_road + 6.0, ny)))

# L02 Geological Culture Park signature conical cypresses (塔柏) & blooming cherry/peach groves (video 02:12, 02:28, 03:13!)
for px_g in range(-235, -15, 15):
    for py_g in range(646, 724, 16):
        if abs(px_g + 128) < 14 and abs(py_g - 686) < 14:
            continue
        if abs(px_g + 102) < 14 and py_g < 655:
            continue
        jx = px_g + rng.uniform(-4.5, 4.5)
        jy = py_g + rng.uniform(-4.5, 4.5)
        sp_g = 3 if (px_g + py_g) % 2 == 0 else rng.choice((2, 2, 1))
        size_g = rng.uniform(5.8,9.6)
        if not path_clearance(jx,jy):
            rng.random()  # preserve seeded planting outside L02
            continue
        plant(jx, jy, sp_g, size_g)
        if (px_g * py_g) % 5 == 0 and path_clearance(jx+2.2,jy):
            lamps.append((jx + 2.2, jy, height(jx + 2.2, jy)))

# Blooming sakura & willow courtyards between Chongde & Shangneng dormitories (video 03:29-03:37!)
for cy_d in (780, 850, 903, 950):
    for cx_d in range(52, 242, 24):
        if not hits_building(cx_d, cy_d):
            plant(cx_d, cy_d, rng.choice((2, 2, 1, 0)), rng.uniform(6.2, 8.8))
for cy_s in (543, 580):
    for cx_s in range(-205, -125, 20):
        if not hits_building(cx_s, cy_s):
            plant(cx_s, cy_s, rng.choice((2, 1, 3)), rng.uniform(6.0, 8.6))

# Gate hedges, Oval median & L01 roundabout flower ring
for j in range(23):
    plant(-10.2 + j * 0.623, -1.47, 4, 1.05)
    plant(-10.2 + j * 0.623, -2.05, 5, 0.82)
for py in (22.5, 27.0, 31.5):
    plant(-4.2, py, 3, 5.6)
for ang_i in range(18):
    aa = 2 * pi * ang_i / 18
    plant(-4.2 + 1.45 * cos(aa), 27.0 + 6.2 * sin(aa), 5 if ang_i % 2 else 4, 0.92)
for i in range(64):
    a = i / 64 * 2 * pi
    plant(8.7 * cos(a), 270 + 8.7 * sin(a), 5 if i % 2 == 0 else 4, 1.18)

# Official Map B06 思辨楼 & Teaching District Formal Groves (strictly matching z2_sibian_eastgate.png!)
for gx, gy, gk, gs in [
    # West lawn of B06 framing the SW S-curve & cultural circle (46.5, 306)
    (22, 316, 2, 7.2), (25, 294, 1, 8.6), (34, 336, 2, 6.8), (58, 326, 2, 7.4),
    (66, 304, 1, 8.4), (62, 280, 3, 8.8), (38, 280, 2, 6.9), (22, 344, 3, 9.0),
    # North lawns of B06 between B06 (y=368.5) and 博学广场 (y=401)
    (24, 386, 0, 8.5), (42, 386, 2, 7.2), (62, 386, 0, 8.4),
    (112, 386, 0, 8.4), (132, 386, 2, 7.2), (146, 386, 3, 8.8),
    # Formal tree islands along the SE Small Ring Quadrant corners (framing cx=126, cy=307)
    (106, 341, 2, 6.8), (126, 341, 2, 7.1), (144, 341, 2, 6.8),
    (106, 273, 3, 8.2), (126, 273, 2, 6.9), (144, 273, 3, 8.2),
    # Tree-lined green dividers between B07/B08 (x=47) & B08/Q02 (x=131) + Q01/B02 west island
    (47, 436, 2, 7.6), (47, 452, 0, 8.6), (131, 436, 2, 7.6), (131, 452, 0, 8.6),
    (26, 166, 3, 8.4), (26, 180, 2, 7.0), (26, 192, 3, 8.4),
    (26, 248, 2, 7.2), (38, 250, 1, 8.2), (24, 232, 3, 8.6),
    # Library east lawn & gate accents
    (-42, 296, 2, 7.2), (-54, 298, 3, 8.8), (-30, 298, 3, 8.4),
    (15, 48, 3, 8.6), (18, 38, 2, 6.8),
]:
    plant(gx, gy, gk, gs)

# Campus-wide background groves across full 1.1 km campus
for i in range(560):
    x = rng.uniform(-390, 390)
    y = rng.uniform(22, 1015)
    if abs(x) < 18 and y < 500:
        continue
    if abs(y - 270) < 20 or (x < 0 and 260 < y < 420 and x > -194) or (18 < x < 55 and 238 < y < 316):
        continue
    if hits_building(x, y):
        continue
    plant(x, y, rng.choice((0, 1, 1, 2, 2, 3, 3)), rng.uniform(6.2, 12.0))


# ---------------------------------------------------------------------------
# Streetlights, Tiered Gymnasium Hillside Staircase (video 01:55-01:57!),
# Cultural Stones, Pergola, Pavilion, Benches, Campus Shuttle & Cars
# ---------------------------------------------------------------------------
# Preserve the old seeded layout. Filter new rows against road edges, doors,
# neighbouring crowns, playing fields, and the surveyed campus boundary.
tree_rng=random.Random(413)
tree_spots=[(x,y) for x,y,_,k,*_ in plants if k<4]
def new_tree(x,y,kind,h,priority=False):
    if any((x-a)**2+(y-b)**2 < (3.0 if priority else 5.2)**2 for a,b in tree_spots):
        return
    if not priority:
        if hits_building(x,y) or not path_clearance(x,y):
            return
        boundary=src['boundary']
        if sum((v>y)!=(q>y) and x<u+(p-u)*(y-v)/(q-v)
               for (u,v),(p,q) in zip(boundary,boundary[1:]+boundary[:1]))%2==0:
            return
        for road_id in (1,8,9,10,11,12,13,14,15,16,17,18,19,23):
            road=src['roads'][road_id]
            for (a,b),(p,q) in zip(road,road[1:]):
                dx,dy=p-a,q-b
                k=max(0,min(1,((x-a)*dx+(y-b)*dy)/max(.001,dx*dx+dy*dy)))
                if (x-a-k*dx)**2+(y-b-k*dy)**2 < (9.7 if road_id in (1,17) else 6.78)**2:
                    return
    before=len(plants)
    plant(x,y,kind,h,curated=priority)
    if len(plants)>before:
        tree_spots.append((x,y))

# Photo: tall, narrow cypresses on the flanks, clear sightline to the lettering.
for tx in (141.7,146,150.5,155,159.4,180.8,185.2,189.4):
    ty=411.4-(tx-143)*.074
    new_tree(tx,ty,3,tree_rng.uniform(8.5,11.69),True)
    for d in (-1.25,0,1.25):
        plant(tx+d,ty-1.4,4,1.13,curated=True)
for tx in (-42,-35,-28,-21,-13,-5,3,10,19,26,33,58,65):
    new_tree(tx,506.78-.032*tx,0,tree_rng.uniform(9.6,12.8),True)
for tx in (-39,-32,-24,-16,-8,0,8,16,20,28,32,60,68):
    new_tree(tx,463.59,0,tree_rng.uniform(8.8,11),True)
    if tx not in (-16,20,28,0,8):
        new_tree(tx+1,470.53,0,tree_rng.uniform(8.3,10.6),True)
for tx in (40.35,52.45):
    for ty in (427,434,441,448,455):
        new_tree(tx,ty,0,tree_rng.uniform(8.25,10),True)
for tx in (99,105,111,117,123,129,134):
    new_tree(tx,855,0,tree_rng.uniform(6.7,8.75),True)
for tx in (121,126.7,132.4):
    new_tree(tx,792.6,3,7.5,True)
# Additional avenue trees and small groups in the west and north courtyards.
for ax,ay,bx,by,n in [
    (-249,313,-249,710,48),(-130,435,-130,617,21),(-212,475,-212,604,15),
    (-199,489,-138,489,8),(-233,548,-142,548,12),(-226,612,-136,612,11),
    (-56,58,-56,248,22),(-121,63,-121,242,20),(-140,325,-76,325,8),
    (112,29,112,135,13),(167,68,167,245,20),(162,298,162,390,12),
    (20,735,20,961,26),(28,741,178,741,18),(204,763,204,969,23),
    (66,808,66,859,7),(95,863,188,863,10),(97,910,184,910,10),
    (224,412,224,486,9),(234,524,234,682,18),(38,721,196,721,18)]:
    for i in range(n):
        k=i/max(1,n-1)
        tx,ty=mix(ax,bx,k)+tree_rng.uniform(-.6,.6),mix(ay,by,k)+tree_rng.uniform(-.6,.6)
        new_tree(tx,ty,tree_rng.choice((0,0,1,2,3)),tree_rng.uniform(6.6,10.7))
# Seeded glades and small groves alternate with open views along the axis.
# Avoid paths and buildings, including the service and stadium approaches.
avoid=[(-163,-48,283,423),(-129,20,727,970),(-265,-100,749,864),
       (-272,-104,536,549),(-275,-104,574,585),(-189,-138,420,536),
       (-24,27,15,462),(-116,85,432,617),(75,284,731,1012),
       (-265,80,615,731),(-160,160,233,306),(19,175,309,378),
       (15,162,24,211),(-108,-10,148,166),(-106,-10,189,202),
       (50,221,478,735),(-320,-259,475,742),(-340,-230,290,479)]
for _ in range(1130):
    x0=tree_rng.uniform(-360,348)
    y0=tree_rng.uniform(18,993)
    for _ in range(5):
        x=x0+tree_rng.gauss(0,9)
        y=y0+tree_rng.gauss(0,9)
        if any(a<x<b and c<y<d for a,b,c,d in avoid):continue
        if abs(height(x+2,y)-height(x-2,y))+abs(height(x,y+2)-height(x,y-2))>1.9:continue
        new_tree(x,y,tree_rng.choice((0,0,0,1,2,3)),tree_rng.uniform(6.6,11.2))
for tx in (-17,18):
    for ty in range(39,401,9):
        if min(abs(ty-p) for p in (108,151,159,198,241,270,313,358))<7:continue
        new_tree(tx+.038*min(ty,240),ty,tree_rng.choice((0,0,2,3)),tree_rng.uniform(6.7,9.9))
print('TREE COUNT',len(tree_spots))
props = Batch()

for idx_l, (x, y, h) in enumerate(lamps):
    props.disk((x, y, h + 0.35), 0.19, 0.72, MAT_GRANITE_DARK, 10, 0.14)
    props.disk((x, y, h + 3.05), 0.085, 5.8, MAT_DARK_METAL, 10, 0.058)
    for arm_s, arm_h in [(-1, 5.05), (1, 5.45)]:
        ax = x + arm_s * 0.58
        props.box((x + arm_s * 0.32, y, h + arm_h + 0.28), (0.66, 0.06, 0.06), MAT_DARK_METAL)
        props.box((ax, y, h + arm_h), (0.34, 0.34, 0.44), MAT_LAMP_GLOW)
        props.box((ax, y, h + arm_h + 0.26), (0.44, 0.44, 0.08), MAT_DARK_METAL)
        props.box((ax, y, h + arm_h - 0.24), (0.38, 0.38, 0.06), MAT_DARK_METAL)
    props.box((x, y, h + 6.12), (0.82, 0.58, 0.05), MAT_GLASS_DARK)
    props.box((x, y, h + 6.08), (0.86, 0.62, 0.04), MAT_MULLION)
    if idx_l % 2 == 0 and 35 < y < 480 and abs(x) < 16:
        b_dir = -1 if x > 0 else 1
        props.box((x + b_dir * 0.28, y, h + 3.45), (0.46, 0.03, 1.35), MAT_LACQUER_RED)
        props.box((x + b_dir * 0.28, y, h + 4.14), (0.52, 0.05, 0.04), MAT_GOLD)
        props.box((x + b_dir * 0.28, y, h + 2.76), (0.52, 0.05, 0.04), MAT_GOLD)

frontages.street(props,solid,ground,height)

# Oval median, Party-building monument ("为党育人 为国育才") & "太行精神培根铸魂" red slogan sign (video 00:10, 00:39!)
ov_pts = [(-4.2 + 1.85 * cos(2 * pi * i / 28), 27.0 + 7.2 * sin(2 * pi * i / 28)) for i in range(28)]
oz = height(-4.2, 27.0)
props.prism(ov_pts, oz - 0.2, oz + 0.28, MAT_GRANITE_WARM)
props.prism([(-4.2 + 1.55 * cos(2 * pi * i / 28), 27.0 + 6.8 * sin(2 * pi * i / 28)) for i in range(28)], oz + 0.28, oz + 0.36, '55923E_grass')

pm_x, pm_y = 14.8, 43.0
pm_z = height(pm_x, pm_y)
props.box((pm_x, pm_y, pm_z + 0.32), (6.4, 1.45, 0.68), MAT_RED_DEEP)
props.box((pm_x, pm_y, pm_z + 1.65), (5.8, 0.26, 2.15), MAT_LACQUER_RED, -0.22)
props.box((pm_x - 1.6, pm_y + 0.35, pm_z + 2.35), (2.4, 0.28, 1.15), MAT_LACQUER_BRIGHT, -0.22)
for bar_i in range(-5, 6):
    props.box((pm_x + bar_i * 0.42, pm_y - 0.02, pm_z + 1.45), (0.09, 0.32, 1.55), MAT_WHITE_TRIM, -0.22)
props.text('为党育人 为国育才', pm_x - 0.12, pm_y - 0.22, pm_z + 1.68, 4.4, MAT_GOLD, -1, 0.03, font, -0.22)
solid.box((pm_x, pm_y, pm_z + 1.3), (6.4, 1.6, 2.6), MAT_GRANITE_DARK, -0.22)

# Ceremonial 3-Flagpole Granite Stand in front of B01 行知楼 administrative plaza + CD10 C-courtyard benches!
fp_x, fp_y = 65.7, 92.5
fp_z = height(fp_x, fp_y)
props.box((fp_x, fp_y, fp_z + 0.24), (7.6, 2.4, 0.48), MAT_GRANITE_LIGHT)
props.box((fp_x, fp_y, fp_z + 0.52), (7.1, 1.9, 0.14), MAT_GRANITE_WARM)
for s_fp, fh in [(-2.4, 13.5), (0.0, 15.2), (2.4, 13.5)]:
    props.tube([(fp_x + s_fp, fp_y, fp_z + 0.55), (fp_x + s_fp, fp_y, fp_z + fh)], [0.085, 0.045], MAT_MULLION, 10)
    props.egg((fp_x + s_fp, fp_y, fp_z + fh + 0.12), (0.11, 0.11, 0.11), MAT_GOLD, 10, 6)
solid.box((fp_x, fp_y, fp_z + 1.2), (7.6, 2.4, 2.4), MAT_GRANITE_DARK)
# Blooming cherry blossoms inside CD10's C-shaped courtyard (bypassing auto-exclusion deliberately)
for cx_ct, cy_ct in [(126.0, 958.5), (156.0, 958.5)]:
    hz_ct = height(cx_ct, cy_ct)
    plants.append([cx_ct, cy_ct, round(hz_ct, 3), 2, 7.2, 1.2])
    solid.disk((cx_ct, cy_ct, hz_ct + 1.7), 0.26, 3.6, MAT_GRANITE_DARK, 7)

# "太行精神培根铸魂" slogan sculpture near Library / Central Axis (video 00:39!)
th_x, th_y = -18.0, 290.0
th_z = height(th_x, th_y)
props.box((th_x, th_y, th_z + 0.28), (8.4, 0.9, 0.56), MAT_LACQUER_RED, 0.15)
props.text('太行精神培根铸魂', th_x, th_y - 0.5, th_z + 0.95, 7.2, MAT_GOLD, -1, 0.035, font, 0.15)
solid.box((th_x, th_y, th_z + 0.75), (8.4, 1.0, 1.5), MAT_GRANITE_DARK, 0.15)

# Engraved Campus Culture Stones ("思源致远", "清", "廉")
st_x, st_y = 13.8, 188.0
st_z = height(st_x, st_y)
props.box((st_x, st_y, st_z + 0.16), (1.75, 1.15, 0.35), MAT_GRANITE_DARK)
props.egg((st_x, st_y, st_z + 1.45), (0.78, 0.42, 1.38), MAT_GRANITE_LIGHT, 10, 7, 0.78, (0, 0, -0.18), False)
for idx_c, ch in enumerate(('思', '源', '致', '远')):
    props.text(ch, st_x - 0.08, st_y - 0.44, st_z + 2.25 - idx_c * 0.48, 0.34, MAT_RED_DEEP, -1, 0.018, font, -0.18)
solid.disk((st_x, st_y, st_z + 1.3), 0.9, 2.6, MAT_GRANITE_DARK, 8)

for ch, qx, qy in [('清', -45.5, 304.5), ('廉', -33.5, 304.0)]:
    qz = height(qx, qy)
    props.egg((qx, qy, qz + 0.85), (0.76, 0.45, 0.98), MAT_GRANITE_WARM, 12, 8, 0.82, (0, 0, 0.1), True)
    props.text(ch, qx, qy - 0.46, qz + 0.92, 0.52, MAT_LACQUER_RED, -1, 0.02, font, 0.1)
    solid.disk((qx, qy, qz + 0.8), 0.8, 1.7, MAT_GRANITE_DARK, 8)

# ---------------------------------------------------------------------------
# Official Map Key Plazas & Rotundas:
# 1) South Gate Welcome Plaza Round Flowerbed (迎宾广场圆坛, clear of G01 spawn [4.35,-24] & sign [-3.4,-4])
# 2) B06 思辨楼 South-East Concentric Small Ring Rotunda Plaza (小环型: cx=126.0, cy=307.0!)
# 3) B06 思辨楼 South-West S-Curve Cultural Stone Circle (cx=46.5, cy=306.0)
# 4) B06 North-East Garden Pavilion (142.0, 382.0) & 博学广场 Landmark Plaque
# ---------------------------------------------------------------------------
# 1) South Gate Welcome Plaza Round Flowerbed (-3.4, -18.5, r=3.8m)
sg_x, sg_y = -3.4, -18.5
sg_z = height(sg_x, sg_y)
props.disk((sg_x, sg_y, sg_z + 0.22), 3.85, 0.44, MAT_GRANITE_WARM, 36)
props.disk((sg_x, sg_y, sg_z + 0.46), 3.45, 0.16, '55923E_grass', 32)
props.disk((sg_x, sg_y, sg_z + 0.62), 2.15, 0.22, 'C83E4D_redwall', 28)
props.disk((sg_x, sg_y, sg_z + 0.78), 1.05, 0.26, MAT_GOLD_BUFF, 24)
solid.disk((sg_x, sg_y, sg_z + 0.36), 3.85, 0.72, MAT_GRANITE_DARK, 18)

# 2) B06 思辨楼 South-East Concentric Small Ring Rotunda Plaza ("小环型", cx=126.0, cy=307.0!)
sr_x, sr_y = 126.0, 307.0
sr_z = height(sr_x, sr_y)
# Outer concentric granite paved ring (r=11.0m) + stepped seating curb + blue reflecting water ring (r=6.8m) + center fountain pedestal
props.disk((sr_x, sr_y, sr_z + 0.08), 11.2, 0.16, MAT_PLAZA_TILE, 48)
props.disk((sr_x, sr_y, sr_z + 0.17), 10.6, 0.08, MAT_GRANITE_MID, 48)
props.disk((sr_x, sr_y, sr_z + 0.20), 9.9, 0.08, MAT_PLAZA_TILE, 48)
props.disk((sr_x, sr_y, sr_z + 0.34), 7.2, 0.42, MAT_GRANITE_LIGHT, 40)
props.disk((sr_x, sr_y, sr_z + 0.44), 6.5, 0.24, MAT_GLASS_LIGHT, 40)  # Reflecting water basin
props.disk((sr_x, sr_y, sr_z + 0.62), 3.3, 0.68, MAT_GRANITE_WARM, 32)
props.disk((sr_x, sr_y, sr_z + 1.06), 2.1, 0.26, MAT_GRANITE_LIGHT, 28)
props.disk((sr_x, sr_y, sr_z + 1.48), 0.72, 0.92, MAT_BRONZE, 20, 0.42)
props.egg((sr_x, sr_y, sr_z + 2.12), (0.58, 0.58, 0.58), MAT_GOLD, 16, 12)
# Subtle warm night LED ring lighting around the inner fountain rim
for li_r in range(12):
    la_r = 2 * pi * li_r / 12
    props.box((sr_x + 7.1 * cos(la_r), sr_y + 7.1 * sin(la_r), sr_z + 0.58), (0.45, 0.16, 0.14), MAT_LAMP_GLOW, la_r + pi * 0.5)
solid.disk((sr_x, sr_y, sr_z + 0.65), 3.35, 1.3, MAT_GRANITE_DARK, 16)
# Twin curved timber pergola arcs framing the north & south arcs of the Small Ring (leaving X-paths wide open!)
for arc_base in (0.28 * pi, 1.28 * pi):
    for i in range(6):
        ang1 = arc_base + i * (0.44 * pi / 5)
        px1, py1 = sr_x + 8.6 * cos(ang1), sr_y + 8.6 * sin(ang1)
        px2, py2 = sr_x + 10.2 * cos(ang1), sr_y + 10.2 * sin(ang1)
        props.box((px1, py1, sr_z + 1.65), (0.26, 0.26, 3.1), MAT_PERGOLA, ang1)
        props.box((px2, py2, sr_z + 1.65), (0.26, 0.26, 3.1), MAT_PERGOLA, ang1)
        solid.disk((px1, py1, sr_z + 1.5), 0.22, 3.0, MAT_GRANITE_DARK, 6)
        solid.disk((px2, py2, sr_z + 1.5), 0.22, 3.0, MAT_GRANITE_DARK, 6)
        props.box(((px1 + px2) * 0.5, (py1 + py2) * 0.5, sr_z + 3.26), (2.2, 0.20, 0.24), MAT_PERGOLA, ang1)
        if i > 0:
            ang0 = arc_base + (i - 1) * (0.44 * pi / 5)
            for rad_b in (8.6, 9.4, 10.2):
                mx, my = sr_x + rad_b * cos((ang0 + ang1) * 0.5), sr_y + rad_b * sin((ang0 + ang1) * 0.5)
                props.box((mx, my, sr_z + 3.12), (0.18, 2.35, 0.22), MAT_PERGOLA, (ang0 + ang1) * 0.5)

# 3) B06 South-West S-Curve Small Cultural Circle (cx=46.5, cy=306.0)
sw_x, sw_y = 46.5, 306.0
sw_z = height(sw_x, sw_y)
props.disk((sw_x, sw_y, sw_z + 0.09), 6.2, 0.18, MAT_PLAZA_TILE, 32)
props.disk((sw_x, sw_y, sw_z + 0.20), 5.6, 0.08, MAT_GRANITE_WARM, 32)
props.box((sw_x, sw_y, sw_z + 0.42), (3.4, 1.5, 0.46), MAT_GRANITE_DARK)
props.egg((sw_x, sw_y, sw_z + 1.48), (1.35, 0.68, 1.15), MAT_RED_DEEP, 12, 8, 0.85, (0.05, 0.0, 0.18), False)
props.text('明德博学', sw_x - 0.1, sw_y - 0.72, sw_z + 1.52, 2.1, MAT_GOLD, -1, 0.02, font, 0.18)
solid.disk((sw_x, sw_y, sw_z + 1.1), 1.65, 2.2, MAT_GRANITE_DARK, 10)

# 4) Traditional Square Garden Pavilion in B06 North-East Quiet Lawn (142.0, 382.0)
pv_x, pv_y = 142.0, 382.0
pv_z = height(pv_x, pv_y)
props.box((pv_x, pv_y, pv_z + 0.22), (4.8, 4.8, 0.44), MAT_GRANITE_WARM)
for sx in (-1.85, 1.85):
    for sy in (-1.85, 1.85):
        props.box((pv_x + sx, pv_y + sy, pv_z + 1.78), (0.26, 0.26, 2.75), MAT_WOOD_DARK)
        solid.disk((pv_x + sx, pv_y + sy, pv_z + 1.6), 0.24, 2.8, MAT_GRANITE_DARK, 6)
for s_side in (-1, 1):
    props.box((pv_x + s_side * 1.85, pv_y, pv_z + 0.68), (0.42, 3.3, 0.08), MAT_WOOD_WARM)
    props.box((pv_x + s_side * 2.02, pv_y, pv_z + 0.98), (0.08, 3.3, 0.48), MAT_WOOD_DARK)
props.box((pv_x, pv_y, pv_z + 3.12), (4.2, 4.2, 0.22), MAT_WOOD_DARK)
props.disk((pv_x, pv_y, pv_z + 3.78), 3.65, 1.25, MAT_DARK_METAL, 4, 0.22)
props.egg((pv_x, pv_y, pv_z + 4.48), (0.22, 0.22, 0.32), MAT_GOLD, 10, 6)

# 5) 博学广场 (Boxue Plaza) Low Engraved Stone Plaque & Plaza Lamps
bx_x, bx_y = 87.7, 405.0
bx_z = height(bx_x, bx_y)
props.box((bx_x, bx_y, bx_z + 0.45), (5.2, 0.72, 0.90), MAT_GRANITE_LIGHT)
props.box((bx_x, bx_y, bx_z + 0.94), (5.45, 0.86, 0.12), MAT_GRANITE_DARK)
props.text('博 学 广 场', bx_x, bx_y - 0.40, bx_z + 0.50, 3.8, MAT_RED_DEEP, -1, 0.02, font, 0.0)
solid.box((bx_x, bx_y, bx_z + 0.5), (5.4, 0.9, 1.1), MAT_GRANITE_DARK)


def add_bench(bx, by, baz):
    bz = height(bx, by)
    ca, sa = cos(baz), sin(baz)
    props.box((bx, by, bz + 0.44), (1.75, 0.52, 0.07), MAT_WOOD_WARM, baz)
    props.box((bx - sa * 0.22, by + ca * 0.22, bz + 0.74), (1.75, 0.07, 0.46), MAT_WOOD_WARM, baz)
    for leg in (-0.72, 0.72):
        props.box((bx + ca * leg, by + sa * leg, bz + 0.24), (0.09, 0.54, 0.46), MAT_DARK_METAL, baz)


def add_bin(tx, ty, taz):
    tz = height(tx, ty)
    props.box((tx, ty, tz + 0.48), (0.82, 0.38, 0.88), MAT_WOOD_DARK, taz)
    props.box((tx, ty, tz + 0.95), (0.92, 0.46, 0.08), MAT_DARK_METAL, taz)
    props.box((tx - 0.19 * cos(taz), ty - 0.19 * sin(taz), tz + 0.55), (0.32, 0.40, 0.42), '2B7A4B_lacquer', taz)
    props.box((tx + 0.19 * cos(taz), ty + 0.19 * sin(taz), tz + 0.55), (0.32, 0.40, 0.42), '2364AA_lacquer', taz)


for by in (58, 102, 174, 222):
    xc = by * 0.039 - 3.3
    add_bench(xc + 8.6, by, pi * 0.5)
    add_bench(xc - 8.6, by + 12, -pi * 0.5)
    add_bin(xc + 8.5, by + 3.2, pi * 0.5)
for px_b in (-132, -120, -92, -80):
    add_bench(px_b, 298.5, 0.0)
# Benches along B06 Axial Promenade, 博学广场, and 朝阳广场
for y_sb in (290, 315, 336):
    add_bench(78.2, y_sb, pi * 0.5)
    add_bench(97.3, y_sb, -pi * 0.5)
for x_bx_b in (22, 62, 114, 156):
    add_bench(x_bx_b, 405.5, 0.0)
for x_cy_b in (24, 42, 76):
    add_bench(x_cy_b, 70.0, 0.0)
add_bin(-135.5, 298.5, 0.0)
add_bin(-76.5, 298.5, 0.0)


def add_shuttle(sx, sy, saz):
    sz = height(sx, sy) + 0.06
    ca, sa = cos(saz), sin(saz)
    def off(lx, ly, lz):
        return (sx + lx * ca - ly * sa, sy + lx * sa + ly * ca, sz + lz)
    props.box(off(0, 0, 0.72), (1.92, 5.45, 0.92), MAT_CAR_WHITE, saz)
    props.box(off(0, 0, 0.62), (1.95, 5.38, 0.22), MAT_CAR_BLUE, saz)
    props.box(off(0, 0.05, 2.18), (1.88, 5.35, 0.14), MAT_CAR_WHITE, saz)
    props.box(off(0, 2.62, 1.44), (1.78, 0.14, 1.18), MAT_GLASS_DARK, saz)
    props.box(off(0, -2.62, 1.44), (1.78, 0.14, 1.18), MAT_GLASS_DARK, saz)
    for px_p in (-0.88, 0.88):
        for py_p in (-2.55, -1.25, 0.05, 1.35, 2.55):
            props.box(off(px_p, py_p, 1.66), (0.08, 0.09, 1.02), MAT_CAR_WHITE, saz)
    for row_y in (-1.9, -0.9, 0.1, 1.1):
        props.box(off(0, row_y, 0.88), (1.55, 0.45, 0.35), MAT_WOOD_WARM, saz)
    for wx in (-0.92, 0.92):
        for wy in (-1.75, 1.75):
            props.disk(off(wx, wy, 0.34), 0.34, 0.24, MAT_CAR_DARK, 14)
    for hx in (-0.65, 0.65):
        props.egg(off(hx, 2.74, 0.68), (0.14, 0.06, 0.14), MAT_LAMP_GLOW, 10, 6)
    solid.box(off(0, 0, 1.15), (2.0, 5.55, 2.2), MAT_GRANITE_DARK, saz)


def add_car(cx_c, cy_c, caz, body_mat):
    cz = height(cx_c, cy_c) + 0.05
    ca, sa = cos(caz), sin(caz)
    def off(lx, ly, lz):
        return (cx_c + lx * ca - ly * sa, cy_c + lx * sa + ly * ca, cz + lz)
    props.box(off(0, 0, 0.56), (1.82, 4.35, 0.64), body_mat, caz)
    props.box(off(0, -0.15, 1.08), (1.56, 2.25, 0.54), body_mat, caz)
    props.box(off(0, -0.15, 1.09), (1.60, 1.95, 0.44), MAT_GLASS_DARK, caz)
    for wx in (-0.88, 0.88):
        for wy in (-1.35, 1.35):
            props.disk(off(wx, wy, 0.31), 0.31, 0.22, MAT_CAR_DARK, 12)
    solid.box(off(0, 0, 0.78), (1.9, 4.45, 1.5), MAT_GRANITE_DARK, caz)


add_shuttle(7.95, 118.0, 0.038)
add_shuttle(78.5, 585.0, 0.0)
for cx_car, cy_car, az_car, m_car in [
    (18.5, -23.5, 0.0, MAT_CAR_WHITE),
    (22.2, -23.5, 0.0, MAT_CAR_BLUE),
    (-21.5, -21.5, 0.0, MAT_CAR_SILVER),
    (46.0, 272.2, pi * 0.5, MAT_CAR_WHITE),
    (52.5, 272.0, pi * 0.5, MAT_CAR_DARK),
    (59.0, 271.8, pi * 0.5, MAT_CAR_SILVER),
    # Parked cars in front of B04 Gymnasium (video 01:58!)
    (36.0, 512.0, 0.0, MAT_CAR_WHITE),
    (40.2, 512.0, 0.0, MAT_CAR_DARK),
    (44.4, 512.0, 0.0, MAT_CAR_SILVER),
    (48.6, 512.0, 0.0, MAT_CAR_WHITE),
    # Parked cars in South Gate East Parking Lot (south of 朝阳广场)
    (26.0, 35.0, 0.0, MAT_CAR_WHITE),
    (34.0, 35.0, 0.0, MAT_CAR_BLUE),
    (46.0, 35.0, 0.0, MAT_CAR_SILVER),
    (30.0, 53.0, pi, MAT_CAR_DARK),
    (50.0, 53.0, pi, MAT_CAR_WHITE),
    # Parked cars in North Dormitory Parking Lot (south of 北篮球场)
    (44.0, 823.0, pi * 0.5, MAT_CAR_WHITE),
    (44.0, 835.0, pi * 0.5, MAT_CAR_SILVER),
    (66.0, 827.0, -pi * 0.5, MAT_CAR_BLUE),
    (66.0, 843.0, -pi * 0.5, MAT_CAR_DARK),
]:
    add_car(cx_car, cy_car, az_car, m_car)

visual.append(props.finish('Streetlights'))


# ---------------------------------------------------------------------------
# Real cached DEM surface and only mapped OSM roads/footprints.
hills = Batch()
city = Batch()
backdrop = build_surroundings(hills, city, ROOT/'public/sxit-data', src['boundary'], raw, ref, height)
visual.append(city.finish('District',False,uv_scale=0))


def add_lattice_tower(tx, ty, th=36.0):
    tz = height(max(-435, min(480, tx)), max(-90, min(1065, ty))) - 0.5
    tiers = [(0.0, 3.6), (0.32, 2.3), (0.62, 1.45), (0.85, 1.05), (1.0, 0.72)]
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for (f0, w0), (f1, w1) in zip(tiers, tiers[1:]):
        z0, z1 = tz + f0 * th, tz + f1 * th
        for idx_c, (sx, sy) in enumerate(corners):
            p0, p1 = (tx + sx * w0, ty + sy * w0, z0), (tx + sx * w1, ty + sy * w1, z1)
            hills.tube([p0, p1], 0.11, MAT_MULLION, 6)
            nsx, nsy = corners[(idx_c + 1) % 4]
            q0, q1 = (tx + nsx * w0, ty + nsy * w0, z0), (tx + nsx * w1, ty + nsy * w1, z1)
            hills.tube([p1, q1], 0.08, MAT_MULLION, 5)
            hills.tube([p0, q1], 0.065, MAT_MULLION, 5)
            hills.tube([q0, p1], 0.065, MAT_MULLION, 5)
    for arm_f, arm_span in [(0.66, 6.2), (0.82, 5.1), (0.95, 3.8)]:
        az_t = tz + arm_f * th
        hills.box((tx, ty, az_t), (arm_span * 2, 0.45, 0.42), MAT_MULLION)
        for s_arm in (-1, 1):
            hills.tube([(tx + s_arm * 1.1, ty, az_t + 1.3), (tx + s_arm * arm_span, ty, az_t)], 0.07, MAT_MULLION, 5)


for tx_t, ty_t in [(186.0, 42.0), (242.0, 195.0), (355.0, 445.0), (-365.0, 470.0)]:
    add_lattice_tower(tx_t, ty_t, 36.0)

visual.append(hills.finish('Backdrop', False, uv_scale=0.04))

collision = [ground.finish('Ground', False, uv_scale=0), solid.finish('Solids', uv_scale=0)]
for ob in collision:
    ob.display_type = 'WIRE'
    ob.hide_render = True

# ---------------------------------------------------------------------------
# Full-Campus Quick-Teleport Landmarks (First 3 preserve South-Axis sequence!)
# ---------------------------------------------------------------------------
route = [
    dict(id='G01', spawn=[4.35, -24], yaw=0.0),
    dict(id='L01', spawn=[4.4, 241], yaw=-0.14),
    dict(id='L03', spawn=[-105, 301], yaw=-0.032),
    dict(id='B04', spawn=[24.0, 511.0], yaw=0.0),
    dict(id='S01', spawn=[83.0, 612.0], yaw=1.48),
    dict(id='L02', spawn=[-102.0, 623.0], yaw=0.0),
    dict(id='R04', spawn=[-65.0, 742.0], yaw=0.0),
    dict(id='R01', spawn=[-267.0, 578.0], yaw=-1.52),
    dict(id='F01', spawn=[143.7, 789.5], yaw=-.092),
    dict(id='G02', spawn=[412.0, 271.5], yaw=1.45),
    dict(id='G03', spawn=[56.0, 988.0], yaw=0.0),
]

export_roads = [main] + [clip_road(src['roads'][k]) for k in (8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23)]
data = {
    'places': places,
    'route': route,
    'boundary': src['boundary'],
    'plants': plants,
    'lights': lamps,
    'roads': [r for r in export_roads if len(r) >= 2] + [[[-49,467.23],[73,467.23]],[[46,417],[46,467.23]]],
    'origin': 'G01',
    'backdrop': backdrop,
    'parkPaths': garden_paths[6:],
    'coordinates': 'local east, north, up, metres',
    'scenicRise':'南门至崇德 10B 方向加强坡感，额外抬升至多 20 米，属艺术处理 [参考估算]，非实测高程。',
    'source': 'ESA WorldCover 2021 v200 / OSM / campus v0.3 & v0.4 full 77-item archive / Terrarium z13 / video visual details [参考估算]',
    'gradeSample': [[i, round(height(0, i), 3)] for i in range(0, 1001, 20)],
}
(OUT / 'data/route.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
export('models/campus.glb', visual)
export('models/campus_collision.glb', collision)
for ob in collision:
    ob.hide_set(True)
bpy.ops.object.select_all(action='DESELECT')
save('campus')
