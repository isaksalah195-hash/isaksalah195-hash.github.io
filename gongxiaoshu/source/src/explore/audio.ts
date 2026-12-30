/**
 * Campus exploration background music.
 *
 * A single looping instrumental track for the 3D campus walk. The manager owns
 * playback, looping, volume, and the browser autoplay policy: browsers block
 * audio until the page has a user gesture, so we arm a one-shot listener and
 * start the music as soon as the player clicks or presses a key.
 */

// Do not request a non-existent track from the host's domain root.
const TRACK_URL = (globalThis as typeof globalThis & { CAMPUS_ASSETS?: Record<string,string> })
  .CAMPUS_ASSETS?.['/explore/audio/campus-bgm.mp3']
export const hasMusic = Boolean(TRACK_URL)
const STORAGE_KEY = 'sxit_explore_music_v1'
const DEFAULT_VOLUME = 0.42

export type MusicState = {
  /** Whether the user wants music on. Persisted across sessions. */
  enabled: boolean
  /** Linear 0..1 volume. Persisted across sessions. */
  volume: number
  /** Whether audio is actually audible right now. */
  playing: boolean
}

type Listener = (state: MusicState) => void

function readStored(): { enabled: boolean; volume: number } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { enabled?: unknown; volume?: unknown }
      const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : true
      const volume =
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
          ? parsed.volume
          : DEFAULT_VOLUME
      return { enabled, volume }
    }
  } catch {
    // Storage may be unavailable in restricted webviews; fall back to defaults.
  }
  return { enabled: true, volume: DEFAULT_VOLUME }
}

class MusicManager {
  private el: HTMLAudioElement | null = null
  private listeners = new Set<Listener>()
  private unlocked = false
  private blocked = false
  private stored = readStored()
  private state: MusicState = { ...this.stored, playing: false }

  /** Lazily creates the audio element so the file is only fetched once needed. */
  private ensureElement(): HTMLAudioElement | null {
    if (this.el) return this.el
    if (!TRACK_URL || typeof Audio === 'undefined') return null
    try {
      const el = new Audio(TRACK_URL)
      el.loop = true
      el.preload = 'auto'
      el.volume = 0
      el.addEventListener('playing', () => {
        this.blocked = false
        this.setState({ playing: true })
      })
      el.addEventListener('pause', () => {
        if (!el.ended) this.setState({ playing: false })
      })
      el.addEventListener('error', () => {
        this.blocked = true
        this.setState({ playing: false })
      })
      this.el = el
      return el
    } catch {
      return null
    }
  }

  private setState(patch: Partial<MusicState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn(this.state))
  }

  getState(): MusicState {
    return this.state
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.state)
    return () => this.listeners.delete(fn)
  }

  private persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ enabled: this.state.enabled, volume: this.state.volume }),
      )
    } catch {
      // ignore
    }
  }

  /**
   * Attempts playback. Safe to call repeatedly; browsers reject the promise
   * until a gesture has happened, in which case we wait for one.
   */
  start(): void {
    if (!this.state.enabled || this.blocked) return
    const el = this.ensureElement()
    if (!el) return
    if (!this.unlocked) {
      this.armUnlock()
      return
    }
    void el.play().catch(() => {
      // Still blocked (autoplay policy); wait for the next gesture.
      this.armUnlock()
    })
  }

  /** Arms one-shot listeners that start playback on the first user gesture. */
  private armUnlock() {
    if (this.unlocked) return
    const unlock = () => {
      if (this.unlocked) return
      this.unlocked = true
      cleanup()
      if (!this.state.enabled || this.blocked) return
      const el = this.ensureElement()
      if (!el) return
      this.applyVolume()
      void el.play().catch(() => {
        this.blocked = true
        this.setState({ playing: false })
      })
    }
    const cleanup = () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('touchstart', unlock)
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    window.addEventListener('touchstart', unlock, { once: true })
  }

  pause(): void {
    const el = this.el
    if (!el) return
    el.pause()
    this.setState({ playing: false })
  }

  setEnabled(enabled: boolean): void {
    this.setState({ enabled })
    this.persist()
    if (enabled) {
      this.blocked = false
      this.start()
    } else {
      this.pause()
    }
  }

  toggle(): void {
    this.setEnabled(!this.state.enabled)
  }

  setVolume(volume: number): void {
    const v = Math.min(1, Math.max(0, volume))
    this.setState({ volume: v })
    this.persist()
    this.applyVolume()
  }

  private applyVolume() {
    const el = this.el
    if (!el) return
    const target = this.state.enabled ? this.state.volume : 0
    // Short fade avoids clicks when the player toggles music.
    try {
      el.volume = target
    } catch {
      // ignore
    }
  }

  /** Ducks the music down (e.g. while a modal panel is open) without stopping it. */
  setDucked(ducked: boolean): void {
    const el = this.el
    if (!el) return
    const target = this.state.enabled ? (ducked ? this.state.volume * 0.35 : this.state.volume) : 0
    try {
      el.volume = target
    } catch {
      // ignore
    }
  }

  /**
   * Pauses on tab blur so the track does not play in the background, and
   * resumes when the player comes back.
   */
  attachVisibilityHandling(): () => void {
    const onVisibility = () => {
      if (document.hidden) {
        this.pause()
      } else if (this.state.enabled) {
        this.start()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }
}

export const music = new MusicManager()
