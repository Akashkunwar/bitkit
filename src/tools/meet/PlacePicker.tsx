import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { useI18n } from '../../lib/i18n'
import { offsetMinutes, offsetLabel } from '../../lib/meeting'
import { findPlaces, popularPlaces, type Place } from '../../lib/places'

type Props = {
  /** The day the offsets are shown for, since clocks change during the year. */
  day: Date
  /** The words above the box. */
  label?: string
  onPick: (place: Place) => void
}

/** Search for a city and press one of the results. */
export function PlacePicker({ day, label, onPick }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const typed = query.trim()
  const places = useMemo(
    () => (!open ? [] : typed ? findPlaces(typed, language) : popularPlaces(language)),
    [open, typed, language],
  )

  const pick = (place: Place | undefined) => {
    if (!place) return
    onPick(place)
    setQuery('')
    setOpen(false)
    setActive(0)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // A Hindi keyboard uses these keys to choose a word before it is typed.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return setOpen(true)
      if (!places.length) return
      setActive((now) => (now + (event.key === 'ArrowDown' ? 1 : -1) + places.length) % places.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      pick(places[active])
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div
      className="place-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <label className="field">
        <span>{label ?? L('Add a person or a place', 'कोई व्यक्ति या जगह जोड़ें')}</span>
        <input
          className="text-input"
          role="combobox"
          aria-expanded={open && places.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && places[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder={L('City or country, such as Toronto', 'शहर या देश, जैसे टोरंटो')}
          onFocus={(event) => {
            setOpen(true)
            // The keyboard covers the lower half of a phone, and the results open below the box.
            if (window.matchMedia('(pointer: coarse)').matches)
              event.currentTarget.closest('.place-picker')?.scrollIntoView({ block: 'start' })
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      <ul
        id={listId}
        className="place-list"
        role="listbox"
        aria-label={L('Places', 'जगहें')}
        hidden={!open || !places.length}
      >
        {places.map((place, index) => (
          <li
            key={`${place.zone}-${place.name}`}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the keyboard in the box, so the list does not close before the press counts.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => pick(place)}
          >
            <span>
              <strong>{place.name}</strong>{' '}
              {place.country && place.country !== place.name ? <span className="hint">{place.country}</span> : null}
            </span>{' '}
            <span className="hint">{offsetLabel(offsetMinutes(day, place.zone))}</span>
          </li>
        ))}
      </ul>
      <p className="hint" role="status">
        {open && typed && !places.length
          ? L(
              'No place found. Try a larger city nearby or the country.',
              'कोई जगह नहीं मिली। पास का बड़ा शहर या देश लिखकर देखें।',
            )
          : null}
      </p>
    </div>
  )
}
