import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Compass, Minus, Plus, Search, X } from 'lucide-react'
import type { Atlas, Place } from './physics'
import { fullURL } from './delivery'

// SVG-only fallback. An unlocated record can be read, but never moves the marker.
export default function Lite({ data, reason }: { data: Atlas; reason?: string }) {
  const [selected, select] = useState<Place>(data.places[0])
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const map = useRef<SVGSVGElement>(null)
  const pos = useRef({x: 4.35, y: 24})
  const drag = useRef<{x:number; y:number; id:number} | null>(null)
  const go = (p: Place) => {
    select(p)
    setOpen(false)
    if (!p.unlocated) {
      pos.current = {x:p.anchor[0], y:-p.anchor[1]}
      update()
    }
  }
  function update() {
    if (!map.current) return
    const {width,height} = map.current.getBoundingClientRect()
    const {x,y} = pos.current
    const scale = 435 / Math.max(1,Math.min(width,height)) / zoom
    map.current.setAttribute('viewBox', [x-width*scale/2,y-height*scale/2,width*scale,height*scale].join(' '))
    map.current.querySelector('#me')?.setAttribute('transform','translate('+x+' '+y+') scale('+scale+')')
  }
  function walk(dx:number,dy:number) {
    const p = pos.current
    p.x = Math.max(-430, Math.min(470, p.x+dx))
    p.y = Math.max(-1055, Math.min(78, p.y+dy))
    update()
    let dist = Infinity, near = data.places[0]
    for (const q of data.places) if (!q.unlocated) {
      const d = Math.hypot(p.x-q.anchor[0],p.y+q.anchor[1])
      if (d < dist) { near = q; dist = d }
    }
    select(near)
  }
  useEffect(() => {
    const resize = () => update()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
      if (open || e.altKey || e.metaKey || e.ctrlKey) return
      const i = ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','KeyW','KeyD','KeyS','KeyA'].indexOf(e.code)
      if (i < 0) return
      e.preventDefault()
      walk([0,1,0,-1][i%4]*9/zoom,[-1,0,1,0][i%4]*9/zoom)
    }
    update()
    window.addEventListener('resize',resize)
    window.addEventListener('keydown',key)
    return () => {window.removeEventListener('keydown',key); window.removeEventListener('resize',resize)}
  }, [open,zoom])
  const points = (p:number[][]) => p.map(([x,y]) => x+','+(-y)).join(' ')
  const layers = useMemo(() => <>
    <polygon points={points(data.boundary || [])} fill="#dfefd9" stroke="#75aa82" strokeWidth="2" strokeDasharray="7 4"/>
    {data.roads.map((r,i) => <polyline key={i} points={points(r)} fill="none" stroke="white" strokeLinecap="round" strokeLinejoin="round" strokeWidth={i===0?14:7}/>)}
    {data.places.filter(p=>!p.unlocated && p.outline).map(p=>
      <polygon key={p.id} points={points(p.outline!)} fill={p.outlineKind==='osm_land'?'#9dd2a7':p.outlineKind==='illustrative_poi'?'#b0bbc7':'#84a4bc'} stroke="#fff" strokeWidth="1.5"/>)}
    {data.places.filter(p=>!p.unlocated && p.outlineKind!=='indoor' && p.outlineKind!=='overlap_candidate').map(p=>
      <g key={p.id} transform={'translate('+p.anchor[0]+' '+(-p.anchor[1])+')'} onClick={()=>go(p)} style={{cursor:'pointer'}}>
        <circle r="6" fill="#1463cf" stroke="white" strokeWidth="2"/>
        <text y="-12" textAnchor="middle" stroke="#f7fbff" strokeWidth="4" paintOrder="stroke" fontSize="12" fontWeight="700" fill="#1c3f60">
          {p.name.replace('崇德公寓','崇德').replace('号楼','')}
        </text>
      </g>)}
    </>,[data,zoom])
  return <main className="lite" data-mode="2d" data-location={selected.id}>
    <div className="liteTop">
      <div><strong>工小书 · 校园地图</strong><small>{reason || '二维轻量版 · 北向上'}</small></div>
      <a href={fullURL()}>进入 3D <ArrowUpRight size={16}/></a>
    </div>
    <svg ref={map} aria-label="二维校园漫游地图" onPointerDown={e=>{
      if (drag.current) return
      drag.current = {x:e.clientX,y:e.clientY,id:e.pointerId}
    }} onPointerMove={e=>{
      const d=drag.current
      if (!d || d.id !== e.pointerId) return
      if (Math.hypot(d.x-e.clientX,d.y-e.clientY) < 3) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const scale = e.currentTarget.viewBox.baseVal.width / Math.max(1,e.currentTarget.clientWidth)
      walk((d.x-e.clientX)*scale,(d.y-e.clientY)*scale)
      d.x=e.clientX; d.y=e.clientY
    }} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null} onPointerLeave={()=>drag.current=null}>
      {layers}
      <g id="me" pointerEvents="none">
        <circle r="16" fill="#ffb43e" opacity=".45"/>
        <path d="M0 -12 10 9 0 5 -10 9Z" fill="#f49316" stroke="white" strokeWidth="2.5"/>
      </g>
    </svg>
    <aside className="liteTools">
      <button onClick={()=>setOpen(true)}><Search size={17}/>名录</button>
      <button aria-label="放大" onClick={()=>setZoom(Math.min(2.6,zoom*1.35))}><Plus size={18}/></button>
      <button aria-label="缩小" onClick={()=>setZoom(Math.max(.45,zoom/1.35))}><Minus size={18}/></button>
    </aside>
    <div className="liteFoot">
      <b><Compass size={17}/>{selected.name} · {selected.unlocated?'[待核实] 暂无坐标':selected.zone}</b>
      <p>{selected.info} {selected.outlineKind==='illustrative_poi'?'建筑轮廓 [待核实]':''}</p>
      <small>拖动地图或按 WASD 移动 · 点蓝标查看地点</small>
      <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · 位置仅供参考</small>
    </div>
    {open && <div className="shade"><section className="dialog directory" role="dialog">
      <button className="close" aria-label="关闭" onClick={()=>setOpen(false)}><X size={18}/></button>
      <h2>校园名录</h2>
      <label className="dirSearch"><Search size={18}/><input type="search" placeholder="搜索地点或编号" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="dirList">{data.places.filter(p=>(p.id+p.name+(p.id==='H02'?'快递站':'')+(p.parts||p.access||[]).map(x=>x.label).join('')).toLowerCase().includes(query.trim().toLowerCase())).map(p=>
        <button key={p.id} className="dirItem" onClick={()=>go(p)}>{p.id}　{p.name}{p.unlocated?' [待核实]':''}</button>)}</div>
    </section></div>}
  </main>
}
