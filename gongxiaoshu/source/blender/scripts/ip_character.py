"""工小书 · Studio-grade 3D chibi mascot faithfully sculpted from the three-view design sheet.
Run: blender -b --factory-startup --python-exit-code 1 -P blender/scripts/ip_character.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
from kit import *

reset()
mesh = Batch()

# Clean, vibrant anime palette matched to the three-view reference sheets
ice = 'CEEEFF'
wing_light = '9AD4FF'
wing_mid = '5CB2FF'
sky = '359EFF'
blue = '1368EC'
deep = '0A45BA'
navy = '072569'
white = 'FAFDFF'
spark = 'FFFFFF_emissive'
sole_tint = 'E4F0FF'
skin = 'FFE1CC'
ear_pink = 'FFB3A4'
ink = '111534'
blush = 'FFA89E'
mouth_dark = 'A82E44'
tongue_pink = 'FF8288'

egg = mesh.egg
tube = mesh.tube
line = mesh.line
panel = mesh.panel


def seal(x, y, z, r, face=1, base=white, fg=deep):
    """Circular SXIT 1984 mountain, gear & sunburst emblem (chest, backpack)."""
    def disk(rad, dy, c):
        egg((x, y + face * dy * r, z), (rad * r, 0.018 * r, rad * r), c, 28, 6)

    disk(1.00, 0.00, fg)
    disk(0.90, 0.028, base)
    disk(0.72, 0.054, fg)
    disk(0.63, 0.080, base)
    for i in range(-5, 6):
        a = i * 0.255
        egg((x + sin(a) * r * 0.67, y + face * 0.068 * r, z + cos(a) * r * 0.67), (0.038 * r, 0.018 * r, 0.038 * r), fg, 6, 4)

    def motif(points, dy_off=0.112):
        panel([(x + r * a, z + r * b) for a, b in points], y + face * dy_off * r, 0.016 * r, fg)

    motif([
        (-0.55, -0.08), (-0.21, 0.31), (0.0, 0.09), (0.21, 0.31), (0.55, -0.08),
        (0.40, -0.08), (0.20, 0.12), (0.0, -0.07), (-0.20, 0.12), (-0.40, -0.08),
    ])
    for i in range(-2, 3):
        a = i * 0.37
        motif([
            (0.0, -0.11),
            (0.53 * sin(a - 0.125), -0.04 - 0.53 * cos(a - 0.125)),
            (0.53 * sin(a + 0.125), -0.04 - 0.53 * cos(a + 0.125)),
        ])


def curved_slab(points, y, d, c, width=0.010, bend_x=1.55, tilt_z=0.0, z_pivot=1.10):
    """Beveled 2D silhouette that wraps smoothly around the curved 3D head/helmet contour!"""
    cx = sum(a for a, b in points) / len(points)
    cz = sum(b for a, b in points) / len(points)
    w = min(0.11, width * 3.6)
    first = len(mesh.v)
    mesh.loft(
        [
            [(cx + (a - cx) * k, t, cz + (b - cz) * k) for a, b in points]
            for t, k in [(y - d / 2, 1 - w), (y - d / 2 + width, 1), (y + d / 2 - width, 1), (y + d / 2, 1 - w)]
        ],
        c,
        smooth=False,
    )
    for j in range(first, len(mesh.v)):
        xx, yy, zz = mesh.v[j]
        yy_wrapped = yy - bend_x * (xx * xx) + tilt_z * (zz - z_pivot)
        mesh.v[j] = (xx, yy_wrapped, zz)


def curved_arch_band(outer_pts, inner_pts, y, d, c, bend_x=1.85, tilt_z=-0.22, z_pivot=1.14):
    """Convex-quad 3D extruded arch band (outer_pts & inner_pts same length, left-to-right) — zero concave polygon artifacts!"""
    m = len(outer_pts)
    assert len(inner_pts) == m
    y0, y1 = y - d * 0.5, y + d * 0.5
    vs = []
    # Layer 0: back outer (0..m-1), back inner (m..2m-1); Layer 1: front outer (2m..3m-1), front inner (3m..4m-1)
    for yy in (y0, y1):
        for ax, az in outer_pts + inner_pts:
            yw = yy - bend_x * (ax * ax) + tilt_z * (az - z_pivot)
            vs.append((ax, yw, az))
    fs = []
    for k in range(m - 1):
        # Front face quad (front outer k->k+1, front inner k+1->k)
        fs.append((2 * m + k, 2 * m + k + 1, 3 * m + k + 1, 3 * m + k))
        # Back face quad
        fs.append((m + k, m + k + 1, k + 1, k))
        # Top/outer rim quad
        fs.append((k, k + 1, 2 * m + k + 1, 2 * m + k))
        # Bottom/inner rim quad
        fs.append((3 * m + k, 3 * m + k + 1, m + k + 1, m + k))
    # Left & right end caps
    fs.append((0, 2 * m, 3 * m, m))
    fs.append((m - 1, m + m - 1, 3 * m + m - 1, 2 * m + m - 1))
    mesh.push(vs, fs, c, smooth=False)


def gear_crown_arc(r_base, r_inner, z0, y, depth, c_main, c_rim, step_ang, tooth_h, half_teeth, bend_x=1.15, tilt_z=-0.22):
    """Curved 5-tooth mechanical gear crown built exclusively from clean quads (zero concave polygon triangulation!)."""
    outer = []
    for i in range(-half_teeth, half_teeth + 1):
        for da, rad in [(-0.50, r_base), (-0.29, r_base), (-0.22, r_base + tooth_h), (0.22, r_base + tooth_h), (0.29, r_base)]:
            a = (i + da) * step_ang
            outer.append((sin(a) * rad, z0 + cos(a) * rad))
    a_end = (half_teeth + 0.50) * step_ang
    outer.append((sin(a_end) * r_base, z0 + cos(a_end) * r_base))
    n_pts = len(outer)
    inner = []
    for k in range(n_pts):
        ang_k = -a_end + (2 * a_end) * (k / (n_pts - 1))
        inner.append((sin(ang_k) * r_inner, z0 + cos(ang_k) * r_inner))
    curved_arch_band(outer, inner, y, depth, c_main, bend_x=bend_x, tilt_z=tilt_z, z_pivot=z0)
    if c_rim:
        outer_rim = []
        for i in range(-half_teeth, half_teeth + 1):
            for da, rad in [(-0.50, r_base + 0.004), (-0.28, r_base + 0.004), (-0.21, r_base + tooth_h + 0.005), (0.21, r_base + tooth_h + 0.005), (0.28, r_base + 0.004)]:
                a = (i + da) * step_ang
                outer_rim.append((sin(a) * rad, z0 + cos(a) * rad))
        outer_rim.append((sin(a_end) * (r_base + 0.004), z0 + cos(a_end) * (r_base + 0.004)))
        inner_rim = [(sin(-a_end + (2 * a_end) * (k / (n_pts - 1))) * (r_base - 0.020), z0 + cos(-a_end + (2 * a_end) * (k / (n_pts - 1))) * (r_base - 0.020)) for k in range(n_pts)]
        curved_arch_band(outer_rim, inner_rim, y + depth * 0.48, 0.022, c_rim, bend_x=bend_x, tilt_z=tilt_z, z_pivot=z0)


# ===========================================================================
# 1. HEAD: Handsome Anime Chibi Sculpt, Wrapped 1984 Headband & Lush 3D Wings
# ===========================================================================
mesh.bone = 'Head'

HEAD_CY = 0.096
HEAD_CZ = 0.978


def head_radii(v_ang):
    s = sin(v_ang)
    cheek = math.exp(-((v_ang + 0.30) / 0.45) ** 2)
    rx = 0.282 + 0.012 * cheek - .039 * max(0., -s)**1.35 - 0.015 * max(0.0, s)
    ry = 0.214 + 0.012 * cheek - 0.010 * max(0.0, s)
    rz = 0.222 if s < 0 else 0.240
    return rx, ry, rz


head_rings = []
N_U, N_V = 44, 26
for j in range(N_V + 1):
    v_ang = pi * (0.996 * j / N_V - 0.498)
    rx, ry, rz = head_radii(v_ang)
    cv, sv = cos(v_ang), sin(v_ang)
    ring = []
    for i in range(N_U):
        u_ang = 2 * pi * i / N_U
        cu, su = cos(u_ang), sin(u_ang)
        px = rx * cv * signed(cu, 0.94)
        py = HEAD_CY + ry * cv * signed(su, 0.94)
        pz = HEAD_CZ + rz * sv
        ring.append((px, py, pz))
    head_rings.append(ring)
mesh.loft(head_rings, skin, smooth=True)


def face_y(x, z):
    dz = z - HEAD_CZ
    rz_guess = 0.222 if dz < 0 else 0.240
    sv = max(-0.985, min(0.985, dz / rz_guess))
    v_ang = math.asin(sv)
    rx, ry, _ = head_radii(v_ang)
    cv = max(0.08, cos(v_ang))
    ux = min(0.995, abs(x) / (rx * cv))
    su = max(0.0, 1.0 - ux ** (2.0 / 0.94)) ** (0.94 / 2.0)
    return HEAD_CY + ry * cv * su


# Cute rounded ears + soft inner pink ear hollow
for s in (-1, 1):
    egg((s * 0.298, 0.062, 0.916), (0.056, 0.045, 0.068), skin, 18, 12)
    egg((s * 0.304, 0.094, 0.915), (0.032, 0.020, 0.040), ear_pink, 14, 8)
    # Neat curved dark-blue temple sideburn in front of the ear
    curved_slab(
        [(s * 0.246, 1.015), (s * 0.286, 1.002), (s * 0.278, 0.918), (s * 0.258, 0.898), (s * 0.244, 0.960)],
        0.188,
        0.046,
        deep,
        0.006,
        bend_x=1.45,
        tilt_z=-0.05,
        z_pivot=0.96,
    )

# Swept shell. Each section controls the flattened nape and bevels independently.
# The open-book silhouette spans the rear instead of a single horizontal slot.
sections = [
    (.805,.088,.064),(.825,.185,.122),(.879,.267,.195),
    (.953,.317,.231),(1.035,.329,.244),(1.143,.326,.238),
    (1.224,.294,.203),(1.309,.223,.145),(1.367,.119,.079),(1.378,.045,.034)]
def shell_ring(z,rx,ry):
    return [(rx*signed(cos(t*pi/20),.81),-.052+ry*signed(sin(t*pi/20),.81),z) for t in range(40)]
mesh.loft([shell_ring(*r) for r in sections],blue,True)

def rear_y(x,z):
    for (a,w,h),(b,u,v) in zip(sections,sections[1:]):
        if z<=b:
            t=(z-a)/(b-a)
            return -.052-(h+(v-h)*t)*max(.025,1-(abs(x)/(w+(u-w)*t))**(2/.81))**(.81/2)
    return -.09

def blade(side,points,thickness,c,offset):
    vs=[]
    for x,z,w in points:
        for dz,depth in ((0,0),(w,0),(w,thickness),(0,thickness)):
            vs.append((x*side,rear_y(x,z+dz)-offset-depth,z+dz))
    fs=[(0,3,2,1)]
    for k in range(0,len(vs)-4,4):
        for j in range(4):
            l=k+(j+1)%4
            fs.append((k+j,l,l+4,k+j+4))
    fs.append(tuple(range(len(vs)-4,len(vs))))
    mesh.push(vs,fs,c)
for s in (-1,1):
    blade(s,[(0,.885,.13),(.08,.904,.127),(.172,.928,.121),(.237,.969,.101),(.285,1.024,.089),(.302,1.123,.003)],.010,deep,.001)
    blade(s,[(0,.932,.042),(.06,.962,.039),(.132,.978,.037),(.208,1.005,.028),(.257,1.059,.003)],.01,wing_mid,.014)
    blade(s,[(0,.998,.028),(.052,1.036,.031),(.119,1.063,.033),(.168,1.068,.032),(.222,1.095,.002)],.009,ice,.010)
    blade(s,[(0,1.012,.018),(.044,1.071,.037),(.089,1.098,.027),(.158,1.125,.003)],.009,wing_light,.009)
    blade(s,[(.088,1.319,.004),(.159,1.240,.023),(.215,1.19,.022),(.256,1.16,.016),(.294,1.148,.005)],.006,sky,.003)
    # Articulated side guards and swept ice fins against the darker head shell.
    for h,c,r in [(.082,navy,.018),(.070,sky,.023),(.054,deep,.028),(.034,ice,.032)]:
        egg((s*(.302+r),-.016,.985),(.020,h,h),c,16,10)
egg((0,-.318,.988),(.023,.014,.024),spark,10,6,.72)

# Top 5-Tooth Sky-Blue Mechanical Gear Crown (gracefully curved & slightly swept back!)
gear_crown_arc(
    r_base=0.338,
    r_inner=0.236,
    z0=1.084,
    y=0.015,
    depth=0.215,
    c_main=sky,
    c_rim=wing_light,
    step_ang=0.455,
    tooth_h=0.068,
    half_teeth=2,
    bend_x=0.95,
    tilt_z=-0.20,
)

# White 5-Tooth Inner Gear Headband wrapping smoothly around the forehead!
gear_crown_arc(
    r_base=0.280,
    r_inner=0.220,
    z0=1.036,
    y=0.205,
    depth=0.115,
    c_main=white,
    c_rim=None,
    step_ang=0.415,
    tooth_h=0.036,
    half_teeth=2,
    bend_x=1.75,
    tilt_z=-0.22,
)
# Clean quad-extruded white outer forehead arch carrying "1984" (zero concave triangulation streaks!)
curved_arch_band(
    outer_pts=[(-0.268, 1.020), (-0.244, 1.124), (-0.186, 1.208), (-0.104, 1.260), (0.0, 1.276), (0.104, 1.260), (0.186, 1.208), (0.244, 1.124), (0.268, 1.020)],
    inner_pts=[(-0.216, 1.018), (-0.194, 1.096), (-0.146, 1.160), (-0.080, 1.198), (0.0, 1.210), (0.080, 1.198), (0.146, 1.160), (0.194, 1.096), (0.216, 1.018)],
    y=0.262,
    d=0.068,
    c=white,
    bend_x=1.95,
    tilt_z=-0.22,
    z_pivot=1.14,
)
# Clean quad-extruded royal-blue inner brow band under the white arch
curved_arch_band(
    outer_pts=[(-0.252, 1.004), (-0.222, 1.098), (-0.158, 1.168), (-0.082, 1.206), (0.0, 1.218), (0.082, 1.206), (0.158, 1.168), (0.222, 1.098), (0.252, 1.004)],
    inner_pts=[(-0.228, 0.996), (-0.182, 1.058), (-0.118, 1.108), (-0.056, 1.116), (0.0, 1.082), (0.056, 1.116), (0.118, 1.108), (0.182, 1.058), (0.228, 0.996)],
    y=0.254,
    d=0.064,
    c=blue,
    bend_x=1.95,
    tilt_z=-0.22,
    z_pivot=1.12,
)
# Center Sky-Blue Diamond Mountain Crest at forehead hairline (4-point convex diamond!)
curved_slab([(-0.056, 1.132), (0.0, 1.192), (0.056, 1.132), (0.0, 1.078)], 0.284, 0.036, sky, 0.006, bend_x=1.8, tilt_z=-0.20, z_pivot=1.13)
curved_slab([(-0.034, 1.128), (0.0, 1.168), (0.034, 1.128), (0.0, 1.092)], 0.291, 0.026, ice, 0.004, bend_x=1.8, tilt_z=-0.20, z_pivot=1.13)
# Crisp "1984" royal-blue lettering sitting flush on the white forehead band
first_txt = len(mesh.v)
mesh.text('1984', 0.0, 0.302, 1.240, 0.126, blue, 1, 0.014)
for j in range(first_txt, len(mesh.v)):
    xx, yy, zz = mesh.v[j]
    mesh.v[j] = (xx, yy - 1.95 * (xx * xx) - 0.22 * (zz - 1.14), zz)


# Lush, Plump, Broad 3D Anime Wing Plumes on Left & Right Sides (visible boldly from front, side & back!)
def add_plump_wing_plume(side_s, p0, p1, p2, rad_x, rad_y, rad_z, col):
    """3D sculpted anime wing-hair lock with full volume along X, Y, and Z so it never looks paper-thin!"""
    rings = []
    steps = 9
    for k in range(steps + 1):
        t = k / steps
        omt = 1.0 - t
        cx = side_s * (omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0])
        cy = omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1]
        cz = omt * omt * p0[2] + 2 * omt * t * p1[2] + t * t * p2[2]
        # Full plump belly tapering smoothly to a crisp anime tip
        profile = sin(pi * min(0.985, 0.16 + 0.825 * t)) * (1.0 - 0.65 * (t ** 1.85))
        rx = max(0.005, rad_x * profile)
        ry = max(0.005, rad_y * profile)
        rz = max(0.005, rad_z * profile)
        ring = []
        for a_i in range(12):
            ang = 2 * pi * a_i / 12
            ca_w, sa_w = cos(ang), sin(ang)
            # Rounded front/outer face, slightly ridged aerodynamic trailing edge
            lx = ca_w * rx
            ly = sa_w * ry - 0.25 * abs(ca_w) * ry
            lz = (0.55 * ca_w + 0.45 * sa_w) * rz
            ring.append((cx + side_s * lx, cy + ly, cz + lz))
        rings.append(ring)
    mesh.loft(rings, col, smooth=True)


for s in (-1, 1):
    # 1) Upper bold sky-blue wing plume (sweeps outward, high & backward — frames upper head in front view!)
    add_plump_wing_plume(
        s,
        p0=(0.245, 0.015, 1.055),
        p1=(0.403, -0.088, 1.198),
        p2=(0.434, -0.180, 1.395),
        rad_x=0.068,
        rad_y=0.088,
        rad_z=0.062,
        col=sky,
    )
    # 2) Middle lush azure-ice wing plume (overlaps cleanly below upper plume!)
    add_plump_wing_plume(
        s,
        p0=(0.262, 0.045, 0.995),
        p1=(0.404, -0.078, 1.105),
        p2=(0.461, -0.182, 1.263),
        rad_x=0.065,
        rad_y=0.084,
        rad_z=0.058,
        col=wing_light,
    )
    # 3) Lower bright ice-blue wing plume sweeping back above the ear!
    add_plump_wing_plume(
        s,
        p0=(0.272, 0.065, 0.945),
        p1=(0.392, -0.078, 1.022),
        p2=(0.433, -0.155, 1.137),
        rad_x=0.058,
        rad_y=0.076,
        rad_z=0.052,
        col=ice,
    )
    # 4) Front inner snow-ice temple tuft framing the white 1984 headband (exact front-sheet silhouette!)
    add_plump_wing_plume(
        s,
        p0=(0.242, 0.135, 1.005),
        p1=(0.338, 0.095, 1.115),
        p2=(0.368, 0.035, 1.225),
        rad_x=0.048,
        rad_y=0.058,
        rad_z=0.045,
        col=ice,
    )


# ===========================================================================
# 2. HANDSOME ANIME FACE: Glossy Sapphire Eyes, Flush Lash, Confident Brows
# ===========================================================================
for s in (-1, 1):
    ex = 0.125 * s
    ez = 0.928
    mesh.bone = 'Blink'

    def eye_layer(dx, dy_lift, dz, w, h, c, n=28):
        first = len(mesh.v)
        egg((ex + dx, 0.0, ez + dz), (w, 0.0040, h), c, n, 10)
        for j in range(first, len(mesh.v)):
            xx, yy, zz = mesh.v[j]
            mesh.v[j] = (xx, face_y(xx, zz) + dy_lift + yy, zz)

    # 1) Clean white sclera (proportioned so the rich blue iris fills ~84% of the eye — zero "startled" white border!)
    eye_layer(0.0, 0.0042, 0.0, 0.068, 0.075, white)
    # 2) Large, soulful 3-tone sapphire -> royal -> glowing cyan iris
    inw = -s * 0.0035
    eye_layer(inw, 0.0078, 0.001, 0.058, 0.070, '081F63')
    eye_layer(inw, 0.0106, -0.008, 0.053, 0.056, '0F6BE8')
    eye_layer(inw, 0.0130, -0.020, 0.044, 0.035, '4FD0FF')
    # 3) Deep navy pupil center
    eye_layer(inw, 0.0150, 0.004, 0.032, 0.042, '051136')
    # 4) Twin crisp emissive white starlight catchlights (upper-left big + lower-right small)
    eye_layer(-0.020, 0.0185, 0.026, 0.0175, 0.0185, spark, 18)
    eye_layer(0.019, 0.0180, -0.024, 0.0082, 0.0085, spark, 12)

    # 5) Sleek dark-navy upper eyelash hugging directly along the top rim of the eye (zero gap!)
    lash_pts = []
    lash_rads = []
    for k in range(13):
        ang = -0.38 + (k / 12.0) * 2.25
        lx = ex - s * cos(ang) * 0.066
        lz = ez + sin(ang) * 0.073
        lash_pts.append((lx, face_y(lx, lz) + 0.0085, lz))
        lash_rads.append(0.0032 + 0.0078 * sin(pi * (k / 12.0)) ** 0.72)
    tube(lash_pts, lash_rads, ink, 10)

    mesh.bone = 'Head'
    # Soft pastel rosy cheek blush
    bx = 0.194 * s
    bz = 0.866
    first_b = len(mesh.v)
    egg((bx, 0.0, bz), (0.031, 0.0025, 0.010), blush, 18, 8)
    for j in range(first_b, len(mesh.v)):
        xx, yy, zz = mesh.v[j]
        mesh.v[j] = (xx, face_y(xx, zz) + 0.0032 + yy, zz)

    # Short, thick, expressive royal-blue anime chibi eyebrows (matches front sheet!)
    brow_pts = []
    brow_rads = []
    for k in range(8):
        u_b = k / 7.0
        px_b = s * (0.088 + u_b * 0.070)
        pz_b = 1.020 + 0.009 * sin(pi * u_b) + 0.021 * u_b
        brow_pts.append((px_b, face_y(px_b, pz_b) + 0.010, pz_b))
        brow_rads.append(0.005 + 0.0085 * sin(pi * min(0.92, 0.16 + 0.76 * u_b)))
    tube(brow_pts, brow_rads, navy, 10)

# Subtle cute nose highlight
ny_nose = face_y(0.0, 0.892)
egg((0.0, ny_nose + 0.0055, 0.892), (0.0060, 0.0050, 0.0045), skin, 10, 6)


def mouth_patch(points, c, offset):
    p = [(x, face_y(x, z) + offset, z) for x, z in points]
    mid = sum([Vector(v) for v in p], Vector()) / len(p)
    mesh.push(
        [Vector((mid.x, face_y(mid.x, mid.z) + offset + 0.0005, mid.z))] + p,
        [(0, 1 + i, 1 + (i + 1) % len(p)) for i in range(len(p))],
        c,
    )


# Cheerful, confident open boyish smile
mouth_patch(
    [
        (-0.046, 0.862), (-0.024, 0.866), (0.0, 0.867), (0.024, 0.866), (0.046, 0.862),
        (0.042, 0.834), (0.024, 0.815), (0.0, 0.809), (-0.024, 0.815), (-0.042, 0.834),
    ],
    mouth_dark,
    0.0062,
)
mouth_patch(
    [
        (-0.034, 0.834), (-0.015, 0.841), (0.0, 0.842), (0.015, 0.841), (0.034, 0.834),
        (0.022, 0.818), (0.0, 0.811), (-0.022, 0.818),
    ],
    tongue_pink,
    0.0094,
)


# ===========================================================================
# 3. TORSO: V-Collar Varsity Hoodie, SXIT Emblem & Rounded School Backpack
# ===========================================================================
mesh.bone = 'Spine'
# Clean visible neck & subtle white V-shirt collar peek (just like the front reference!)
egg((0, 0.022, 0.735), (0.072, 0.070, 0.062), skin, 18, 10)
egg((0, 0.042, 0.696), (0.088, 0.078, 0.028), white, 18, 8)
# Crisp white hoodie torso + waist hem
egg((0, 0.005, 0.574), (0.196, 0.142, 0.165), white, 28, 18, 0.68)
egg((0, 0.005, 0.440), (0.194, 0.140, 0.026), sole_tint, 24, 8, 0.62)
tube([(-0.174, 0.104, 0.455), (0.0, 0.141, 0.453), (0.174, 0.104, 0.455)], 0.0055, sky, 8)

# Sculpted V-Neck Open Varsity Hood (left & right lapels curving down to a neat front V + plush rear hood!)
hood_arch = [
    (-0.042, 0.112, 0.684), (-0.125, 0.082, 0.704), (-0.192, 0.005, 0.716),
    (-0.165, -0.115, 0.714), (0.0, -0.155, 0.712), (0.165, -0.115, 0.714),
    (0.192, 0.005, 0.716), (0.125, 0.082, 0.704), (0.042, 0.112, 0.684),
]
tube(hood_arch, [0.028, 0.042, 0.050, 0.054, 0.056, 0.054, 0.050, 0.042, 0.028], blue, 14)
egg((0, -0.136, 0.682), (0.186, 0.108, 0.076), blue, 24, 12, 0.85)

for s in (-1, 1):
    # White hoodie drawstrings with royal-blue cord tips
    line([(s * 0.054, 0.126, 0.686), (s * 0.052, 0.146, 0.630)], 0.0065, white)
    egg((s * 0.052, 0.147, 0.623), (0.0085, 0.0085, 0.0115), blue, 10, 6)
    # Backpack shoulder straps + dark-blue buckles
    tube(
        [
            (s * 0.106, -0.188, 0.640),
            (s * 0.122, -0.078, 0.712),
            (s * 0.135, 0.052, 0.688),
            (s * 0.142, 0.114, 0.632),
            (s * 0.150, 0.123, 0.558),
            (s * 0.166, 0.082, 0.462),
        ],
        0.021,
        blue,
        10,
    )
    egg((s * 0.146, 0.135, 0.590), (0.021, 0.010, 0.020), deep, 10, 6, 0.42)

seal(0.0, 0.144, 0.546, 0.085, 1, white, deep)

# Rounded Royal-Blue Backpack (single smooth outer shell per tier so zero Z-fighting!)
egg((0, -0.205, 0.552), (0.162, 0.088, 0.144), deep, 24, 12, 0.42)
for side in (-1,1):
    tube([(side*x,y,z) for x,y,z in [(.137,-.253,.46),(.137,-.264,.585),(.119,-.263,.647),(.082,-.261,.667),(.0,-.259,.669)]],.0065,wing_light,7)
    egg((side*.133,-.271,.577),(.008,.008,.021),ice,8,6,.45)
egg((0, -0.282, 0.534), (0.118, 0.034, 0.100), deep, 24, 12, 0.54)
egg((0, -0.292, 0.536), (0.112, 0.028, 0.094), blue, 24, 12, 0.54)
seal(0.0, -0.321, 0.538, 0.074, -1, blue, white)
for s in (-1, 1):
    egg((s * 0.154, -0.198, 0.506), (0.027, 0.062, 0.056), deep, 14, 8, 0.60)
    egg((s * 0.156, -0.204, 0.544), (0.029, 0.058, 0.010), sky, 12, 6, 0.60)


# ===========================================================================
# 4. SEAMLESS LIMBS (Stepped Radii = Zero Z-Fighting!), PANTS & SNEAKERS
# ===========================================================================
for s in (-1, 1):
    side = '.L' if s < 0 else '.R'

    # Smooth Upper Arm with stepped-radius varsity stripes (no coplanar overlap!)
    mesh.bone = 'Arm' + side
    a = Vector((s * 0.176, 0.0, 0.634))
    b = Vector((s * 0.244, 0.008, 0.542))
    d = Vector((s * 0.300, 0.032, 0.460))
    egg(a, (0.064, 0.068, 0.064), white, 18, 12)
    tube([a, b], [0.065, 0.065], white, 20)
    # Slightly raised sky-blue varsity stripe band around mid-upper-arm (zero Z-fighting!)
    tube([a.lerp(b, 0.30), a.lerp(b, 0.66)], [0.0675, 0.0675], sky, 20)

    mesh.bone = 'Forearm' + side
    egg(b, (0.063, 0.063, 0.063), white, 16, 10)
    tube([b, d], [0.065, 0.057], white, 20)
    # Raised royal-blue lower sleeve band + snug deep-blue wrist cuff
    tube([b.lerp(d, 0.48), b.lerp(d, 0.85)], [0.067, 0.064], blue, 20)
    tube([b.lerp(d, 0.85), d], [0.0645, 0.058], deep, 20)

    mesh.bone = 'Hand' + side
    egg((s * 0.320, 0.038, 0.440), (0.047, 0.043, 0.044), skin, 18, 12, 0.85, (0, s * 0.48, 0))
    egg((s * 0.298, 0.070, 0.432), (0.019, 0.019, 0.025), skin, 12, 8)

    # Smooth Track Pants (joint spheres slightly smaller than tube radii -> 100% seamless!)
    mesh.bone = 'Hips'
    egg((s * 0.076, 0.0, 0.404), (0.106, 0.110, 0.068), blue, 18, 10)

    mesh.bone = 'Thigh' + side
    tube([(s * 0.092, 0.0, 0.406), (s * 0.114, 0.0, 0.268)], [0.091, 0.084], blue, 20)
    line([(s * 0.178, 0.0, 0.398), (s * 0.195, 0.0, 0.272)], 0.011, white)
    if s > 0:
        panel(
            [
                (0.078, 0.312), (0.112, 0.356), (0.128, 0.334), (0.142, 0.348), (0.168, 0.312),
                (0.150, 0.312), (0.140, 0.323), (0.126, 0.312), (0.112, 0.332), (0.096, 0.312),
            ],
            0.093,
            0.005,
            white,
        )

    mesh.bone = 'Shin' + side
    egg((s * 0.114, 0.0, 0.266), (0.081, 0.083, 0.072), blue, 16, 10)
    tube([(s * 0.114, 0.0, 0.266), (s * 0.125, 0.0, 0.150)], [0.084, 0.077], blue, 20)
    line([(s * 0.195, 0.0, 0.268), (s * 0.201, 0.0, 0.168)], 0.010, white)
    egg((s * 0.125, 0.0, 0.166), (0.083, 0.088, 0.028), deep, 18, 8, 0.72)

    # Proportionate White-and-Blue Sneakers (clean non-overlapping sole & midsole!)
    mesh.bone = 'Foot' + side
    fx = s * 0.126
    egg((fx, 0.034, 0.018), (0.105, 0.152, 0.018), navy, 22, 8, 0.56)
    egg((fx, 0.034, 0.042), (0.106, 0.154, 0.026), white, 22, 8, 0.58)
    egg((fx, 0.022, 0.090), (0.094, 0.134, 0.062), blue, 22, 12, 0.72)
    egg((fx, 0.116, 0.076), (0.080, 0.070, 0.044), white, 20, 10, 0.74)
    egg((fx, 0.056, 0.136), (0.066, 0.068, 0.034), white, 18, 10)
    for j in (0, 1):
        line([(fx + q, 0.095 + j * 0.021, 0.148 - j * 0.013 - 2.6 * q * q) for q in (-0.046, -0.023, 0.0, 0.023, 0.046)], 0.0062, white)
    egg((fx + s * 0.095, 0.026, 0.094), (0.006, 0.031, 0.031), white, 16, 8)
    egg((fx + s * 0.099, 0.026, 0.094), (0.005, 0.022, 0.022), blue, 16, 8)
    egg((fx + s * 0.102, 0.026, 0.094), (0.004, 0.013, 0.013), ice, 12, 6)


# ===========================================================================
# 5. ARMATURE RIG & 6 EXPRESSIVE ANIMATION CLIPS
# ===========================================================================
# Taper head and temple accessories together, including the blink group.
for bone in ('Head','Blink'):
    for i in mesh.groups[bone]:
        x,y,z=mesh.v[i]
        mesh.v[i]=(x*.931,y*.92,z)
body = mesh.finish('GongXiaoShu')
arm = bpy.data.armatures.new('Humanoid')
rig = add_obj('IP_Rig', arm)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')


def joint(name, p, h, parent=None):
    b = arm.edit_bones.new(name)
    b.head = p
    b.tail = Vector(p) + Vector((0, 0, h))
    if parent:
        b.parent = arm.edit_bones[parent]


joint('Root', (0, 0, 0), 0.115)
joint('Hips', (0, 0, 0.395), 0.076, 'Root')
joint('Spine', (0, 0, 0.448), 0.218, 'Hips')
joint('Neck', (0, 0, 0.688), 0.054, 'Spine')
joint('Head', (0, 0, 0.748), 0.45, 'Neck')
joint('Blink', (0, 0.295, 0.928), 0.068, 'Head')
for s, sf in [(-1, '.L'), (1, '.R')]:
    joint('Shoulder' + sf, (s * 0.106, 0, 0.658), 0.055, 'Spine')
    joint('Arm' + sf, (s * 0.176, 0, 0.634), -0.092, 'Shoulder' + sf)
    joint('Forearm' + sf, (s * 0.244, 0.008, 0.542), -0.082, 'Arm' + sf)
    joint('Hand' + sf, (s * 0.300, 0.032, 0.460), -0.044, 'Forearm' + sf)
    joint('Thigh' + sf, (s * 0.092, 0, 0.406), -0.140, 'Hips')
    joint('Shin' + sf, (s * 0.114, 0, 0.266), -0.128, 'Thigh' + sf)
    joint('Foot' + sf, (s * 0.126, 0, 0.138), 0.092, 'Shin' + sf)

bpy.ops.object.mode_set(mode='OBJECT')
body.parent = rig
mod = body.modifiers.new('Skin', 'ARMATURE')
mod.object = rig
rig.animation_data_create()
scene = bpy.context.scene
scene.frame_start = 1

clips = {'Idle': 90, 'Walk': 32, 'Run': 22, 'Jump': 32, 'Fly_Idle': 64, 'Fly_Move': 40}
for name, length in clips.items():
    act = bpy.data.actions.new(name)
    rig.animation_data.action = act
    blink = rig.pose.bones['Blink']
    for frame, scale in ([(1, 1), (62, 1), (64, 0.08), (65, 0.08), (68, 1), (91, 1)] if name == 'Idle' else [(1, 1), (length + 1, 1)]):
        blink.scale = (1, scale, 1)
        blink.keyframe_insert('scale', frame=frame)
    for i in range(17):
        t = i / 16
        phi = 2 * pi * t
        f = 1 + round(t * length)

        def pose(bn, x=0, y=0, z=0, lift=0):
            pb = rig.pose.bones[bn]
            basis = pb.bone.matrix_local.to_3x3()
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (basis.inverted() @ Euler(tuple(map(radians, (x, y, z)))).to_matrix() @ basis).to_quaternion()
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if bn == 'Hips':
                pb.location = basis.inverted() @ Vector((0, 0, lift))
                pb.keyframe_insert('location', frame=f)

        run = name == 'Run'
        moving = run or name == 'Walk'
        jump = name == 'Jump'
        fly = name.startswith('Fly')
        forward = name == 'Fly_Move'
        swing = sin(phi)
        up = sin(pi * t) if jump else 0
        lean = (-13 if run else -4.5) if moving else (-30 if forward else -6 * up)
        bob = (0.048 if run else 0.024) * abs(swing) if moving else (0.028 if fly else 0.006) * swing
        pose('Hips', lean, 0, 0, bob - 0.018 * up)
        pose('Spine', -3 if run else 0, 0, (-8 if run else -5) * swing if moving else 0)
        pose('Head', -lean * 0.76 + (2.0 * swing if not moving else 0), 2.4 * sin(phi) if name == 'Idle' else 0, 4 * swing if moving else 0)
        for s, sf in [(-1, '.L'), (1, '.R')]:
            val = s * swing
            if moving:
                a_ang = -val * (54 if run else 36)
                b_ang = 40 if run else 18
                thigh = val * (54 if run else 34) - lean * 0.6
                shin = -(52 if run else 30) * max(0, -s * cos(phi))
                spread = 3
            elif jump:
                a_ang = 52 * up
                b_ang = 20 * up
                thigh = (42 if s > 0 else 10) * up
                shin = -40 * up
                spread = -14 * up
            elif fly:
                a_ang = -32 if forward else 6 * swing
                b_ang = 12
                spread = -34 if forward else -12 + 4 * swing
                thigh = -18 + s * 5 * swing if forward else 7 + s * 4 * swing
                shin = -16
            else:
                a_ang = 3.5 * swing
                b_ang = 10
                thigh = shin = 0
                spread = 10 + 1.8 * swing
            pose('Arm' + sf, a_ang, s * spread, 0)
            pose('Forearm' + sf, b_ang)
            pose('Thigh' + sf, thigh)
            pose('Shin' + sf, shin)
            pose('Foot' + sf, (-thigh - shin - lean) * 0.78 if moving else (25 if fly else 0))
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.extrapolation = 'NOTHING'
    track.mute = True
    rig.animation_data.action = None

for p in rig.pose.bones:
    p.matrix_basis = Matrix.Identity(4)
scene.frame_end = 91
scene.frame_set(1)
rig.show_in_front = False
arm.display_type = 'STICK'
doc = export('characters/ip_character.glb', [rig, body], True)
assert set(clips) == set(a['name'] for a in doc['animations'])
assert len(doc['skins']) == 1
for track in rig.animation_data.nla_tracks:
    track.mute = track.name != 'Idle'
scene.frame_set(1)
save('ip_character')
