"""Reference massing. Relative arrangement by user, all dimensions illustrative."""
from math import cos, sin, pi, ceil, atan2, hypot


def courts(b, solid, point, az):
    # 1.95 m pedestrian gaps at the midpoint of the long sidelines.
    steel='28544C_metal'
    def fence(x,y,u,v):
        length=hypot(u-x,v-y)
        angle=az+atan2(v-y,u-x)
        bays=ceil(length/2.85)
        for i in range(bays+1):
            a=x+(u-x)*i/bays
            d=y+(v-y)*i/bays
            b.tube([point(a,d,0),point(a,d,3.68)],.056,steel,7)
            b.box(point(a,d,.147),(.23,.23,.28),'83888A_stone',az)
            b.disk(point(a,d,3.69),.065,.064,'C5C4BF_metal',8)
        for h in (.18,1.82,3.58):
            b.tube([point(x,y,h),point(u,v,h)],.039,steel,5)
        b.push([point(x,y,.18),point(u,v,.18),point(u,v,3.58),point(x,y,3.58)],[(0,1,2,3)],'305950_fence')
        solid.box(point((x+u)/2,(y+v)/2,1.75),(length+.08,.15,3.9),'777777',angle)
    for cx in (-35.8,-.2):
        for s in (-1,1):
            y=-101.8+s*9.63
            for side in (-1,1):
                fence(cx+side*.975,y,cx+side*16.35,y)
            x=cx+s*16.35
            fence(x,-111.43,x,-92.17)


def wing(b, x, y_south, base, top, label, font, inner_x=None, inner_dir=1):
    """Articulate south wing entrance + inner C-courtyard entrance for CD10A (left) & CD10B (right)."""
    def box(dx, dy, z, w, d, h, mat, az=0.0):
        b.box((x + dx, y_south + dy, base + z), (w, d, h), mat, az)

    light = 'DBDDDA_stucco'
    dark = '525F63_stone'
    frame = 'CDD0CF_metal'
    glass_stair = '456676_glass'
    glow = 'FFF3C4_lamp'

    # 1) South wing-end entrance portico & 6-story vertical stairwell glazing
    for side in (-1, 1):
        box(3.2 * side, 0.0, 10.5, 0.72, 0.84, 21.2, 'A5AEAF_stone')
        box(2.35 * side, -1.55, 1.62, 0.34, 0.34, 3.25, dark)
        box(1.05 * side, -0.35, 1.55, 0.09, 0.12, 3.05, frame)
        for i in range(5):
            zz = 5.25 + i * 3.48
            box(1.52 * side, -0.16, zz, 2.55, 0.42, 2.42, dark)
            box(1.52 * side, -0.38, zz, 2.25, 0.08, 2.18, glass_stair)
            box(1.52 * side, -0.45, zz, 0.08, 0.08, 2.22, frame)
            box(1.52 * side, -0.45, zz + 0.46, 2.28, 0.08, 0.06, frame)
    # Warm glowing ground-floor lobby + dark-glass double doors + projecting canopy
    box(0, -0.05, 1.52, 2.8, 0.10, 2.95, glow)
    box(0, -0.18, 1.55, 3.1, 0.12, 3.05, '1F3647_glass')
    box(0, -0.24, 12.1, 0.30, 0.68, 17.6, light)
    box(0, -1.08, 3.28, 5.9, 2.55, 0.24, dark)
    box(0, -2.36, 3.42, 6.1, 0.20, 0.14, frame)
    box(0, -2.46, 3.74, 4.9, 0.10, 1.12, '2B4252_metal')
    b.text(label, x, y_south - 2.60, base + 3.74, 3.85, 'F8F6E9_emissive', -1, 0.024, font, 0)
    box(0, 0.10, top - base + 0.55, 7.6, 1.5, 0.52, light)
    # High-mounted wing badge ("10A" / "10B") clearly readable from approach avenue
    box(-6.8 * inner_dir, -0.28, 15.6, 3.2, 0.42, 2.6, '3A5160_stone')
    b.text(label[-3:], x - 6.8 * inner_dir, y_south - 0.56, base + 15.6, 2.55, 'F8F6E9_emissive', -1, 0.025, font, 0)

    # 2) Inner C-courtyard secondary lobby entrance facing into the central courtyard
    if inner_x is not None:
        cy_in = y_south + 13.0
        out_az = pi * 0.5 if inner_dir > 0 else -pi * 0.5
        b.box((inner_x + inner_dir * 0.05, cy_in, base + 1.52), (0.10, 2.8, 2.95), glow)
        b.box((inner_x + inner_dir * 0.16, cy_in, base + 1.55), (0.12, 3.1, 3.05), '1F3647_glass')
        b.box((inner_x + inner_dir * 1.05, cy_in, base + 3.25), (2.2, 5.2, 0.24), dark)
        b.box((inner_x + inner_dir * 2.12, cy_in, base + 3.62), (0.12, 4.2, 0.96), '2B4252_metal')
        b.text(label[-3:], inner_x + inner_dir * 2.24, cy_in, base + 3.62, 2.2, 'F8F6E9_emissive', -1, 0.022, font, out_az)


def dining(b, solid, ground, height, font):
    # F01 学聚苑综合楼: 4-story main dining & commercial center with burgundy hipped roof,
    # iconic southeast semicircular glass rotunda (visible on campus & hand-drawn maps),
    # 1-story southwest side dining wing, commercial 1F storefronts, and covered west exterior escalator to 4F.
    x0, x1, y0, y1 = 96.0, 141.0, 799.0, 851.5
    west, east_annex, south = 96.6, 118.6, 789.5
    rot_cx, rot_cy, rot_r = 128.5, 799.0, 9.4
    outline = [
        (x0, y0), (west, y0), (west, south), (east_annex, south),
        (east_annex, y0), (x1, y0), (x1, y1), (x0, y1),
    ]
    base = max(height(*p) for p in outline) + 0.11
    pitch = 4.25
    h_main = 4 * pitch
    top = base + h_main

    pale = 'ECE5D6_stucco'
    sand = 'CFC1A7_stone'
    dark = '4B5054_stone'
    burgundy = '8A3238_redwall'
    burgundy_roof = '762C34_redwall'
    glass = '2E6385_glass'
    glass_dark = '1B3D57_glass'
    metal = 'C2C7CC_metal'
    black = '2B353C_metal'
    glow = 'FFF3C4_lamp'
    sign_glow = 'FFF2CC_emissive'

    def box(x, y, z, w, d, h, m, az=0.0):
        b.box((x, y, base + z), (w, d, h), m, az)

    def block(x, u, y, v, h, roof_m='8E9396_membrane'):
        poly = [(x, y), (u, y), (u, v), (x, v)]
        b.prism(poly, base - 1.2, base + 0.48, dark)
        b.prism(poly, base + 0.48, base + h, pale)
        b.prism(poly, base + h, base + h + 0.24, roof_m)
        solid.prism(poly, base - 1.2, base + h + 0.30, dark)
        for s in (-1, 1):
            box((x + u) * 0.5, y if s < 0 else v, h + 0.38, u - x + 0.5, 0.42, 0.72, burgundy)
            box(x if s < 0 else u, (y + v) * 0.5, h + 0.38, 0.42, v - y + 0.5, 0.72, burgundy)

    # 1) 4-story main complex + 1-story southwest side dining hall
    block(x0, x1, y0, y1, h_main, burgundy_roof)
    block(west, east_annex, south, y0, 5.25, burgundy_roof)

    # Architectural low-pitched burgundy hipped roof + central skylight clerestory monitor on main 4F building
    r_pad = 0.85
    r_eave = [
        (x0 - r_pad, y0 - r_pad, base + h_main + 0.55),
        (x1 + r_pad, y0 - r_pad, base + h_main + 0.55),
        (x1 + r_pad, y1 + r_pad, base + h_main + 0.55),
        (x0 - r_pad, y1 + r_pad, base + h_main + 0.55),
    ]
    r_ridge = [
        (x0 + 7.5, y0 + 9.0, base + h_main + 3.25),
        (x1 - 7.5, y0 + 9.0, base + h_main + 3.25),
        (x1 - 7.5, y1 - 9.0, base + h_main + 3.25),
        (x0 + 7.5, y1 - 9.0, base + h_main + 3.25),
    ]
    b.loft([r_eave, r_ridge], burgundy_roof)
    # Central glazed skylight monitor on the roof
    box((x0 + x1) * 0.5, (y0 + y1) * 0.5, h_main + 3.75, 16.0, 20.0, 1.25, glass)
    box((x0 + x1) * 0.5, (y0 + y1) * 0.5, h_main + 4.45, 16.8, 20.8, 0.24, metal)

    # 2) Iconic Southeast Semicircular 4-Story Glass Rotunda / Atrium (matches campus & hand-drawn maps!)
    rot_segs = 18
    rot_poly = [(rot_cx + rot_r * cos(pi + pi * i / rot_segs), rot_cy + rot_r * sin(pi + pi * i / rot_segs)) for i in range(rot_segs + 1)]
    rot_full = rot_poly + [(rot_cx + rot_r, rot_cy + 1.2), (rot_cx - rot_r, rot_cy + 1.2)]
    b.prism(rot_full, base - 1.2, base + 0.55, dark, smooth=True)
    b.prism(rot_full, base + 0.55, base + h_main + 0.4, glass, smooth=True)
    solid.prism(rot_full, base - 1.2, base + h_main + 0.5, dark)
    # Horizontal curved slab rings & burgundy crown on the rotunda
    for lv in range(1, 5):
        ring_r = rot_r + 0.28
        ring_poly = [(rot_cx + ring_r * cos(pi + pi * i / rot_segs), rot_cy + ring_r * sin(pi + pi * i / rot_segs)) for i in range(rot_segs + 1)]
        ring_poly += [(rot_cx + ring_r, rot_cy + 0.8), (rot_cx - ring_r, rot_cy + 0.8)]
        z_lv = base + lv * pitch
        b.prism(ring_poly, z_lv - 0.36, z_lv + 0.22, burgundy if lv == 4 else pale, smooth=True)
    # Vertical aluminum curtain-wall mullions around the curved rotunda
    for i in range(1, rot_segs):
        ang = pi + pi * i / rot_segs
        mx_r = rot_cx + (rot_r + 0.14) * cos(ang)
        my_r = rot_cy + (rot_r + 0.14) * sin(ang)
        b.box((mx_r, my_r, base + h_main * 0.52), (0.14, 0.22, h_main), metal, ang)
    # Rotunda domed cap
    b.disk((rot_cx, rot_cy - 0.6, base + h_main + 0.85), rot_r + 0.4, 0.9, burgundy_roof, 24, rot_r * 0.55, smooth=True)

    # 3) Main & Annex Facades: modern commercial glazing, burgundy bands, and glowing 1F storefronts
    def facade(x, y, dx, dy, count, levels, annex=False):
        L = hypot(dx, dy)
        angle = atan2(dy, dx)
        w = L / count
        h = 5.25 if annex else pitch
        def add(r, t, z, sw, sd, sh, m):
            b.box((x + (r * dx + t * dy) / L, y + (r * dy - t * dx) / L, base + z), (sw, sd, sh), m, angle)

        for j in range(levels):
            if not annex and y == y0 and dx > 0:
                continue  # South main wall is covered by annex + rotunda
            add(L * 0.5, 0.20, (j + 1) * h - 0.30, L + 0.5, 0.58, 0.34, burgundy if (annex or j == levels - 1) else sand)
            add(L * 0.5, 0.24, (j + 1) * h - 0.05, L + 0.68, 0.78, 0.12, pale)
            for i in range(count):
                r = w * (i + 0.5)
                z = (j + 0.50) * h
                wh = h * (0.68 if j == 0 else 0.62)
                is_door = (i == count // 2 and j == 0 and (dx > 0 or dy < 0))
                if is_door:
                    wh = h * 0.80
                    z = wh * 0.5
                    # Warm glowing lobby backdrop behind entrance double-doors
                    add(r, 0.04, z, w - 0.65, 0.08, wh - 0.15, glow)
                add(r, 0.08, z, w - 0.45, 0.14, wh + 0.22, dark)
                add(r, 0.17, z, w - 0.68, 0.08, wh, glass_dark if is_door else glass)
                add(r, 0.23, z + 0.22 * wh, w - 0.62, 0.08, 0.09, metal)
                for n in (-1, 0, 1):
                    add(r + n * (w - 0.66) * 0.25, 0.23, z, 0.07, 0.10, wh, metal)
                if not is_door:
                    add(r, 0.18, z - wh * 0.5, w - 0.38, 0.44, 0.12, sand)
                # Colorful modern 1F commercial dining/café storefront awnings along west & south fronts
                if j == 0 and (annex or dy < 0) and not is_door and i % 2 == 0:
                    awn_c = ('1F5AA6_lacquer', 'D64532_lacquer', 'C88A2E_lacquer')[i % 3]
                    add(r, 0.68, h * 0.78, w - 0.35, 1.15, 0.26, awn_c)
        for i in range(count + 1):
            add(i * w, 0.19, h * levels * 0.5, 0.40, 0.52, h * levels, burgundy if i % 3 == 0 else pale)

    facade(x1, y0, 0, y1 - y0, 12, 4)
    facade(x1, y1, x0 - x1, 0, 11, 4)
    facade(x0, y1, 0, y0 - y1, 13, 4)
    facade(west, south, east_annex - west, 0, 6, 1, True)
    facade(west, y0, 0, south - y0, 3, 1, True)
    facade(east_annex, south, 0, y0 - south, 3, 1, True)

    # 4) South Annex Entrance Canopy + West Main Entrance Canopy + Grounded Steps
    for dx_p in (-4.2, 4.2):
        box(107.6 + dx_p, south - 2.3, 2.0, 0.28, 0.28, 4.0, black)
    box(107.6, south - 1.35, 4.15, 10.2, 3.2, 0.36, burgundy)
    box(107.6, south - 2.95, 4.35, 10.4, 0.18, 0.22, metal)
    # West ground-level entrance canopy south of escalator landing
    box(94.4, 836.0, 3.65, 3.6, 8.6, 0.38, burgundy)
    box(94.4, 836.0, 3.92, 3.75, 8.8, 0.22, sand)

    # Outdoor café umbrellas & tables on the west terrace (clear of the 4F escalator sign at y=802.4)
    for uy in (795.5, 843.0, 848.0):
        uz = height(93.0, uy)
        b.disk((93.0, uy, uz + 0.74), 0.58, 0.06, pale, 12)
        b.tube([(93.0, uy, uz), (93.0, uy, uz + 2.35)], 0.045, black, 8)
        b.disk((93.0, uy, uz + 2.42), 1.45, 0.36, burgundy if uy > 820 else '1F5AA6_lacquer', 12, 0.15)

    # 5) Bold Illuminated "学 聚 苑" Signage (West Roofline, South Annex, and Rotunda Crown)
    box(95.45, 822.0, h_main - 0.15, 0.32, 14.5, 2.35, burgundy)
    b.text('学  聚  苑', 95.18, 822.0, base + h_main - 0.10, 9.6, sign_glow, -1, 0.055, font, -pi / 2)
    box(107.6, south - 3.02, 4.78, 7.6, 0.26, 1.45, burgundy)
    b.text('学聚苑餐厅', 107.6, south - 3.22, base + 4.78, 6.4, sign_glow, -1, 0.045, font, 0)
    b.text('学 聚 苑', rot_cx, rot_cy - rot_r - 0.35, base + h_main - 0.08, 7.8, sign_glow, -1, 0.05, font, 0)

    # 6) Upgraded West Exterior Escalator Gallery (exact walkable BVH floor + sleek arched glass weather canopy!)
    x = 91.4
    a, d = 803.0, 826.0
    z0 = height(x, a) + 0.055
    z1 = base + 3 * pitch
    width = 2.5

    def slope(batch, lo, hi, ya, yb, za, zb, bottom, cap, m):
        p = [(lo, ya, za), (hi, ya, za), (hi, yb, zb), (lo, yb, zb)]
        batch.push(
            [(xx, yy, zz + t) for t in (bottom, cap) for xx, yy, zz in p],
            [(0, 3, 2, 1), (4, 5, 6, 7)] + [(k, (k + 1) % 4, 4 + (k + 1) % 4, 4 + k) for k in range(4)],
            m,
        )

    def floor(lo, hi, ya, yb, za, zb):
        ground.push([(lo, ya, za), (hi, ya, za), (hi, yb, zb), (lo, yb, zb)], [(0, 1, 2), (0, 2, 3)], '888888')

    floor(x - width / 2, x + width / 2, a, d, z0, z1)
    floor(x - width / 2, x0, d, d + 4.1, z1, z1)
    slope(b, x - 1.27, x + 1.27, a, d, z0, z1, -0.78, -0.05, metal)
    for i in range(66):
        t = (i + 0.5) / 66
        yy = a + (d - a) * t
        z = z0 + (z1 - z0) * t
        b.box((x, yy, z - 0.093), (2.38, (d - a) / 66 + 0.009, 0.225), dark)
        b.box((x, yy - 0.155, z + 0.026), (2.35, 0.042, 0.018), 'DABD62_mark')
    for side in (-1, 1):
        xx = x + side * 1.25
        slope(b, xx - 0.064, xx + 0.064, a, d, z0, z1, -0.54, 0.92, '789597_glass')
        slope(b, xx - 0.094, xx + 0.094, a, d, z0, z1, 0.91, 1.04, black)
        slope(b, xx - 0.09, xx + 0.09, a, d, z0, z1, -0.27, -0.08, metal)
        # Warm night LED skirt light strip along both sides of the exterior escalator!
        slope(b, xx - 0.04, xx + 0.04, a, d, z0, z1, 0.08, 0.16, glow)
        slope(solid, xx - 0.09, xx + 0.09, a, d, z0, z1, -15, 1.05, dark)
        for end, zz in ((a, z0), (d, z1)):
            b.tube([(xx, end - 0.22, zz + 0.03), (xx, end - 0.26, zz + 0.62), (xx, end, zz + 0.97)], 0.075, black, 7)

    # Sleek sloped glass weather canopy & steel portal arches over the exterior escalator!
    slope(b, x - 1.55, x + 1.55, a - 0.6, d + 0.6, z0, z1, 3.25, 3.38, glass)
    for side in (-1, 1):
        slope(b, x + side * 1.48 - 0.07, x + side * 1.48 + 0.07, a - 0.6, d + 0.6, z0, z1, 3.16, 3.42, burgundy)
    for k_arch in range(7):
        ft = k_arch / 6.0
        ay = a + (d - a) * ft
        az_e = z0 + (z1 - z0) * ft
        for side in (-1, 1):
            b.box((x + side * 1.42, ay, az_e + 1.62), (0.12, 0.14, 3.28), black)
        b.box((x, ay, az_e + 3.28), (2.96, 0.14, 0.14), black)

    for yy in (809, 817, 825):
        h_p = (yy - a) / (d - a) * (z1 - z0)
        b.box((x, yy, z0 + h_p * 0.5 - 0.44), (1.64, 0.54, h_p - 0.41), sand)
    box((x - 1.25 + x0) / 2, d + 2.05, 3 * pitch - 0.2, x0 - x + 1.25, 4.1, 0.4, dark)
    box(95.65, d + 2.14, 3 * pitch + 1.55, 0.4, 3.12, 3.1, glass)
    for xx, yy, w, l in (
        (x - 1.25, d + 2, 0.08, 4.1),
        ((x - 1.25 + x0) / 2, d + 4.1, x0 - x + 1.25, 0.08),
        ((x + 1.25 + x0) / 2, d, x0 - x - 1.25, 0.08),
    ):
        box(xx, yy, 3 * pitch + 0.55, w, l, 1.1, '77919A_glass')
        box(xx, yy, 3 * pitch + 1.14, w + 0.05, l + 0.05, 0.085, black)
        solid.box((xx, yy, z1 - 6), (w, l, 14.2), dark)
    box(93.06, a - 0.6, 1.35, 0.18, 0.18, 2.7, black)
    box(93.06, a - 0.6, 2.29, 2.15, 0.16, 1.24, burgundy)
    b.text('4F 扶梯 ↑', 93.06, a - 0.72, base + 2.32, 1.78, sign_glow, -1, 0.02, font, 0)
    return outline, base, top

