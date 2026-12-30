from pathlib import Path
import csv,json,math,collections
base=Path(__file__).resolve().parent
data=json.loads((base/'sxit-review-data-v0.3.json').read_text(encoding='utf8'))
items=data['items']
polys={v['id']:v for v in items if v['key']=='building' and v['poly']}
def inside(pt,poly):
 x,y=pt
 odd=False
 for a,b in zip(poly,poly[1:]):
  ax,ay=a;bx,by=b
  if (ay>y)!=(by>y) and x<(bx-ax)*(y-ay)/(by-ay)+ax:odd=not odd
 return odd
def distance(pt,poly):
 if inside(pt,poly):return 0.0
 px,py=pt
 best=float('inf')
 for (ax,ay),(bx,by) in zip(poly,poly[1:]):
  dx,dy=bx-ax,by-ay
  t=max(0,min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy))) if dx or dy else 0
  best=min(best,math.hypot(px-(ax+t*dx),py-(ay+t*dy)))
 return best
def target(v):
 if v['parent']:
  return next(a for a in items if a['id']==v['parent'])['pt']
 return v['pt']
out=[]
for v in items:
 if v['key']=='building':continue
 pt=target(v)
 if pt is None:
  status='缺定位，无法比对'
  near=[]
 else:
  near=sorted(((round(distance(pt,w['poly']),1),w['id'],w['name']) for w in polys.values()))
  status='候选落在轮廓内，归属待核' if near[0][0]==0 else '仅有邻近关系，归属待核'
 a=near[0] if near else ('','','')
 b=near[1] if len(near)>1 else ('','','')
 out.append({'对象ID':v['id'],'名称':v['name'],'资料类型':v['kind'],'位置来源':'沿用F05' if v['parent'] else '无' if pt is None else '档案参考点，来源见主清单','东距参考_m':pt[0] if pt else '','北距参考_m':pt[1] if pt else '','最近OSM建筑ID':a[1],'最近OSM建筑名称':a[2],'到最近轮廓_m_仅供筛查':a[0],'第二近OSM建筑ID':b[1],'到第二近轮廓_m_仅供筛查':b[0],'既有同址线索':v['compare'],'核对结论':status,'备注':'地图与POI坐标系不同，不能据距离自动归属；跨图点位有误差' if pt else '无位置，禁止自动添加建筑'})
dest=base/'参考点与OSM轮廓_核对表_v0.4.csv'
with dest.open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(out[0]));w.writeheader();w.writerows(out)
print('total',len(out),collections.Counter(a['核对结论'] for a in out))
for r in out:
 if r['对象ID'].startswith(('F','CD','SN')) or r['对象ID'] in ('R04','R04A','H08','H10','H11','H12','H13','H14','H16'):
  print(r['对象ID'],r['名称'],'->',r['最近OSM建筑ID'],r['到最近轮廓_m_仅供筛查'],r['核对结论'])
