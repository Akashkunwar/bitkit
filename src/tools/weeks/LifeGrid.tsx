import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../../lib/i18n'
import { GRID, LIFE_SQUARES, LIFE_YEARS, SQUARE, STEP, WEEKS_PER_YEAR, squareDates, squaresPath } from '../../lib/weeks'

const DASH = `${SQUARE} ${STEP - SQUARE}`
const JUMPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -WEEKS_PER_YEAR,
  ArrowDown: WEEKS_PER_YEAR,
  PageUp: -10 * WEEKS_PER_YEAR,
  PageDown: 10 * WEEKS_PER_YEAR,
}

type Props = {
  birth: Date | null
  /** The square of this week, counted from 0. The last one and beyond is a full grid; -1 an empty one. */
  now: number
  locale: string | undefined
}

/** The whole grid is one picture of three shapes. A square says its dates when it is pointed at, pressed or stepped to. */
export function LifeGrid({ birth, now, locale }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [picked, setPicked] = useState<number | null>(null)
  const lived = useMemo(() => squaresPath(0, now), [now])
  const ahead = useMemo(() => squaresPath(now + 1, LIFE_SQUARES), [now])
  const at = picked ?? Math.min(Math.max(now, 0), LIFE_SQUARES - 1)

  const describe = (square: number) => {
    const year = Math.floor(square / WEEKS_PER_YEAR)
    const week = square % WEEKS_PER_YEAR
    const place = L(`Age ${year}, week ${week + 1}`, `उम्र ${year}, हफ़्ता ${week + 1}`)
    if (!birth) return place
    const { from, to } = squareDates(birth, year, week)
    const write = (date: Date) => date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    const when = square < now ? L('lived', 'बीता') : square === now ? L('this week', 'यही हफ़्ता') : L('ahead', 'आगे')
    return `${place}: ${write(from)} – ${write(to)} (${when})`
  }

  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const week = Math.floor((((event.clientX - box.left) / box.width) * GRID.width) / STEP)
    const year = Math.floor((((event.clientY - box.top) / box.height) * GRID.height) / STEP)
    if (week >= 0 && week < WEEKS_PER_YEAR && year >= 0 && year < LIFE_YEARS) setPicked(year * WEEKS_PER_YEAR + week)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? LIFE_SQUARES - 1 : event.key in JUMPS && at + JUMPS[event.key]
    if (next === false) return
    event.preventDefault()
    if (next >= 0 && next < LIFE_SQUARES) setPicked(next)
  }

  return (
    <>
      <p className="weeks-picked">
        {picked === null
          ? L(
              'Point at a square or press it to see its dates.',
              'किसी खाने की तारीखें देखने के लिए उस पर जाएँ या दबाएँ।',
            )
          : describe(picked)}
      </p>
      <div className="weeks-picture">
        <div className="weeks-ages" aria-hidden="true">
          {Array.from({ length: LIFE_YEARS / 10 }, (_, i) => (
            <span key={i} style={{ top: `${((i * 10 * STEP + SQUARE / 2) / GRID.height) * 100}%` }}>
              {i * 10}
            </span>
          ))}
        </div>
        <div
          className="weeks-squares"
          role="slider"
          tabIndex={0}
          aria-label={L(
            'Weeks of a life. Arrow keys move by week and by year.',
            'जीवन के हफ़्ते। तीर वाली कुंजियाँ हफ़्ते और साल से चलाती हैं।',
          )}
          aria-describedby="weeks-summary"
          aria-valuemin={1}
          aria-valuemax={LIFE_SQUARES}
          aria-valuenow={at + 1}
          aria-valuetext={describe(at)}
          onKeyDown={onKeyDown}
        >
          <svg
            viewBox={`0 0 ${GRID.width} ${GRID.height}`}
            aria-hidden="true"
            onPointerDown={point}
            onPointerMove={(event) => event.pointerType !== 'touch' && point(event)}
          >
            <path className="weeks-ahead" d={ahead} strokeWidth={SQUARE} strokeDasharray={DASH} />
            <path className="weeks-lived" d={lived} strokeWidth={SQUARE} strokeDasharray={DASH} />
            <path className="weeks-now" d={now < 0 ? '' : squaresPath(now, now + 1)} strokeWidth={SQUARE} />
            {picked === null ? null : (
              <rect
                className="weeks-ring"
                x={(picked % WEEKS_PER_YEAR) * STEP - 1}
                y={Math.floor(picked / WEEKS_PER_YEAR) * STEP - 1}
                width={SQUARE + 2}
                height={SQUARE + 2}
              />
            )}
          </svg>
        </div>
      </div>
    </>
  )
}
