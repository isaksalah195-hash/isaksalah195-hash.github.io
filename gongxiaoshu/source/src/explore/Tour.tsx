import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Moon,
  Pause,
  Play,
  Sparkles,
  Sun,
  Sunset,
} from 'lucide-react'
import { stops } from './flight'
import type { Game } from './game'
import { day } from './game'
import { qualityLabels, type Quality } from './performance'
import './tour.css'

type Props = {
  game: Game
  light: number
  mode: Quality
  onLight: () => void
  onQuality: () => void
  onExit: () => void
}

export function Tour({ game, light, mode, onLight, onQuality, onExit }: Props) {
  const tour = game.tour
  const [index, setIndex] = useState(tour.at)
  const [paused, setPaused] = useState(tour.paused)
  const [clean, setClean] = useState(false)
  const [message, setMessage] = useState('')
  const bar = useRef<HTMLSpanElement>(null)
  const pause = useCallback(() => {
    tour.paused = !tour.paused
    setPaused(tour.paused)
  }, [tour])
  const save = useCallback(() => {
    tour.capture = true
  }, [tour])
  useEffect(() => {
    let timer: number
    tour.onStop = setIndex
    tour.onProgress = (f) => {
      if (bar.current) bar.current.style.transform = 'scaleX(' + f + ')'
    }
    game.photoResult = (ok) => {
      setMessage(ok ? '已生成 PNG 照片' : '保存失败，请重试')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setMessage(''), 2200)
    }
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.code === 'Space') pause()
      else if (e.code === 'ArrowLeft') tour.seek(tour.at - 1)
      else if (e.code === 'ArrowRight') tour.seek(tour.at + 1)
      else if (e.code === 'KeyH') setClean((c) => !c)
      else if (e.code === 'KeyP') save()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      window.clearTimeout(timer)
      tour.onStop = () => {}
      tour.onProgress = () => {}
      game.photoResult = () => {}
      tour.capture = false
    }
  }, [game, tour, pause, save])
  const Light = [Sun, Sunset, Moon][light]
  const stop = stops[index]
  if (clean)
    return (
      <button aria-label="恢复航拍界面" className="tourClean" onClick={() => setClean(false)}>
        <span>
          <Eye size={16} /> 点击画面恢复界面
        </span>
      </button>
    )
  return (
    <section className="tour" aria-label="校园航拍" data-stop={index}>
      <div className="tourTop">
        <button title="退出航拍 (Esc)" onClick={onExit}>
          <ArrowLeft size={18} />
          退出航拍
        </button>
        <div className="tourTools">
          <button onClick={onQuality} title="切换画质" aria-label="航拍画质">
            <Sparkles size={16} />
            <span>{qualityLabels[mode]}</span>
          </button>
          <button onClick={onLight} aria-label="切换时段" title={day[light].label}>
            <Light size={17} />
            <span>{day[light].label}</span>
          </button>
          <button onClick={() => setClean(true)} aria-label="隐藏界面" title="隐藏界面 (H)">
            <EyeOff size={18} />
          </button>
          <button onClick={save} aria-label="保存航拍照片" title="保存无界面照片 (P)">
            <Camera size={18} />
            <span>拍照</span>
          </button>
        </div>
      </div>
      <div className="tourBottom">
        <div className="tourRow">
          <div className="tourCaption">
            <div className="tourEyebrow">
              <i /> 山西工程技术学院 <b /> 校园航拍{' '}
              <strong>
                {String(index + 1).padStart(2, '0')} / {String(stops.length).padStart(2, '0')}
              </strong>
            </div>
            <div key={index} className="tourSlide">
              <h2>{stop.title}</h2>
              <p>{stop.note}</p>
            </div>
          </div>
          <div className="tourControls">
            <button aria-label="上一站" title="上一站 (←)" onClick={() => tour.seek(index - 1)}>
              <ChevronLeft size={20} />
            </button>
            <button
              className="tourPlay"
              title="播放或暂停 (Space)"
              aria-label={paused ? '播放' : '暂停'}
              onClick={pause}
            >
              {paused ? <Play size={21} fill="currentColor" /> : <Pause size={21} fill="currentColor" />}
            </button>
            <button aria-label="下一站" title="下一站 (→)" onClick={() => tour.seek(index + 1)}>
              <ChevronRight size={20} />
            </button>
          </div>
        </div>
        <div className="tourRail">
          {stops.map((item, i) => (
            <button
              key={item.title}
              title={item.title}
              aria-label={'航拍至' + item.title}
              aria-current={index === i ? 'step' : undefined}
              onClick={() => tour.seek(i)}
            >
              <span
                ref={index === i ? bar : undefined}
                style={{ transform: i < index ? 'scaleX(1)' : 'scaleX(0)' }}
              />
            </button>
          ))}
        </div>
        <div className="tourSource">© OpenStreetMap contributors　·　Terrain Tiles　·　校园三维漫游</div>
      </div>
      {message && (
        <div role="status" className="photoStatus">
          {message}
        </div>
      )}
    </section>
  )
}
