import { useEffect, useRef, type CSSProperties } from 'react'
import { RANKS, SUITS } from './cardsKit'
import { prefersReducedMotion } from './engine'

/** Playing cards and a confetti burst shared by the card games. */

const L = 32
const M = 50
const R = 68
const PIPS: Record<number, Array<[number, number]>> = {
  2: [
    [M, 21],
    [M, 79],
  ],
  3: [
    [M, 21],
    [M, 50],
    [M, 79],
  ],
  4: [
    [L, 21],
    [R, 21],
    [L, 79],
    [R, 79],
  ],
  5: [
    [L, 21],
    [R, 21],
    [M, 50],
    [L, 79],
    [R, 79],
  ],
  6: [
    [L, 21],
    [R, 21],
    [L, 50],
    [R, 50],
    [L, 79],
    [R, 79],
  ],
  7: [
    [L, 21],
    [R, 21],
    [M, 35.5],
    [L, 50],
    [R, 50],
    [L, 79],
    [R, 79],
  ],
  8: [
    [L, 21],
    [R, 21],
    [M, 35.5],
    [L, 50],
    [R, 50],
    [M, 64.5],
    [L, 79],
    [R, 79],
  ],
  9: [
    [L, 21],
    [R, 21],
    [L, 40.3],
    [R, 40.3],
    [M, 50],
    [L, 59.7],
    [R, 59.7],
    [L, 79],
    [R, 79],
  ],
  10: [
    [L, 21],
    [R, 21],
    [M, 30.7],
    [L, 40.3],
    [R, 40.3],
    [L, 59.7],
    [R, 59.7],
    [M, 69.3],
    [L, 79],
    [R, 79],
  ],
}

type CardProps = {
  rank: number
  suit: number
  up?: boolean
  /** Corner index and one big suit, for small fanned cards such as solitaire. */
  compact?: boolean
  selected?: boolean
  className?: string
  style?: CSSProperties
}

/**
 * A card with a face and a back that turns over in 3D when `up` changes.
 * It is decorative: the button or list around it carries the accessible name.
 */
export function PlayingCard({ rank, suit, up = true, compact, selected, className, style }: CardProps) {
  const glyph = SUITS[suit]
  const label = RANKS[rank]
  let center
  if (compact) center = <span className="pc-big">{rank > 10 ? label : glyph}</span>
  else if (rank === 1) center = <span className="pc-ace">{glyph}</span>
  else if (rank > 10)
    center = (
      <span className="pc-court">
        <b>{label}</b>
        <i>{glyph}</i>
      </span>
    )
  else
    center = PIPS[rank].map(([x, y], index) => (
      <span key={index} className="pc-pip" data-flip={y > 50 || undefined} style={{ left: `${x}%`, top: `${y}%` }}>
        {glyph}
      </span>
    ))
  return (
    <span
      className={`pc${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      data-up={up}
      style={style}
      aria-hidden="true"
    >
      <span className="pc-inner">
        <span className="game-card pc-face" data-red={suit < 2} data-selected={selected || undefined}>
          <span className="pc-corner">
            {label}
            <i>{glyph}</i>
          </span>
          {compact ? null : (
            <span className="pc-corner is-end">
              {label}
              <i>{glyph}</i>
            </span>
          )}
          {center}
        </span>
        <span className="game-card is-back pc-back" />
      </span>
    </span>
  )
}

const CONFETTI = ['#c9f150', '#ffd54a', '#ff6b5b', '#67e8f9', '#b794f6', '#f4f1e4', '#4ade80']

type Bit = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; c: string }

/**
 * A confetti burst over its positioned parent. Each change of `fire` (above
 * zero) throws a new handful; it stops by itself and skips reduced motion.
 */
export function Confetti({ fire }: { fire: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!fire || !canvas || prefersReducedMotion()) return
    const box = canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(box.width * dpr)
    canvas.height = Math.round(box.height * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const bits: Bit[] = []
    const count = Math.round(Math.min(220, box.width / 3.2))
    for (let i = 0; i < count; i += 1) {
      const fromLeft = i % 2 === 0
      bits.push({
        x: fromLeft ? -10 : box.width + 10,
        y: box.height * (0.35 + Math.random() * 0.45),
        vx: (fromLeft ? 1 : -1) * (3 + Math.random() * 7),
        vy: -(5 + Math.random() * 9),
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        w: 5 + Math.random() * 6,
        h: 3 + Math.random() * 4,
        c: CONFETTI[i % CONFETTI.length],
      })
    }
    let raf = 0
    const started = performance.now()
    const tick = (now: number) => {
      const t = now - started
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, box.width, box.height)
      ctx.globalAlpha = t > 2800 ? Math.max(0, 1 - (t - 2800) / 900) : 1
      for (const bit of bits) {
        bit.vy += 0.22
        bit.vx *= 0.985
        bit.vy *= 0.985
        bit.x += bit.vx
        bit.y += bit.vy
        bit.r += bit.vr
        ctx.save()
        ctx.translate(bit.x, bit.y)
        ctx.rotate(bit.r)
        ctx.scale(1, Math.cos(bit.r * 2.3))
        ctx.fillStyle = bit.c
        ctx.fillRect(-bit.w / 2, -bit.h / 2, bit.w, bit.h)
        ctx.restore()
      }
      if (t < 3700) raf = requestAnimationFrame(tick)
      else ctx.clearRect(0, 0, box.width, box.height)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [fire])
  return <canvas ref={ref} className="cards-confetti" aria-hidden="true" />
}
