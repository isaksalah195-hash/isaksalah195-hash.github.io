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
