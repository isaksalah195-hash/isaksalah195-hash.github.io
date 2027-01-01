import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { SHOW_SECONDS, showAct, wish, verse, type Festival } from './festival'
import './show.css'

export function ShowControls({ show, close }: { show: Festival; close: () => void }) {
  const bar = useRef<HTMLDivElement>(null)
  const [status, set] = useState(show.paused ? 'paused' : 'running')
  const [sound, mute] = useState(show.sound)
  const [failed, silent] = useState(false)
  function toggle() {
    if (show.time >= SHOW_SECONDS) show.replay()
    else {
      show.paused = !show.paused
      if (show.paused) show.hold()
      else if (show.sound) {
        show.mute()
        show.mute()
      }
    }
    set(show.paused ? 'paused' : 'running')
  }
  useEffect(() => {
    let id = 0
    const frame = () => {
      if (bar.current) {
        bar.current.style.transform = 'scaleX(' + show.time / SHOW_SECONDS + ')'
        bar.current.dataset.seconds = show.time.toFixed(2)
        const act = showAct(show.time)
        if (bar.current.dataset.act !== act) {
          bar.current.dataset.act = act
          bar.current.setAttribute(
            'aria-label',
            act === 'sky' ? '新年烟花秀' : act === 'wish' ? '2027，' + wish : verse.join(''),
          )
        }
      }
      if (show.time >= SHOW_SECONDS) {
        if (status !== 'ended') set('ended')
      } else id = requestAnimationFrame(frame)
    }
    const page = () => {
      if (document.hidden && show.time < SHOW_SECONDS) {
        show.paused = true
        show.hold()
        set('paused')
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        toggle()
      }
    }
    frame()
    document.addEventListener('visibilitychange', page)
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', page)
      window.removeEventListener('keydown', key)
    }
  }, [show, status])
  const end = status === 'ended'
  return (
    <div className="celebrate" data-state={status}>
      <div className="showHeading">
        <span>山西工程技术学院</span>
        <b>新年烟花秀</b>
      </div>
      <button className="dismissShow" onClick={close} aria-label="退出烟花秀">
        <X size={18} /> 返回校园
      </button>
      <div className="showPanel">
        {failed && <small>浏览器暂不支持烟花音效</small>}
        <button
          aria-label={sound ? '关闭烟花音效' : '开启烟花音效'}
          aria-pressed={sound}
          onClick={() => {
            const enable = !show.sound
            show.mute()
            mute(show.sound)
            silent(enable && !show.sound)
          }}
        >
          {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        <div className="showTrack">
          <div className="showBar" ref={bar} role="status" aria-live="polite" />
        </div>
        <button onClick={toggle}>
          {end ? <RotateCcw size={16} /> : show.paused ? <Play size={16} /> : <Pause size={16} />}
          {end ? '再放一次' : show.paused ? '继续' : '暂停'}
        </button>
      </div>
      <div className="showCredits">
        © OpenStreetMap contributors · Terrain Tiles · ESA WorldCover 2021 (CC BY 4.0)
      </div>
    </div>
  )
}
