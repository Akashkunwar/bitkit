/**
 * One clock for tools that follow a video or a recording: the media element when there is one, a plain stopwatch when
 * there is not. Components subscribe to only the part they show, so a long list is not drawn again on every tick.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

export class Player {
  private media: HTMLMediaElement | null = null
  private listeners = new Set<() => void>()
  private startedAt = 0
  private base = 0
  private running = false
  private speed = 1
  private frame = 0
  private stopAt: number | null = null
  private detach: (() => void) | null = null

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Use as the `ref` of a video or audio element. */
  readonly attach = (element: HTMLMediaElement | null): void => {
    this.detach?.()
    this.detach = null
    this.running = false
    this.base = 0
    this.media = element
    if (element) {
      element.playbackRate = this.speed
      const events = ['play', 'pause', 'seeking', 'seeked', 'timeupdate', 'ended', 'loadedmetadata', 'durationchange']
      const onEvent = () => {
        this.tell()
        this.follow()
      }
      for (const name of events) element.addEventListener(name, onEvent)
      this.detach = () => {
        for (const name of events) element.removeEventListener(name, onEvent)
      }
    }
    this.tell()
  }

  get hasMedia(): boolean {
    return this.media !== null
  }

  get playing(): boolean {
    return this.media ? !this.media.paused && !this.media.ended : this.running
  }

  get duration(): number {
    const length = this.media?.duration ?? 0
    return Number.isFinite(length) ? length : 0
  }

  get rate(): number {
    return this.speed
  }

  now(): number {
    if (this.media) return this.media.currentTime
    return this.running ? this.base + ((performance.now() - this.startedAt) / 1000) * this.speed : this.base
  }

  play(from?: number, until?: number): void {
    if (from !== undefined) this.seek(from)
    this.stopAt = until ?? null
    if (this.media) {
      this.media.playbackRate = this.speed
      // Refused when the file cannot be played; the element itself reports why.
      void this.media.play().catch(() => this.tell())
    } else if (!this.running) {
      this.startedAt = performance.now()
      this.running = true
    }
    this.tell()
    this.follow()
  }

  pause(): void {
    this.stopAt = null
    if (this.media) this.media.pause()
    else {
      this.base = this.now()
      this.running = false
    }
    this.tell()
  }

  toggle(): void {
    if (this.playing) this.pause()
    else this.play()
  }

  seek(seconds: number): void {
    const time = Math.max(0, this.duration ? Math.min(this.duration, seconds) : seconds)
    if (this.media) this.media.currentTime = time
    else {
      this.base = time
      this.startedAt = performance.now()
    }
    this.tell()
  }

  setRate(rate: number): void {
    if (!this.media) this.base = this.now()
    this.startedAt = performance.now()
    this.speed = rate
    if (this.media) this.media.playbackRate = rate
    this.tell()
  }

  close(): void {
    cancelAnimationFrame(this.frame)
    this.running = false
  }

  private tell(): void {
    for (const listener of this.listeners) listener()
  }

  /** `timeupdate` comes only four times a second, too slowly to stop at the end of a line. */
  private follow(): void {
    cancelAnimationFrame(this.frame)
    const tick = () => {
      if (!this.playing) return
      if (this.stopAt !== null && this.now() >= this.stopAt) this.pause()
      this.tell()
      this.frame = requestAnimationFrame(tick)
    }
    if (this.playing) this.frame = requestAnimationFrame(tick)
  }
}

export function usePlayer(): Player {
  const [player] = useState(() => new Player())
  useEffect(() => () => player.close(), [player])
  return player
}

/** Redraws only when the value picked from the player changes. `pick` must return a plain value. */
export function usePlayerValue<T extends string | number | boolean | null>(
  player: Player,
  pick: (player: Player) => T,
): T {
  const read = useCallback(() => pick(player), [player, pick])
  return useSyncExternalStore(player.subscribe, read, read)
}
