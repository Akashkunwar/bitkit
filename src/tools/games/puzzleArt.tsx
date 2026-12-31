import { useMemo, type CSSProperties } from 'react'
import { mulberry32 } from '../../lib/games/random'
import { PAL, prefersReducedMotion } from './engine'

const COLORS = [PAL.lime, PAL.ink, PAL.yellow, PAL.blue, PAL.red, PAL.purple, PAL.teal]

/**
 * A burst of confetti over the board. Changing `burst` (a counter) fires a
 * new one; 0 shows nothing. Reduced motion skips it.
 */
export function Confetti({ burst, count = 46 }: { burst: number; count?: number }) {
  const pieces = useMemo(() => {
    const rand = mulberry32(burst * 7919 + 1)
    return Array.from({ length: count }, () => {
      const angle = rand() * Math.PI * 2
      const dist = 18 + rand() * 30
      return {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 8,
        r: Math.round(rand() * 720 - 360),
        d: Math.round(rand() * 160),
        w: 5 + Math.round(rand() * 5),
        color: COLORS[Math.floor(rand() * COLORS.length)],
      }
    })
  }, [burst, count])
  if (!burst || prefersReducedMotion()) return null
  return (
    <div className="pz-confetti" key={burst} aria-hidden="true">
      {pieces.map((piece, index) => (
        <span
          key={index}
          style={
            {
              '--x': `${piece.x}cqi`,
              '--y': `${piece.y}cqi`,
              '--r': `${piece.r}deg`,
              '--d': `${piece.d}ms`,
              width: piece.w,
              height: piece.w * 0.45,
              background: piece.color,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
