"""Street-level reconstructions based on the supplied photographs and gym walk.
All dimensions / orientations are visual approximations in local metres.
The OSM footprint and the two service POIs keep their archive identities.
"""
from math import atan2, cos, sin, pi, hypot, ceil

ZINC = 'BEC6CC_metal'
INK = '364047_metal'
SILL = 'E6E4DB_stone'
PALE = 'E0E3E4_coating'
GLASS = '67818B_glass'
DOOR = '2E454E_glass'
SLATE = '54585B_granite'
STEP = 'B9B7AF_granite'
PEARL = 'F6ECD2_stone'
BRICK = 'A05249_redwall'
CHERRY = 'AB293C_lacquer'
BLUE = '1376A6_metal'
SKY = '3A9BCC_metal'
WARM = 'FAE5B0_lamp'
BUFF = 'E4CCA0_stucco'


class Frame:
    """Local x along facade, +y into the building. Sign fronts face -y."""
    def __init__(self, b, solid, ground, origin, az=0):
        self.b, self.s, self.g = b, solid, ground
        self.x, self.y, self.z = origin
        self.az, self.c, self.d = az, cos(az), sin(az)

    def pos(self, x, y, z=0):
        return self.x+x*self.c-y*self.d, self.y+y*self.c+x*self.d, self.z+z

    def box(self, x, y, z, w, d, h, m, stop=False):
        p = self.pos(x, y, z)
        self.b.box(p, (w,d,h), m, self.az)
        if stop:
            self.s.box(p, (w,d,h), SLATE, self.az)

    def sign(self, label, x, y, z, width, m, font, depth=.018):
        self.b.text(label, *self.pos(x,y,z), width, m, -1, depth, font, self.az)

    def rod(self, p, q, r=.04, m=ZINC):
        self.b.tube([self.pos(*p), self.pos(*q)],r,m,7)

    def floor(self, x, w, start, end, low, high):
        pts = [self.pos(x+i*w/2,t,z) for i,t,z in
               [(-1,start,low),(1,start,low),(1,end,high),(-1,end,high)]]
        self.g.push(pts, [(0,1,2),(0,2,3)], '888888')

    def slope(self, x, w, y0, y1, z0, z1, thickness, mat, block=False):
        rings = [[self.pos(x+i*w/2,t,z+a) for i,t,z in
                  [(-1,y0,z0),(1,y0,z0),(1,y1,z1),(-1,y1,z1)]]
                 for a in (-thickness,0)]
        self.b.loft(rings, mat)
        if block:
            self.s.loft(rings, SLATE)

    def stair(self, x, w, y0, y1, z0, z1, count, rail='stone'):
        self.floor(x,w,y0,y1,z0,z1)
        dy, dz = (y1-y0)/count, (z1-z0)/count
        for i in range(count):
            y, z = y0+dy*(i+.5), z0+dz*(i+.5)
            self.box(x,y,z-dz*.5-.055,w,dy+.012,dz+.11,STEP)
            self.box(x,y-dy*.49,z-.037,w,.035,.072,SLATE)
        for side in (-1,1):
            u = x+side*(w*.5-.10)
            stone = rail=='stone'
            self.slope(u,.26,y0,y1,z0+.27,z1+.27,.62,PEARL if stone else BUFF,True)
            self.slope(u,.18,y0,y1,z0+1.02,z1+1.02,.15,PEARL if stone else ZINC)
            n = ceil((y1-y0)/(.49 if stone else 1.45))
            for i in range(n+1):
                k = i/n
                wide = i%4==0 or i==n
                y, z = y0+k*(y1-y0), z0+k*(z1-z0)
                w1 = (.23 if wide else .10) if stone else .062
                self.box(u,y,z+.60,w1,w1,1.02 if wide else .73,PEARL if stone else ZINC)
                if wide and stone:
                    self.b.disk(self.pos(u,y,z+1.16),.15,.14,PEARL,8,.087)

    def glazing(self,x,y,z,w,h,panes,material=GLASS,frame=ZINC):
        self.box(x,y,z,w+.19,.14,h+.20,INK)
        self.box(x,y-.086,z,w,.06,h,material)
        for n in range(panes+1):
            self.box(x+w*(n/panes-.5),y-.14,z,.066,.07,h+.04,frame)
        self.box(x,y-.14,z+.20*h,w,.08,.065,frame)
        self.box(x,y-.115,z-h/2,w+.22,.25,.095,frame)


def sixian(b,solid,ground,height,poly,font):
    # Preserve the surveyed orientation. Podium fills the plan and the upper mass steps back.
    (x,y),(u,v)=poly[1:3]
    az=atan2(v-y,u-x)
    w=hypot(u-x,v-y)
    base=max(height(*p) for p in poly)+.09
    f=Frame(b,solid,ground,((x+u)/2,(y+v)/2,base),az)
    box=f.box
    h=29.65
    bottom=min(height(*p) for p in poly)-1.3
    b.prism(poly,bottom,base+.45,SLATE)
    b.prism(poly,base+.45,base+8.9,BRICK)
    solid.prism(poly,bottom,base+8.95,SLATE)
    box(0,17.88,8.96,w+.35,36,.23,SILL)
    box(-1.5,18.4,(9+h)/2,37,24,h-9,BRICK,True)
    box(-1.5,18.4,h+.07,37.42,24.42,.20,SILL)
    box(-1.5,18.4,h+.22,36.85,23.86,.13,'848E90_membrane')
    # Raised stair cores, twin bands at each slab and a recessed roof monitor.
    for xx,yy,depth,cap in [(-19,18.8,25.6,32.9),(17.3,19.9,24,30.3)]:
        box(xx,yy,(cap+9)/2,4.6,depth,cap-9,BRICK,True)
        box(xx,yy,cap,4.8,depth+.25,.18,SILL)
        for i in range(6):
            z=9.36+i*3.97
            for off in (0,.34):
                box(xx,yy,z+off,4.67,depth+.09,.112,SILL)
    box(-4,18,h+1.12,13,9,1.97,PALE,True)
    box(-4,18,h+2.14,13.6,9.5,.22,SILL)
    for yy in (6.58,30.16):
        f.rod((-20,yy,h+.91),(16.7,yy,h+.91),.044,INK)
        for i in range(26):
            box(-19.8+i*1.45,yy,h+.53,.05,.05,.86,INK)
    for j in range(5):
        z=11.18+3.96*j
        for xwin in (-10.75,-.7):
            f.glazing(xwin,6.31,z,9.04,1.92,9,GLASS,SILL)
        # The pale horizontal ledges cast real shadows on both window banks.
        for zp,d in ((z-1.11,.92),(z+1.18,1.38)):
            box(-5.7,6.39-d*.5,zp,20.87,d,.185,SILL)
            box(-5.7,6.47-d,zp-.136,20.87,.16,.112,SLATE)
        box(-5.72,6.10,z,.81,.64,2.13,BRICK)
        box(14.34,6.21,z-1.44,3.55,.52,.093,SILL)
        for xx in (-12,-4,4,12):
            box(xx,30.47,z,6.76,.21,2.15,GLASS)
            box(xx,30.64,z-1.08,7.1,.42,.16,SILL)
    # Silver-blue stairwell at the forward corner, divided into individual panes.
    box(8.76,6.05,19.28,7.13,.79,20.46,'91AAB2_glass')
    for i in range(7):
        box(5.2+i*1.184,5.605,19.28,.070,.098,20.58,'576872_metal')
    for i in range(16):
        box(8.76,5.59,9.1+i*1.36,7.21,.095,.063,'576872_metal')
    for xfin in (4.65,13.04):
        box(xfin,6.06,19.54,1.03,1.02,21.13,BRICK)
        for i in range(5):
            box(xfin,5.525,9.72+i*3.96,1.06,.061,.09,SILL)
    for side in (-1,1):
        outer=-21.33 if side<0 else 19.63
        for i in range(5):
            z=11.18+i*3.96
            for yy in (13.7,22.25):
                box(outer,yy,z,.16,7.5,1.86,GLASS)
                for k in range(7):
                    box(outer+side*.1,yy+(k-3)*1.23,z,.1,.067,1.86,SILL)
            for offset in (-1.04,1.19):
                box(outer+side*.34,18,z+offset,.92,16.98,.18,SILL)
        for z in (2.44,6.45):
            for yy in range(3,35,5):
                box(side*(w*.5+.05),yy,z,.23,3.92,2.16,GLASS)
                box(side*(w*.5+.13),yy,z-1.12,.34,4.08,.15,PEARL)
            for xx in (-16,-8,0,8,16):
                box(xx,35.87,z,6.92,.17,2.16,GLASS)
        for xx in (-22,-16,-10,-4,17,23):
            f.glazing(xx,-.07,2.44 if side==-1 else 6.45,4.47,2,4)
    for z in (3.95,8.31,8.78):
        box(0,-.09,z,w,.20,.12,SILL)
    # High entrance. Run out to a surveyed terrain sample at the south foot.
    cx=6.5
    top=3.82
    box(cx,-2.13,top-.28,15.9,4.4,.56,STEP)
    f.floor(cx,15.9,-4.3,0,top,top)
    box(cx,-2.16,top*.45,15.8,4.25,top*.96,SLATE,True)
    f.glazing(cx,-.21,top+1.58,8.15,3.13,6,DOOR)
    for side in (-1,1):
        xx=cx+side*6.1
        b.disk(f.pos(xx,-3.39,top+1.88),.52,3.84,STEP,16)
        solid.disk(f.pos(xx,-3.39,top+1.88),.51,3.84,STEP,10)
        box(cx+side*6.84,-4.27,top+.55,2.28,.17,1.06,PEARL,True)
    box(cx,-2.38,9.36,16.31,5.23,3.73,BRICK,True)
    box(cx,-2.38,7.56,16.43,5.37,.26,SILL)
    box(cx,-2.38,11.27,16.6,5.45,.25,SILL)
    f.sign('思  贤  楼',cx,-5.18,9.93,7.75,PEARL,font,.038)
    f.sign('Sixian Building',cx,-5.12,8.48,6.23,PEARL,None,.016)
    foot=height(*f.pos(cx,-14.5)[:2])-base+.04
    f.stair(cx,11.05,-14.5,-4.3,foot,top,ceil((top-foot)/.165))
    # Cluster of vertical lamp tubes clear of the walking line.
    xx,yy=-1.37,-10.8
    z=height(*f.pos(xx,yy)[:2])-base
    b.disk(f.pos(xx,yy,z+.16),.61,.32,SLATE,12)
    solid.disk(f.pos(xx,yy,z+3.5),.52,7.1,SLATE,8)
    for n in range(9):
        ax=xx+.66*cos(n*2*pi/9)
        ay=yy+.66*sin(n*2*pi/9)
        t=7.6+(n%3)*.94
        f.rod((ax,ay,z),(ax,ay,z+t),.074,INK)
        for off in (0,-1.6):
            b.disk(f.pos(ax,ay,z+t+off),.113,1.22,WARM,8)
    return base,base+32.99

def dining(b,solid,ground,height,font):
    # F01. The entrance is on the left of the lane when facing the escalator.
    # Keep the 1F annex, fit the new gallery between the hall and CD04/CD05.
    x0,x1,y0,y1=96.,137.5,799.,851.5
    outline=[(x0,y0),(96.6,y0),(96.6,789.5),(118.6,789.5),(118.6,y0),(x1,y0),(x1,y1),(x0,y1)]
    base=max(height(*p) for p in outline)+.10
    pitch=4.25
    top=pitch*4
    grey='B2B9BF_coating'
    f=Frame(b,solid,ground,(0,0,base))
    box=f.box
    for x,u,y,v,h in [(x0,x1,y0,y1,top),(96.6,118.6,789.5,799.,5.12)]:
        mx,my=(x+u)/2,(y+v)/2
        box(mx,my,(h-1.3)/2,u-x,v-y,h+1.3,grey,True)
        box(mx,my,.22,u-x+.18,v-y+.18,.69,SLATE)
        box(mx,my,h+.07,u-x+.62,v-y+.62,.24,SILL)
        box(mx,my,h+.25,u-x-.60,v-y-.60,.28,'929BA2_membrane')
        for xx in (x,u):
            box(xx,my,h+.29,.26,v-y+.27,.54,PALE)
        for yy in (y,v):
            box(mx,yy,h+.29,u-x+.27,.26,.54,PALE)
    box(112,828,top+1.35,8,12,2.46,grey)
    box(112,828,top+2.64,8.5,12.5,.18,SILL)
    for y in (811,816,821,836,841):
        box(126,y,top+.95,3,2.1,1.17,ZINC)
        for x in (125.3,126.7):
            b.disk(f.pos(x,y,top+1.55),.54,.09,INK,10)

    def elevation(x,y,az,width,count,side=False):
        e=Frame(b,solid,ground,(x,y,base),az)
        for j in range(4):
            z=(j+.57)*pitch
            e.box(width/2,-.12,(j+1)*pitch-.14,width+.14,.32,.21,PALE)
            for i in range(count):
                t=(i+.5)*width/count
                if az==0 and t<22.64 and j==0: continue
                if side and j==0 and 15<t<25: continue
                if side and j==3 and 26<t<32: continue
                ribbon=side and (i in (2,3,4,5,6,7,8,9))
                e.glazing(t,-.04,z,width/count-(.5 if ribbon else 2.08),
                          2.37 if ribbon else 2.08,3 if ribbon else 2,GLASS,INK)
        for i in range(count+1):
            t=i*width/count
            if side and i in (4,5,7): continue
            if i%3==0 or i==count:
                e.rod((t,-.26,.06),(t,-.26,top),.081,PALE)
                for z in range(2,17,4):
                    e.box(t,-.27,z,.23,.22,.099,ZINC)
            if i in (1,8):
                e.box(t,-.15,8.54,.39,.31,16.9,INK)
        for i in (1,3):
            for j in range(4):
                e.box(width/count*i,-.17,3.41+j*.105,1.08,.14,.054,SLATE)
    elevation(x0,y0,0,x1-x0,10)
    elevation(x1,y0,pi/2,y1-y0,12,True)
    elevation(x1,y1,pi,x1-x0,10)
    elevation(x0,y1,-pi/2,y1-y0,12)
    # Small side dining room connected to the south wall.
    for xx in (99.24,103.44,107.64,111.84,116.04):
        f.glazing(xx,789.43,1.84,3.6,3.31,3,DOOR if xx==107.64 else GLASS)
    box(107.64,788.49,3.78,9.1,2.29,.28,PALE)
    box(107.64,787.36,4.29,9.1,.24,1.17,PALE)
    f.sign('学聚苑餐厅',107.64,787.18,4.27,4.67,INK,font)
    for xx in (103.27,112.01):
        box(xx,787.64,1.88,.21,.21,3.76,INK,True)
    # East-facing canteen entry, steel access ramp and curtain doors.
    e=Frame(b,solid,ground,(x1,819,base),pi/2)
    e.glazing(0,-.19,2.65,5.45,2.86,4,DOOR)
    e.box(0,-1.46,4.51,7.4,3.25,.30,PALE)
    e.box(0,-3.02,5.07,7.56,.24,1.34,PALE)
    e.sign('学聚苑餐厅',0,-3.20,5.08,4.76,INK,font)
    e.box(0,-.35,4.02,5.58,.18,.48,INK)
    for j in (-2,-1,1,2):
        e.box(j*1.04,-.375,2.49,.98,.072,2.44,'B7B3A6_stucco')
        e.box(j*1.04,-.423,2.69,.35,.038,.71,DOOR)
    for y in (823.3,824.5):
        box(137.93,y,1.98,.72,1.06,.85,PALE)
        box(138.31,y,1.98,.064,.76,.66,SLATE)
    e.box(0,-1.41,.38,7.88,2.84,1.62,STEP)
    e.floor(0,7.88,-2.83,0,1.18,1.18)
    e.stair(0,6.64,-5.96,-2.83,-.06,1.18,8,'steel')
    f.slope(138.77,1.94,804.8,815.1,-.06,1.18,1.56,STEP)
    f.floor(138.77,1.94,804.8,815.1,-.06,1.18)
    for z in (.53,1.03):
        f.rod((139.71,804.8,z-.06),(139.71,815.1,z+1.18),.047)
    for j in range(27):
        y=804.8+10.3*j/26
        z=1.24*j/26-.06
        f.rod((139.71,y,z),(139.71,y,z+1.03),.033 if j%4==0 else .019)
    # Independently walkable covered escalator and 4F bridge.
    x,a,d=147.2,803.,826.
    z0=height(x,a)-base+.03
    z1=3*pitch
    f.floor(x,2.84,a,d,z0,z1)
    f.floor((x1+x+1.44)/2,x+1.44-x1,d,d+4.1,z1,z1)
    f.slope(x,3.16,a,d,z0-.09,z1-.09,.72,INK,True)
    for i in range(68):
        t=(i+.5)/68
        yy=a+(d-a)*t
        zz=z0+(z1-z0)*t
        box(x,yy,zz-.096,2.58,.35,.22,SLATE)
        box(x,yy-.155,zz+.019,2.56,.032,.022,'DDBE5D_mark')
    for side in (-1,1):
        xx=x+side*1.47
        # Offsets are relative to the walkable slope. The translucent-looking
        # outer panels are opaque outside and light blue inside for mobile GPUs.
        f.slope(xx,.13,a,d,z0+3.04,z1+3.04,3.63,BLUE)
        f.slope(xx,.16,a,d,z0+.25,z1+.25,1.02,INK,True)
        f.slope(xx,.13,a,d,z0+3.01,z1+3.01,2.76,BLUE,True)
        f.rod((x+side*1.18,a,z0+.94),(x+side*1.18,d,z1+.94),.077,INK)
        f.rod((x+side*1.29,a,z0+.19),(x+side*1.29,d,z1+.19),.039,WARM)
        for yy in (809,816.8,825.8):
            h=z0+(yy-a)/(d-a)*(z1-z0)-.41
            box(xx,yy,(h-.31)*.5,.27,.41,h+.31,INK,True)
    # Ribbed arch over the incline and short level entrance.
    def arch(t,k):
        a0=pi*k/10
        return (x+1.56*cos(a0),a+t*(d-a),z0+t*(z1-z0)+2.96+.76*sin(a0))
    for i in range(10):
        ring=[arch(i/9,j) for j in range(11)]
        if i<9:
            ring2=[arch((i+1)/9,j) for j in range(11)]
            b.loft([[f.pos(*p) for p in row+[(u,v,z-.088) for u,v,z in row[::-1]]] for row in (ring,ring2)],SKY)
        b.tube([f.pos(u,v,z+.038) for u,v,z in ring],.047,ZINC,6)
        for side in (-1,1):
            box(x+side*1.54,ring[0][1],ring[0][2]-1.47,.093,.095,3.35,ZINC)
    for side in (-1,1):
        box(x+side*1.48,801.45,z0+1.5,.13,3.18,3.06,BLUE,True)
        box(x+side*1.55,799.9,z0+1.54,.1,.1,3.19,ZINC)
        f.rod((x+side*1.17,799.88,z0+.95),(x+side*1.17,a,z0+.95),.07,INK)
    box(x,801.39,z0+3.1,3.27,3.32,.21,SKY,True)
    box(x,799.79,z0+2.79,3.2,.22,.49,INK)
    box(x,799.69,z0+3.66,4.66,.27,1.09,PALE)
    f.sign('学聚苑四层',x,799.49,z0+3.69,3.88,CHERRY,font,.031)
    # Notice cases and an overhead doorway at the bridge end.
    for y in (800.76,802.18):
        box(x-1.57,y,z0+1.55,.066,1.21,1.61,PALE)
        box(x-1.61,y,z0+2.1,.042,1.11,.29,CHERRY)
        for k in range(4):
            box(x-1.61,y,z0+1.71-.17*k,.042,.82,.043,INK)
    span=x+1.54-x1
    mid=x1+span/2
    box(mid,d+2.05,z1-.29,span,4.18,.56,INK,True)
    box(mid,d+2.05,z1+3.09,span,4.24,.23,SKY,True)
    for yy,xa in ((d,x-1.47),(d+4.1,x+1.54)):
        box((x1+xa)/2,yy,z1+1.46,xa-x1,.14,3.04,BLUE,True)
        for j in range(1,ceil(xa-x1)):
            box(x1+j,yy,z1+1.5,.048,.205,3.02,ZINC)
    box(x+1.47,d+2.05,z1+1.44,.15,4.21,3.19,BLUE,True)
    e.glazing(9.05,-.08,z1+1.41,3.54,2.85,3,DOOR)
    for j in (0,1,2,3):
        box(139.1+j*2.36,d+2.05,z1+2.9,.12,2.68,.074,WARM)
    return outline,base,base+top

def service(b,solid,ground,height,font,code,cx,width):
    # The storefront assignments are indicative. Model the white panel building
    # with its blue fascia and second-floor windows, as seen from the lower street.
    f=Frame(b,solid,ground,(cx,472.75,height(cx,472)+.07))
    box=f.box
    w=width/2
    box(0,5.25,3.25,width,10.5,7.45,PALE,True)
    box(0,5.24,7.04,width+.38,10.9,.17,INK)
    box(0,5.25,7.19,width-.23,10.26,.16,'B9C0C1_membrane')
    box(0,5.24,.22,width+.1,10.57,.51,SLATE)
    count=5 if code=='H01' else 6
    for j in range(count):
        x=width*((j+.5)/count-.5)
        f.glazing(x,-.09,5.46,width/count-.62,2.19,3)
        f.glazing(x,-.18,1.43,width/count-.38,2.85,3,DOOR)
        box(x,-.50,6.72,width/count-.24,.93,.103,ZINC)
    for j in range(count+1):
        x=width*(j/count-.5)
        box(x,-.29,1.64,.25,.53,3.28,'175782_metal')
        box(x,-.05,5.39,.034,.04,3.2,ZINC)
    for side in (-1,1):
        box(side*w,2.19,5.38,.13,3.53,2.29,DOOR)
        box(side*(w+.29),2.2,6.65,.85,3.83,.12,ZINC)
        for j in range(4):
            box(side*(w+.088),.53+j*1.11,5.37,.09,.075,2.34,PALE)
        for j in range(1,7):
            if j==5 or j==6: continue
            box(side*(w+.029),5.34,j,.06,10.4,.034,ZINC)
    box(0,-.61,3.57,width+.25,1.38,1.00,BLUE)
    box(0,-1.32,4.09,width+.33,.13,.091,ZINC)
    box(0,-1.32,3.06,width+.31,.13,.081,INK)
    if code=='H01':
        f.sign('校 医 务 室',.72,-1.372,3.57,4.58,PEARL,font)
        for w1,h1 in ((.77,.24),(.24,.77)):
            box(-2.51,-1.39,3.57,w1,.10,h1,PALE)
        for j,mat in enumerate((BLUE,'558971_stucco',CHERRY)):
            box(w+.08,5.22+1.36*j,4.64,.11,1.28,1.46,mat)
            for k in range(5):
                box(w+.144,5.22+1.36*j,4.95-k*.168,.024,.94,.052,PALE)
        for j in (-1,1):
            box(3.6*j,-.38,1.54,1.35,.1,1.42,PALE)
            box(3.6*j,-.44,2.01,1.31,.05,.21,BLUE)
            for i in range(4):
                box(3.6*j,-.45,1.70-i*.16,.84,.042,.04,INK)
    else:
        f.sign('菜 鸟 驿 站',0,-1.39,3.57,5.12,PALE,font)
        # Parcel lockers, numbered slot dividers, and sorting shelves.
        for sign in (-1,1):
            xx=sign*7.
            box(xx,-.93,1.02,5.45,1.02,2.04,'DAE0DC_metal',True)
            for j in range(9):
                for k in range(4):
                    u=xx+(j-4)*.591
                    box(u,-1.46,.28+k*.493,.56,.062,.453,BLUE if j==4 else ZINC)
                    box(u+.16,-1.50,.32+k*.493,.12,.035,.052,INK)
            box(xx,-1.51,1.22,.46,.05,.62,DOOR)
    return f.z, f.z+7.25


def street(b,solid,ground,height):
    # The upper and lower street share the terrain grid. Exact corner elevations
    # at 472/480/484/492 make each staircase navigable in both directions.
    f=Frame(b,solid,ground,(0,0,0))
    box=f.box
    for x in (40.3,51.7):
        for start,end in ((472,480),(484,492)):
            # Raise fronts above the sloping grass mesh by half a riser.
            z0,z1=height(x,start)+.09,height(x,end)+.09
            f.stair(x,9.35,start,end,z0,z1,20,'steel')
            for xx in (x-2.12,x+2.12):
                solid.loft([[(xx+dx,t,z+h) for dx,t,z in
                            ((-.048,start,z0),(.048,start,z0),(.048,end,z1),(-.048,end,z1))]
                           for h in (-.11,1.02)],INK)
                for h in (.63,.98):
                    f.rod((xx,start,z0+h),(xx,end,z1+h),.047)
                for j in range(6):
                    z=z0+(z1-z0)*j/5
                    f.rod((xx,start+j*1.6,z),(xx,start+j*1.6,z+.99),.043)
            for s in (-1,1):
                xx=x+s*4.7
                f.slope(xx,.42,start,end,z0+.83,z1+.83,1.08,BUFF,True)
                f.slope(xx,.46,start,end,z0+.88,z1+.88,.064,PEARL)
        box(x,482,height(x,482)+.06,9.36,4.04,.092,STEP)
        f.floor(x,9.36,480,484,height(x,482)+.09,height(x,482)+.09)
    for xx,w in ((34.4,1.87),(46,1.74),(57.57,1.73)):
        for j in range(20):
            y=472.5+j
            z=height(xx,y)
            box(xx,y,z+.27,w,1.03,1.04,BUFF,j%2==0)
            box(xx,y,z+.81,w-.25,1.04,.33,'507239_grass')
            b.egg((xx,y,z+1.01),(.66,.74,.29),'446839_grass',8,4)
    # Panelled retaining wall to the east of the shops and the upper tree strip.
    for a,end in ((-29,-7),(15,33)):
        x=(a+end)/2
        z=height(x,492)
        box(x,487.62,z-1.84,end-a,8.78,3.71,STEP,True)
        f.floor(x,end-a,483.28,492,z+.018,z+.018)
    for lo,hi in ((-46,-29.08),(-6.97,14.98),(58.6,69.4)):
        xx=(lo+hi)/2
        z=height(xx,472)
        box(xx,482,z+2.97,hi-lo,19.9,6.29,BUFF,True)
        box(xx,482,z+6.32,hi-lo,20,.19,STEP,True)
        f.floor(xx,hi-lo,472,492,z+6.42,z+6.42)
        for k in range(ceil((hi-lo)/3)):
            u=lo+(k+.5)*(hi-lo)/ceil((hi-lo)/3)
            box(u,472.02,z+2.64,2.37,.14,4.77,'BCAC92_stone')
            for j in range(2):
                center=z+1.66+j*2.34
                box(u,471.91,center,1.65,.13,1.91,'889373_grass')
                b.tube([(u+.88*cos(i*pi/10),471.77,center+.65+.56*sin(i*pi/10)) for i in range(11)],.085,SILL,6)
                for s in (-1,1):
                    f.rod((u+s*.88,471.77,center-1),(u+s*.88,471.77,center+.65),.076,SILL)
        box(xx,472.18,z+6.64,hi-lo,.32,.87,BUFF,True)
    # Small canopies and covered cycle bays on the red teaching-block side.
    for xx in (-13.,-3.5,9.,22.):
        yy=461.28
        z=height(xx,yy)
        roof=CHERRY if xx<0 else '658595_metal'
        for s in (-1,1):
            for ex in (-1,1):
                box(xx+ex*3.87,yy+s*1.42,z+1.26,.09,.09,2.61,INK,True)
        for s in (-1,1):
            f.slope(xx,8.5,yy-1.78 if s<0 else yy,yy if s<0 else yy+1.78,
                    z+(2.44 if s<0 else 3.12),z+(3.12 if s<0 else 2.44),.13,roof)
        box(xx,yy+1.78,z+2.4,8.49,.08,.29,roof)
        if xx<0:
            box(xx,yy-.69,z+1.10,7.58,.12,2.20,'CFA647_stucco',True)
            box(xx,yy+.39,z+.55,7.42,.62,1.10,PALE,True)
            for k in (-2.8,0,2.8):
                box(xx+k,yy-.57,z+1.49,1.89,.11,1.03,DOOR)
        else:
            for j in range(6):
                tx=xx-3.1+1.21*j
                box(tx,yy,z+.58,.55,1.43,.30,INK)
                box(tx,yy-.25,z+.8,.54,.84,.17,SLATE)
                for sy in (-.6,.6):
                    b.egg((tx,yy+sy,z+.28),(.12,.29,.28),INK,8,4)
                f.rod((tx,yy+.51,z+.48),(tx,yy+.79,z+1.14),.07)
                box(tx,yy+.79,z+1.14,.67,.092,.097,INK)
    for x in range(-40,70,7):
        for y in (464.26,470.24):
            z=height(x,y)+.073
            box(x,y,z,.71,.34,.046,INK)
            for j in range(-3,4):
                box(x+.085*j,y,z+.027,.035,.34,.03,ZINC)
    for x in (-34,-16,7,27,60):
        b.disk((x,467.7,height(x,467.7)+.075),.35,.032,SLATE,12)
    # Low clipped hedges along the gym road. Leave the two landings unobstructed.
    for a,end in [(-40,-8),(9,33),(58,68)]:
        for k in range(a,end,2):
            y=506.78-.032*k
            z=height(k,y)
            box(k,y,z+.19,2.02,1.36,.36,'AA8372_paver')
            box(k,y,z+.55,2.02,1.22,.54,'536C3D_grass')

