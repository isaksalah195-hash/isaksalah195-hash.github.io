import { useEffect, useRef, useState } from 'react'
import { Headphones, Pause, Play, ChevronDown, ChevronUp } from 'lucide-react'
import { asset } from './game'
import './voice-guide.css'

// Chapter offsets and narration come from the original five-stop recording manifest.
const chapters = [
  { start: 0, title: '全校总览', text: '大家好，我是山西工程技术学院图书馆专属IP“工小书”！欢迎来到3D数字校园，跟我一起感受“崇德尚能、知行合一”的校训精神！' },
  { start: 11.69, title: '图书馆与工小书', text: '这里是我的家——工院图书馆。我的形象融合校徽齿轮、山峰与1984印记，以工院蓝配书香暖黄，伴你在智慧阅读中探索前行。' },
  { start: 23.83, title: '教学科研区 · 楼名[待核实]', text: '漫步校园中轴，厚德楼、崇德楼等教学楼群错落有致，是工科学子钻研专业、实验实训与科技创新的主阵地，尽显工程底色。' },
  { start: 35.54, title: '生态生活区', text: '步入活力运动场与林荫步道，绿树掩映、跑道延展，宿舍与生活区温馨便利，处处洋溢着工院学子朝气蓬勃的青春活力。' },
  { start: 46.34, title: '未来展望', text: '书香工院，智启未来。工小书愿一直陪伴大家在知识的海洋中探索更大的世界，期待与你在美丽工院温暖相遇！' },
]

export function VoiceGuide({ hidden }: { hidden: boolean }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [chapter, setChapter] = useState(0)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(false)
  const request = useRef(0)
  const target = useRef<number | null>(null)
  const pause = () => {
    request.current++
    ref.current?.pause()
    setPlaying(false)
  }
  useEffect(() => {
    const a = ref.current!
    const background = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', background)
    return () => {
      request.current++
      a.pause()
      document.removeEventListener('visibilitychange', background)
    }
  }, [])
  const seek = () => {
    const a = ref.current!
    if (target.current !== null && a.readyState) {
      a.currentTime = chapters[target.current].start
      target.current = null
    }
  }
  const play = async (index?: number) => {
    const a = ref.current!
    const id = ++request.current
    setError('')
    setStarted(true)
    try {
      if (a.error) a.load()
      if (index !== undefined || a.ended) {
        target.current = index ?? 0
        setChapter(index ?? 0)
        seek()
      }
      await a.play()
    } catch {
      if (id === request.current) {
        setPlaying(false)
        setExpanded(true)
        setError('未能播放，请轻点重试。微信内仍无声时可从右上角菜单选择在浏览器中打开。')
      }
    }
  }
  const title = playing ? '暂停讲解' : error ? '重试播放' : !started ? '语音导览' : '继续讲解'
  return (
    <div className="voiceGuide" hidden={hidden}>
      <audio ref={ref} preload="metadata" src={asset('/explore/audio/guide.mp3')}
        onLoadedMetadata={seek} onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setStarted(false); setChapter(0) }}
        onError={() => { if (started) { setPlaying(false); setExpanded(true); setError('讲解加载失败，请轻点重试。') } }}
        onTimeUpdate={e => {
          if (target.current !== null || e.currentTarget.ended) return
          const t = e.currentTarget.currentTime
          setChapter(chapters.reduce((n, c, i) => t >= c.start ? i : n, 0))
        }} />
      <div className="voiceButtons paper">
        <button onClick={() => {
          if (playing) pause()
          else { if (!started) setExpanded(true); void play() }
        }}>
          {playing ? <Pause size={16}/> : started ? <Play size={16}/> : <Headphones size={17}/>}
          {title}
        </button>
        <button aria-label="讲解目录" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronUp size={17}/> : <ChevronDown size={17}/>}
        </button>
      </div>
      {expanded ? <section className="paper narration">
        <strong>工小书 · 语音导览</strong>
        <select aria-label="选择讲解章节" value={chapter}
          onChange={e => void play(Number(e.target.value))}>
          {chapters.map((c, i) => <option key={i} value={i}>{i+1} / 5　{c.title}</option>)}
        </select>
        <p aria-live="polite">{chapter === 2 && <b>原配音楼名[待核实]　</b>}{chapters[chapter].text}</p>
        {error && <p role="alert">{error}</p>}
      </section> : chapter === 2 && started && <small className="paper">原配音楼名[待核实]</small>}
    </div>
  )
}
