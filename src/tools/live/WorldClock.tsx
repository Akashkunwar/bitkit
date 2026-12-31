import { useMemo } from 'react'
import { ArrowUp, Moon, Sun, X } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { dayWords } from '../../lib/meeting'
import { showDate } from '../../lib/numberStyle'
import { cityIn, cityTime, differenceWords, MOST_CITIES, type City, type CityTime } from '../../lib/worldClock'
import { PlacePicker } from '../meet/PlacePicker'
import './world.css'

type Look = {
  /** The moment on show, which can be earlier or later than now. */
  at: number
  /** The zone the differences are counted from. */
  home: string
  hour12: boolean
}

const two = (value: number) => String(value).padStart(2, '0')

function wallTime({ hour, minute }: CityTime, hour12: boolean): { digits: string; half: string } {
  if (!hour12) return { digits: `${two(hour)}:${two(minute)}`, half: '' }
  return { digits: `${hour % 12 || 12}:${two(minute)}`, half: hour < 12 ? 'AM' : 'PM' }
}

function useRows(cities: readonly City[], { at, home }: Look) {
  const { language } = useI18n()
  // Only the seconds move in between, and they are the same everywhere.
  const minute = Math.floor(at / 60_000) * 60_000
  return useMemo(
    () => cities.map((city) => ({ city, name: cityIn(city, language), time: cityTime(minute, city.zone, home) })),
    [cities, minute, home, language],
  )
}

type Props = Look & {
  cities: City[]
  homeName: string
  seconds: boolean
  showDate: boolean
  onChange: (cities: City[]) => void
  onRemove: (city: City, name: string) => void
}

/** Home on top, and a card for every other city. */
export function WorldClock({ cities, homeName, seconds, showDate: withDate, onChange, onRemove, ...look }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const rows = useRows(cities, look)
  const here = cityTime(look.at, look.home, look.home)
  const own = wallTime(here, look.hour12)
  const ticking = two(Math.floor(look.at / 1000) % 60)
  const date = (day: number) =>
    showDate(new Date(day), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }, language)
  const light = (isDay: boolean) => (
    <span className="world-light">
      {isDay ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
      {isDay ? L('Day', 'दिन') : L('Night', 'रात')}
    </span>
  )

  return (
    <div className="live-world">
      <div className="world-home">
        <h2>{homeName}</h2>
        <p className="world-time">
          {own.digits}
          {seconds ? <span className="world-seconds">:{ticking}</span> : null}
          {own.half ? <span className="world-half">{own.half}</span> : null}
        </p>
        <p className="world-line">
          {withDate ? <span>{date(here.day)}</span> : null}
          {light(here.light)}
        </p>
      </div>
      <ul className="world-cities" aria-label={L('Cities', 'शहर')}>
        {rows.map(({ city, name, time }, index) => {
          const { digits, half } = wallTime(time, look.hour12)
          return (
            <li key={`${city.name}~${city.zone}`} className="world-city" data-night={!time.light || undefined}>
              <div className="world-head">
                <h3>{name}</h3>
                {index > 0 ? (
                  <button
                    type="button"
                    aria-label={L(`Move ${name} up`, `${name} को ऊपर ले जाएँ`)}
                    onClick={() =>
                      onChange([...cities.slice(0, index - 1), city, cities[index - 1], ...cities.slice(index + 1)])
                    }
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={L(`Remove ${name}`, `${name} हटाएँ`)}
                  onClick={() => onRemove(city, name)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <p className="world-time">
                {digits}
                {half ? <span className="world-half">{half}</span> : null}
              </p>
              <p className="world-line">
                {light(time.light)}
                {withDate || time.dayShift ? (
                  <span>
                    {[withDate ? date(time.day) : '', time.dayShift ? dayWords(time.dayShift, language) : '']
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                ) : null}
              </p>
              <p className="world-line">{differenceWords(time.difference, language)}</p>
            </li>
          )
        })}
      </ul>
      {cities.length < MOST_CITIES ? (
        <PlacePicker
          day={new Date(look.at)}
          label={L('Add a city', 'शहर जोड़ें')}
          onPick={({ name, zone }) => {
            if (!cities.some((city) => city.zone === zone && cityIn(city, language) === name))
              onChange([...cities, { name, zone }])
          }}
        />
      ) : (
        <p className="world-line">
          {L(
            `That is all ${MOST_CITIES} cities. Remove one to add another.`,
            `पूरे ${MOST_CITIES} शहर हो गए। नया जोड़ने के लिए एक हटाएँ।`,
          )}
        </p>
      )}
    </div>
  )
}

/** The same cities for the small window: a name and a time on each line. */
export function WorldLines({ cities, homeName, ...look }: Look & { cities: City[]; homeName: string }) {
  const rows = useRows(cities, look)
  const own = wallTime(cityTime(look.at, look.home, look.home), look.hour12)
  return (
    <ul className="world-lines">
      <li>
        <span>{homeName}</span>
        <strong>
          {own.digits} {own.half}
        </strong>
      </li>
      {rows.map(({ city, name, time }) => {
        const { digits, half } = wallTime(time, look.hour12)
        return (
          <li key={`${city.name}~${city.zone}`}>
            <span>{name}</span>
            <strong>
              {digits} {half}
            </strong>
          </li>
        )
      })}
    </ul>
  )
}
