import { Component, useEffect, useState, useCallback, useMemo, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import {
  Sun,
  Sunset,
  Moon,
  Maximize,
  Minimize,
  MapPin,
  Flame,
  LibraryBig,
  Landmark,
  ChevronRight,
  Navigation2,
  Plane,
  MoveUpRight,
  ArrowLeft,
  X,
  Keyboard,
  PersonStanding,
  Eye,
  Orbit,
  ArrowUpRight,
  MousePointer2,
  Sparkles,
  Clapperboard,
  Search,
  Trophy,
  Trees,
  Building2,
  Utensils,
  Award,
  Compass,
  Bus,
  CheckCircle2,
} from 'lucide-react'
import * as T from 'three'
import { Game, loadGame, clips, day, type Panel, type Screen } from './game'
import { type Clip, type Place } from './physics'
import World from './World'
import { Tour } from './Tour'
import { nextScale, qualityLabels, renderRatio, type Quality } from './performance'
import {
  CAMPUS_STAMPS,
  loadSavedStamps,
  saveStamps,
  playStampChime,
  type CampusStamp,
} from './gameplay'
import './style.css'

function Mark() {
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden>
      <rect width="48" height="48" rx="15" fill="#1368e5" />
      <path d="M7 31 19 13l5 7 5-7 12 18-12-10-5 5-5-5Z" fill="white" />
      <path
        d="M7 33q10-3 17 1 7-4 17-1M12 37q6-1 12 1 6-2 12-1"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="24" cy="10" r="2.2" fill="#ffda76" />
    </svg>
  )
}

const featuredIcons: Record<string, typeof Landmark> = {
  G01: Landmark,
  L01: Flame,
  L03: LibraryBig,
  B04: Trophy,
  L02: Trees,
  R04: Building2,
  F01: Utensils,
}
const featuredRouteIds = ['G01', 'L03', 'B04', 'L02', 'F01']
const lighting = [Sun, Sunset, Moon]
const names = ['待机', '步行', '跑步', '跳跃', '悬停', '飞行']
const hud0: Screen = {
  x: 4.35,
  n: -24,
  h: 0,
  angle: 0,
  anim: 'Idle',
  fly: false,
  near: 'G01',
  hover: '',
  km: 25,
}

const outlineLabel: Record<string, string> = {
  osm: 'OSM 建筑轮廓',
  relation_candidate: 'OSM 关系候选外环 [待核实]',
  osm_land: 'OSM 场地边界',
  illustrative_poi: '档案参考点示意体块 [外廓待核]',
  indoor: '楼内同址场所（不重复计栋）',
  overlap_candidate: '同址/邻近候选（不重复计栋）',
  unlocated: '待定位档案（未创建楼体）',
}

const categoryTabs = [
  { key: 'all', label: '全部' },
  { key: '教学', label: '教学实训' },
  { key: '体育图书', label: '图书体育' },
  { key: '景观入口', label: '入口景观' },
  { key: '居住区', label: '学生公寓' },
  { key: '食堂配套', label: '食堂配套' },
  { key: 'gap', label: '待定位' },
]

function matchCategory(p: Place, cat: string) {
  if (cat === 'all') return true
  if (cat === 'gap') return !!p.unlocated
  if (p.unlocated) return false
  if (cat === '教学') return ['教学区', '教学科研', '实验实训', '行政治理'].includes(p.zone)
  if (cat === '体育图书') return ['图书与学习', '体育运动', '阅读与交流'].includes(p.zone)
  if (cat === '景观入口') return ['校园入口', '校园景观'].includes(p.zone)
  if (cat === '居住区') return p.zone === '居住区'
  if (cat === '食堂配套') return ['食堂餐饮', '后勤配套', '配套设施'].includes(p.zone)
  return true
}

function MapView({
  game,
  view,
  full = false,
  onPick,
}: {
  game: Game
  view: Screen
  full?: boolean
  onPick?: (id: string) => void
}) {
  const vb = full ? '-415 -1050 885 1135' : [view.x - 105, -(view.n + 18) - 105, 210, 210].join(' ')
  const points = (p: number[][]) => p.map(([a, b]) => a + ',' + -b).join(' ')
  const w = full ? 2.1 : 0.96
  const layers = useMemo(
    () => (
      <>
        <rect x={-900} y={-1300} width={2000} height={1800} fill="#c7e4cf" />
        {game.data.boundary && (
          <polygon
            points={points(game.data.boundary)}
            fill="#d7eedb"
            stroke="#6aa87e"
            strokeWidth={full ? 3.2 : 1.8}
            strokeDasharray={full ? '10 6' : '5 4'}
          />
        )}
        {game.data.places
          .filter((p) => p.outline && p.outlineKind === 'osm_land')
          .map((p) => (
            <polygon
              key={p.id}
              points={points(p.outline!)}
              fill={p.id.startsWith('S') ? '#9fd3a8' : '#b4dfc0'}
              stroke="#78b88a"
              strokeWidth={1.6}
            />
          ))}
        {game.data.roads.map((p, i) => (
          <polyline
            key={i}
            points={points(p)}
            fill="none"
            stroke="#f7faf7"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeWidth={i === 0 ? 14 : 8.5}
          />
        ))}
        {/* Official map key plazas & B06 Sibian Small Ring Rotunda overlay */}
        <g opacity={0.92}>
          <rect x={15} y={-107} width={80} height={43} rx={3} fill="#ebe4d5" stroke="#d0c6b3" strokeWidth={1.2} />
          <rect x={-24} y={-425} width={214} height={24} rx={3} fill="#ebe4d5" stroke="#d0c6b3" strokeWidth={1.2} />
          <rect x={79.5} y={-350} width={16.5} height={79} fill="#ebe4d5" />
          <rect x={85.5} y={-408} width={4.5} height={40} fill="#ebe4d5" />
          <line x1={99} y1={-336} x2={150} y2={-277} stroke="#ebe4d5" strokeWidth={2.6} />
          <line x1={150} y1={-336} x2={99} y2={-277} stroke="#ebe4d5" strokeWidth={2.6} />
          <circle cx={126} cy={-307} r={11.2} fill="#ebe4d5" stroke="#9fb5c2" strokeWidth={1.6} />
          <circle cx={126} cy={-307} r={6.6} fill="#8ec6e6" stroke="#fff" strokeWidth={1.1} />
          <circle cx={126} cy={-307} r={2.8} fill="#d7c29e" />
          <circle cx={46.5} cy={-306} r={6.0} fill="#ebe4d5" stroke="#c8beab" strokeWidth={1.2} />
          <circle cx={-3.4} cy={18.5} r={3.8} fill="#7cb868" stroke="#ebe4d5" strokeWidth={1.2} />
        </g>
        {game.data.places
          .filter((p) => p.outline && p.outlineKind !== 'osm_land')
          .flatMap((p) => p.parts?.map((wing) => ({ ...p, ...wing })) ?? [p])
          .map((p) => (
            <polygon
              key={p.id}
              points={points(p.outline!)}
              fill={p.outlineKind === 'illustrative_poi' ? '#b0bcc8' : '#7f98a6'}
              stroke="#fff"
              strokeWidth={1.5}
            />
          ))}
        {game.data.route.map((r, i) => {
          const p = game.place(r.id)!
          return (
            <g
              key={r.id}
              transform={'translate(' + p.anchor[0] + ',' + -p.anchor[1] + ')'}
              style={{ cursor: onPick ? 'pointer' : 'default' }}
              onClick={onPick ? () => onPick(r.id) : undefined}
            >
              <circle
                r={full ? 15 : 6.5}
                fill={i === 1 ? '#fc845c' : i < 3 ? '#1e63dc' : '#0f8c79'}
                stroke="white"
                strokeWidth={2.4}
              />
              {full && (
                <>
                  <text fontWeight="700" fontSize="15" textAnchor="middle" fill="white" y={5}>
                    {i + 1}
                  </text>
                  <text
                    fontWeight="800"
                    fontSize="18"
                    textAnchor="middle"
                    y={-22}
                    stroke="#f5f9ff"
                    strokeWidth="5.5"
                    paintOrder="stroke"
                    fill="#153654"
                  >
                    {p.name.replace('（东体育场）', '')}
                  </text>
                </>
              )}
            </g>
          )
        })}
      </>
    ),
    [game, full, onPick],
  )
  return (
    <svg
      className="mapView"
      viewBox={vb}
      preserveAspectRatio={full ? 'xMidYMid meet' : 'xMidYMid slice'}
      aria-label="位置示意图"
    >
      {layers}
      <g
        transform={
          'translate(' +
          view.x +
          ',' +
          -view.n +
          ') rotate(' +
          (view.angle * 180) / Math.PI +
          ') scale(' +
          w +
          ')'
        }
      >
        <circle r={14} fill="#2166ff" opacity=".2" />
        <path
          d="M0 -12 9 9 0 5 -9 9Z"
          fill="#1668e9"
          stroke="white"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

function closeButton(close: () => void) {
  return (
    <button className="close" aria-label="关闭" onClick={close}>
      <X size={21} />
    </button>
  )
}

function Touch({ game, view }: { game: Game; view: Screen }) {
  const pad = useRef<HTMLDivElement>(null)
  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const rect = pad.current!.getBoundingClientRect(),
      x = e.clientX - rect.x - rect.width / 2,
      y = e.clientY - rect.y - rect.height / 2
    for (const [k, t] of Object.entries({
      KeyW: -y,
      KeyD: x,
      KeyS: y,
      KeyA: -x,
      ShiftLeft: Math.hypot(x, y) - 27,
    }))
      if (t > 10) game.nav.press(k)
      else game.nav.release(k)
    const a = Math.min(1, 32 / Math.max(1, Math.hypot(x, y)))
    pad.current!.style.setProperty('--dx', x * a + 'px')
    pad.current!.style.setProperty('--dy', y * a + 'px')
  }
  const hold = (code: string, label: string) => (
    <button
      className="touchKey"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        game.nav.press(code)
      }}
      onLostPointerCapture={() => game.nav.release(code)}
    >
      {label}
    </button>
  )
  return (
    <div className="touch">
      <div
        className="joy"
        ref={pad}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          move(e)
        }}
        onPointerMove={move}
        onLostPointerCapture={() => {
          game.nav.clear()
          pad.current?.removeAttribute('style')
        }}
      >
        <div />
      </div>
      <div className="touchMoves">
        {view.fly && hold('KeyQ', '下降')}
        {hold('Space', view.fly ? '上升' : '跳跃')}
      </div>
    </div>
  )
}

function Access({ item, onGo }: { item: Place; onGo: (id: string) => void }) {
  const entries = item.parts ?? item.access
  if (!entries) return null
  return (
    <div className="access">
      {entries.map((e) => (
        <button
          type="button"
          className="dirGo"
          key={e.id}
          title={'前往' + e.label}
          onClick={() => onGo(e.id)}
        >
          {e.label.replace('崇德', '')}
        </button>
      ))}
    </div>
  )
}

function App({ game }: { game: Game }) {
  const [screen, setScreen] = useState(hud0)
  const [panel, setPanel] = useState<Panel>('')
  const [selected, setSelected] = useState('G01')
  const [light, setLight] = useState(0)
  const [mode, setMode] = useState<Quality>('auto')
  const [level, setLevel] = useState(1)
  const [size, setSize] = useState([innerWidth, innerHeight])
  const counter = useRef<HTMLSpanElement>(null)
  const fastWindows = useRef(0)
  useEffect(() => {
    const resize = () => setSize([innerWidth, innerHeight])
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const onFps = useCallback(
    (fps: number) => {
      if (counter.current) counter.current.textContent = Math.round(fps) + ' FPS'
      if (mode !== 'auto' || (game.panel && game.panel !== 'tour')) return
      const streak = (fastWindows.current = fps >= 62 ? fastWindows.current + 1 : 0)
      setLevel((l) => nextScale(l, fps, streak >= 7 ? 4 : 0))
      if (streak >= 7) fastWindows.current = 0
    },
    [mode, game],
  )
  const [ready, setReady] = useState(false)
  const [full, setFull] = useState(false)
  const [demo, setDemo] = useState<Clip>('Idle')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('all')
  const [collectedStamps, setCollectedStamps] = useState<Set<string>>(() => loadSavedStamps())
  const [stampGuide, setStampGuide] = useState(true)
  const [stampToast, setStampToast] = useState<CampusStamp | null>(null)
  const toastTimer = useRef<number>(0)

  const onCollectStamp = useCallback((stamp: CampusStamp) => {
    setCollectedStamps((prev) => {
      if (prev.has(stamp.id)) return prev
      const next = new Set(prev)
      next.add(stamp.id)
      saveStamps(next)
      playStampChime(next.size)
      return next
    })
    setStampToast(stamp)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setStampToast(null), 4200)
  }, [])

  const loaded = useCallback(() => setReady(true), [])
  const open = useCallback(
    (kind: Panel, id?: string) => {
      if (id) setSelected(id)
      game.nav.clear()
      game.highlight('')
      game.pointer.x = 3
      game.viewDirty = true
      if (kind === 'tour') {
        game.tour.paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        game.tour.seek(0)
      }
      if (kind === 'studio') {
        game.studioAngle = 0
        game.demo = 'Idle'
        setDemo('Idle')
        game.studioDist = 2.96
      }
      if (kind === 'studio' || game.panel === 'studio') {
        game.mixer.stopAllAction()
        game.active = ''
      }
      game.panel = kind
      setPanel(kind)
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    },
    [game],
  )

  useEffect(() => {
    game.onHUD = setScreen
    game.setPanel = open
    const fullscreen = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', fullscreen)
    return () => document.removeEventListener('fullscreenchange', fullscreen)
  }, [game, open])

  const close = () => open('')
  const cycleQuality = () => {
    setMode(mode === 'auto' ? 'fast' : mode === 'fast' ? 'photo' : 'auto')
    setLevel(1)
    fastWindows.current = 0
  }
  const cycleLight = () => setLight((light + 1) % 3)
  const jump = (id: string) => {
    if (!game.go(id)) {
      setError('该档案对象暂无已核实坐标，请先查看空间核实说明')
      setTimeout(() => setError(''), 2600)
      return
    }
    close()
  }

  const filteredPlaces = useMemo(() => {
    const q = query.trim().toLowerCase()
    return game.data.places.filter((p) => {
      if (!matchCategory(p, cat)) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.parts ?? p.access)?.some(
          (a) => a.id.toLowerCase().includes(q) || a.label.toLowerCase().includes(q),
        ) ||
        (p.id === 'F01' && ('学聚苑扶梯'.includes(q) || '学聚苑侧餐厅'.includes(q))) ||
        p.zone.toLowerCase().includes(q) ||
        p.where.toLowerCase().includes(q)
      )
    })
  }, [game.data.places, query, cat])

  const studio = panel === 'studio',
    near = game.place(screen.near),
    hover = game.place(screen.hover),
    current = game.place(selected) || game.data.places[0]
  const sun = day[light],
    Sky = lighting[light]
  const loc = near || game.place(game.focus) || game.data.places[0]
  const prompt = near?.parentAssetId === hover?.id && near?.parentAssetId ? near : hover || near

  const topStops = featuredRouteIds.map((rid) => {
    const Icon = featuredIcons[rid] || MapPin
    const p = game.place(rid)
    if (!p) return null
    const shortName = p.name
      .replace('图书馆南广场', '图书馆')
      .replace('大学生双创中心', '双创中心')
      .replace('学聚苑餐厅', '学聚苑')
    return (
      <button
        key={rid}
        aria-label={'传送至' + p.name}
        onClick={() => jump(rid)}
        className={game.focus === rid && !game.overhead ? 'active' : ''}
      >
        <Icon size={16} strokeWidth={2.2} />
        {shortName}
      </button>
    )
  })

  const top = game.overhead
  const dpr = renderRatio(mode, level, size[0], size[1], devicePixelRatio)
  const pointer = !!hover
  // React's DOM overlay can update several times a second without reconfiguring WebGL.
  const viewport = useMemo(
    () => (
      <Canvas
        shadows={{ type: T.PCFShadowMap }}
        dpr={dpr}
        camera={{ near: 0.056, far: 3400, fov: 49 }}
        gl={{
          antialias: false,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: T.ACESFilmicToneMapping,
        }}
        style={{ cursor: pointer ? 'pointer' : 'grab', touchAction: 'none' }}
      >
        <World
          game={game}
          index={light}
          mode={mode}
          collectedStamps={collectedStamps}
          stampGuide={stampGuide}
          onCollectStamp={onCollectStamp}
          onFps={onFps}
          onReady={loaded}
        />
      </Canvas>
    ),
    [game, light, mode, collectedStamps, stampGuide, onCollectStamp, onFps, loaded, dpr, pointer, top, panel],
  )
  return (
    <main
      className={studio ? 'studio' : 'explore'}
      data-mode={studio ? 'studio' : top ? 'overview' : screen.anim}
      data-location={loc.id}
      data-quality={mode}
      data-pos={[screen.x, screen.h, screen.n].map((x) => x.toFixed(3)).join(',')}
    >
      {viewport}

      {!ready && <Splash />}
      {ready && panel === 'tour' && (
        <Tour
          game={game}
          mode={mode}
          light={light}
          onLight={cycleLight}
          onQuality={cycleQuality}
          onExit={close}
        />
      )}
      {ready && !studio && panel !== 'tour' && (
        <>
          <div className="hud">
            <header>
              <div className="brand paper">
                <Mark />
                <div>
                  <h1>山西工程技术学院</h1>
                  <div className="sub">
                    <span className="live" />
                    阳泉校区 · {game.data.places.length} 处档案
                    <span className="divider" />
                    <span ref={counter} className="fps" title="最近一秒的渲染帧率">
                      — FPS
                    </span>
                  </div>
                </div>
              </div>
              <nav className="paper" aria-label="地标传送">
                {topStops}
                <button
                  aria-label="打开全校地点名录"
                  title="搜索全校建筑、宿舍、食堂与场馆 (L)"
                  onClick={() => open('directory')}
                  className={panel === 'directory' ? 'active' : ''}
                >
                  <Search size={16} strokeWidth={2.3} />
                  全校名录
                </button>
              </nav>
              <div className="tools">
                <button
                  className={'paper stampBtn ' + (collectedStamps.size === CAMPUS_STAMPS.length ? 'complete' : '')}
                  aria-label="校园集章册"
                  title="工小书 · 1984 校园集章寻宝 (C)"
                  onClick={() => open('stamps')}
                >
                  <Award size={18} />
                  <span>
                    集章 {collectedStamps.size}/{CAMPUS_STAMPS.length}
                  </span>
                </button>
                <button
                  className="tourStart"
                  aria-label="校园航拍"
                  title="校园航拍 · 十二个镜头 (T)"
                  onClick={() => open('tour')}
                >
                  <Clapperboard size={17} />
                  <span>航拍</span>
                </button>
                <button
                  className="paper weather"
                  aria-label={'画质切换，当前' + qualityLabels[mode]}
                  onClick={cycleQuality}
                  title="画质切换 · 自适应 / 流畅 / 高清（环境光遮蔽、辉光、抗锯齿）"
                >
                  <Sparkles size={18} />
                  <span>{qualityLabels[mode]}</span>
                </button>
                <button className="paper weather" onClick={cycleLight} title="日景、黄昏、夜景">
                  <Sky size={20} />
                  <span>{sun.label}</span>
                </button>
                <button
                  className="paper square"
                  aria-label="操作说明"
                  title="操作说明 (H)"
                  onClick={() => open('guide')}
                >
                  <Keyboard size={21} />
                </button>
                {document.fullscreenEnabled && (
                  <button
                    aria-label={full ? '退出全屏' : '全屏'}
                    className="paper square fullscreen"
                    onClick={() =>
                      full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
                    }
                  >
                    {full ? <Minimize size={18} /> : <Maximize size={18} />}
                  </button>
                )}
              </div>
            </header>
            {!top && (
              <>
                <button onClick={() => open('map')} className="minimap" aria-label="打开路线图">
                  <MapView game={game} view={screen} />
                  <span className="north">N</span>
                  <span className="expand">
                    <MoveUpRight size={14} />
                  </span>
                  <span className="loc">
                    <MapPin size={15} fill="#1d69ea" stroke="white" />
                    {near?.name || '校园道路'}
                  </span>
                </button>
                <div className="bottom">
                  {(screen.nearShuttle || screen.ridingShuttle) && (
                    <button className="near shuttlePill" onClick={() => game.onToggleShuttle()}>
                      <Bus size={16} />
                      {screen.ridingShuttle ? '校园观光车巡游中' : '校园观光车已靠近'}
                      <span className="nearText">{screen.ridingShuttle ? '下车自由漫游' : '搭乘沿主轴观光'}</span>
                      <kbd>R</kbd>
                    </button>
                  )}
                  {prompt && !screen.ridingShuttle && (
                    <button className="near" onClick={() => open('place', prompt.id)}>
                      <MapPin size={16} />
                      {prompt.name}
                      <span className="nearText">查看介绍</span>
                      {prompt === near && <kbd>E</kbd>}
                      <ChevronRight size={15} />
                    </button>
                  )}
                  <div className="keys">
                    <span>
                      <kbd>W A S D</kbd>移动
                    </span>
                    <span>
                      <kbd>Shift</kbd>加速
                    </span>
                    <span>
                      <kbd>Space</kbd>
                      {screen.fly ? '上升' : '跳跃 / 二段跳'}
                    </span>
                    {screen.fly ? (
                      <span>
                        <kbd>Q</kbd>下降
                      </span>
                    ) : (
                      <span>
                        <kbd>C</kbd>集章寻宝
                      </span>
                    )}
                  </div>
                </div>
                <div className="actions">
                  <button className="paper avatar" onClick={() => open('studio')}>
                    <PersonStanding size={20} />
                    工小书
                  </button>
                  <button
                    className={'fly ' + (screen.fly ? 'air' : '')}
                    onClick={() => {
                      game.nav.toggle()
                      game.updateHUD()
                    }}
                  >
                    <Plane size={19} />
                    {screen.fly ? '退出飞行' : '自由飞行'}
                    <kbd>F</kbd>
                  </button>
                </div>
                {!panel && <Touch game={game} view={screen} />}
              </>
            )}
            {top && (
              <div className="returnBar">
                <button
                  className={'paper ' + (game.overheadMode === 'full' ? 'activePill' : '')}
                  onClick={() => game.setOverhead('full')}
                >
                  <Eye size={17} />
                  全校全景鸟瞰
                </button>
                <button
                  className={'paper ' + (game.overheadMode === 'south' ? 'activePill' : '')}
                  onClick={() => game.setOverhead('south')}
                >
                  <Navigation2 size={16} />
                  南门主轴鸟瞰
                </button>
                <button
                  className="paper"
                  onClick={() => {
                    game.overhead = false
                    game.viewDirty = true
                    game.updateHUD()
                  }}
                >
                  <ArrowLeft size={18} />
                  返回工小书
                </button>
              </div>
            )}
            <div className="credit">
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap contributors
              </a>{' '}
              · Terrain Tiles · ESA WorldCover 2021（CC BY 4.0）· 外围体块 [参考估算]
            </div>
          </div>
          {panel && (
            <div
              className="shade"
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) close()
              }}
            >
              <section role="dialog" aria-modal="true" className={'dialog ' + panel}>
                {closeButton(close)}
                {panel === 'place' && (
                  <>
                    <div className="tag">
                      <MapPin size={15} />
                      {current.zone}　/　{current.id}
                    </div>
                    <h2>
                      {current.name}
                      {(current.unlocated ||
                        current.outlineKind === 'illustrative_poi' ||
                        current.outlineKind === 'relation_candidate' ||
                        /^(MZ|RZ|YH|H03|H04|R02|S03)/.test(current.id)) && <small> [待核实]</small>}
                    </h2>
                    <p>{current.info}</p>
                    <Access item={current} onGo={jump} />
                    <dl>
                      <dt>位置</dt>
                      <dd>{current.where}</dd>
                      <dt>模型</dt>
                      <dd>{outlineLabel[current.outlineKind || 'osm'] || '三维地标体块'}</dd>
                      {current.floor && (
                        <>
                          <dt>楼层</dt>
                          <dd>{current.floor}</dd>
                        </>
                      )}
                      <dt>资料</dt>
                      <dd>V0.3/V0.4 空间档案{current.ref && ' · ' + current.ref}</dd>
                    </dl>
                    <div className="note">{current.note}　模型尺寸、材质与配色 [参考估算]</div>
                    <div className="placeActions">
                      {current.id === 'B04' && (
                        <button className="secondaryBtn" onClick={() => open('place', 'H16')}>
                          一层游泳馆
                        </button>
                      )}
                      {(!current.unlocated || current.compareWith) && (
                        <button className="primary" onClick={() => jump(current.id)}>
                          <Navigation2 size={16} />
                          {current.id === 'H16'
                            ? '到馆前导视点'
                            : current.unlocated
                              ? '前往关联参考点'
                              : '传送至此地点'}
                        </button>
                      )}
                      <button className="secondaryBtn" onClick={() => open('directory')}>
                        返回全校名录
                      </button>
                    </div>
                  </>
                )}
                {panel === 'directory' && (
                  <>
                    <div className="tag">
                      <Search size={16} /> 阳泉校区 · 全校 {game.data.places.length} 处空间对象
                    </div>
                    <h2>全校建筑与地址名录</h2>
                    <div className="dirSearch">
                      <Search size={16} />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="搜索楼名、编号、崇德/尚能公寓、食堂、操场、小二楼…"
                        autoFocus
                      />
                    </div>
                    <div className="dirTabs">
                      {categoryTabs.map((t) => (
                        <button
                          key={t.key}
                          className={cat === t.key ? 'active' : ''}
                          onClick={() => setCat(t.key)}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <div className="dirList">
                      {filteredPlaces.map((p) => (
                        <div key={p.id} className="dirItem">
                          <div className="dirMeta" onClick={() => open('place', p.id)}>
                            <div className="dirTitle">
                              <span className="dirId">{p.id}</span>
                              <b>{p.name}</b>
                              <span className={'dirBadge ' + (p.outlineKind || 'osm')}>
                                {p.unlocated
                                  ? '待定位'
                                  : p.outlineKind === 'illustrative_poi'
                                    ? '参考点示意'
                                    : p.outlineKind === 'indoor'
                                      ? p.id === 'H16'
                                        ? '一层同址'
                                        : '二层同址'
                                      : p.outlineKind === 'overlap_candidate'
                                        ? '同址待核'
                                        : 'OSM轮廓'}
                              </span>
                            </div>
                            <div className="dirSub">
                              {p.zone} · {p.where}
                            </div>
                          </div>
                          <Access item={p} onGo={jump} />
                          {!p.parts && (!p.unlocated || p.compareWith) && (
                            <button className="dirGo" onClick={() => jump(p.id)}>
                              传送
                            </button>
                          )}
                        </div>
                      ))}
                      {!filteredPlaces.length && <div className="dirEmpty">未找到匹配的空间对象</div>}
                    </div>
                  </>
                )}
                {panel === 'guide' && (
                  <>
                    <div className="tag">
                      <Keyboard size={17} /> 操作指南
                    </div>
                    <h2>跟着工小书逛遍全校</h2>
                    <p>
                      按 L 搜索「10B」「扶梯」或「篮球场」，也可以按 T
                      跟随十二个航拍镜头游览。图中建筑层高及示意体块 [待核实]，外围建筑含 ESA WorldCover
                      2021 v200 地表分类推算的简模（CC BY 4.0）。
                    </p>
                    {[
                      'W A S D｜按相机方向移动',
                      '鼠标拖动 / 滚轮｜旋转 / 调整远近（鸟瞰下同样可旋转缩放）',
                      'Shift｜跑步冲刺（解锁流光羽翼拖尾）或飞行加速',
                      'Space / F / Q｜跳跃（空中再按可二段跳）/ 自由飞行 / 飞行下降',
                      'C｜打开「1984 校园集章册」，开启脚下金色罗盘寻章导航',
                      'R｜靠近主轴巡游的校园观光车时一键搭乘或下车',
                      'L｜搜索地点，可直接到崇德 10A / 10B、学聚苑扶梯和东操场篮球场',
                      '学聚苑｜选择扶梯口，按 W 上至四楼，S 沿原路返回',
                      'T｜校园航拍 · 空格暂停，方向键切换，H 隐藏界面，P 拍照',
                      'E / 点击建筑｜查看地点档案、核实状态并一键传送',
                      'M / H / Esc｜全校路线图 / 帮助 / 返回',
                    ].map((row) => (
                      <div key={row} className="helpRow">
                        <b>{row.split('｜')[0]}</b>
                        <span>{row.split('｜')[1]}</span>
                      </div>
                    ))}
                    {location.protocol === 'file:' ? (
                      <button className="guideLink" onClick={() => open('directory')}>
                        浏览全校 77 处名录
                        <ArrowUpRight size={15} />
                      </button>
                    ) : (
                      <a href="/campus.html" className="guideLink" target="_blank">
                        打开校园二维核对图
                        <ArrowUpRight size={15} />
                      </a>
                    )}
                  </>
                )}
                {panel === 'map' && (
                  <>
                    <div className="tag">
                      <Navigation2 size={16} /> 阳泉校区全图 · 北向上（点击标点可传送）
                    </div>
                    <h2>全校探索地图</h2>
                    <MapView game={game} view={screen} full onPick={jump} />
                    <div className="mapActions">
                      <button
                        className="primary"
                        onClick={() => {
                          game.setOverhead('full')
                          close()
                        }}
                      >
                        <Eye size={18} />
                        全校全景鸟瞰
                      </button>
                      <button
                        className="secondaryBtn"
                        onClick={() => {
                          game.setOverhead('south')
                          close()
                        }}
                      >
                        南门主轴鸟瞰
                      </button>
                      <button className="secondaryBtn" onClick={() => open('directory')}>
                        全校 77 处名录
                      </button>
                    </div>
                  </>
                )}
                {panel === 'stamps' && (
                  <>
                    <div className="tag">
                      <Award size={17} /> 工小书 · 1984 校园探索集章挑战
                    </div>
                    <h2>校园集章册（{collectedStamps.size} / {CAMPUS_STAMPS.length}）</h2>
                    <p>
                      漫游全校收集 12 枚旋转的蓝金能量印章！每枚印章永久提升工小书冲刺敏捷度（当前疾风步{' '}
                      <b>+{Math.round(Math.min(12, collectedStamps.size) * 1.4)}%</b>），集满 6 枚解锁<b>金色流光羽翼拖尾</b>。
                    </p>
                    <div className="stampToolbar">
                      <div className="stampProgressTrack">
                        <div
                          className="stampProgressFill"
                          style={{ width: `${(collectedStamps.size / CAMPUS_STAMPS.length) * 100}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        className={'stampCompassBtn ' + (stampGuide ? 'on' : '')}
                        onClick={() => setStampGuide((v) => !v)}
                      >
                        <Compass size={15} />
                        {stampGuide ? '罗盘寻章已开启' : '开启罗盘寻章'}
                      </button>
                    </div>
                    <div className="stampGrid">
                      {CAMPUS_STAMPS.map((st) => {
                        const got = collectedStamps.has(st.id)
                        return (
                          <div key={st.id} className={'stampCard ' + (got ? 'collected' : '')}>
                            <div className="stampCardTop">
                              <span className="stampIcon">{got ? <CheckCircle2 size={17} /> : <Award size={17} />}</span>
                              <div>
                                <b>{st.title}</b>
                                <div className="stampSub">{st.subtitle}</div>
                              </div>
                            </div>
                            <div className="stampStory">{st.story}</div>
                            <button
                              type="button"
                              className="stampGo"
                              onClick={() => {
                                if (st.placeId === 'CD10') jump('CD10A')
                                else if (st.placeId === 'F01') jump('F01-LIFT')
                                else jump(st.placeId)
                              }}
                            >
                              {got ? '再次前往' : '前往附近寻章'}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
          {stampToast && (
            <div className="stampToast" onClick={() => open('stamps')}>
              <Award size={22} />
              <div>
                <b>解锁印章 · {stampToast.title}</b>
                <span>
                  {stampToast.subtitle}（已集齐 {collectedStamps.size}/{CAMPUS_STAMPS.length}）
                </span>
              </div>
            </div>
          )}
          {error && <div className="toast">{error}</div>}
        </>
      )}
      {studio && (
        <div className="hud">
          <div className="studioTitle">
            <button className="paper" onClick={close}>
              <ArrowLeft size={19} />
              返回校园
            </button>
            <h2>工小书</h2>
            <div>山西工程技术学院 · 校园探索伙伴</div>
          </div>
          <aside className="paper views">
            {['正面', '侧面', '背面'].map((n, i) => (
              <button
                key={n}
                onClick={() => {
                  game.studioAngle = (i * Math.PI) / 2
                  game.studioDist = 2.96
                }}
              >
                {n}
              </button>
            ))}
          </aside>
          <div className="studioBar">
            <div className="orbit">
              <Orbit size={16} />
              拖动旋转 · 滚轮缩放
            </div>
            <div className="paper moves">
              {clips.map((name, i) => (
                <button
                  key={name}
                  className={demo === name ? 'active' : ''}
                  onClick={() => {
                    setDemo(name)
                    game.demo = name
                  }}
                >
                  {names[i]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function Splash({ error = '' }: { error?: string }) {
  return (
    <div className="splash">
      <Mark />
      <h2>山西工程技术学院</h2>
      {error ? (
        <>
          <p>{error}</p>
          <button className="primary" onClick={() => location.reload()}>
            重新加载
          </button>
          {location.protocol !== 'file:' && <a href="/campus.html">二维核对图</a>}
        </>
      ) : (
        <>
          <p>正在准备工小书与全校三维实景</p>
          <div className="progress" />
        </>
      )}
    </div>
  )
}

class Boundary extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: '' }
  static getDerivedStateFromError(error: Error) {
    return { message: error.message }
  }
  render() {
    return this.state.message ? (
      <Splash error={'3D 显示失败，请检查浏览器硬件加速。' + this.state.message} />
    ) : (
      this.props.children
    )
  }
}

const root = createRoot(document.getElementById('root')!)
root.render(<Splash />)
loadGame()
  .then((game) =>
    root.render(
      <Boundary>
        <App game={game} />
      </Boundary>,
    ),
  )
  .catch((e) => root.render(<Splash error={'场景加载失败。' + String(e)} />))
