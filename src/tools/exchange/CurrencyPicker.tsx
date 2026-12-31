import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { currencies, findCurrencies } from '../../lib/exchange'
import { useI18n } from '../../lib/i18n'

type Props = { label: string; value: string; onChange: (code: string) => void }

/** The chosen currency in a box. Pressing it opens the whole list, and typing makes the list shorter. */
export function CurrencyPicker({ label, value, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const id = useId()
  const list = useRef<HTMLUListElement>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const open = typed !== null

  const all = useMemo(() => currencies(language), [language])
  const found = useMemo(() => findCurrencies(all, typed ?? ''), [all, typed])
  const chosen = all.find(({ code }) => code === value)

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active, found])

  const show = () => {
    if (open) return
    setTyped('')
    setActive(
      Math.max(
        0,
        all.findIndex(({ code }) => code === value),
      ),
    )
  }
  const pick = (code: string | undefined) => {
    if (code) onChange(code)
    setTyped(null)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // A Hindi keyboard uses these keys to choose a word before it is typed.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return show()
      if (found.length) setActive((now) => (now + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length)
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      pick(found[active]?.code)
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setTyped(null)
    }
  }

  return (
    <div className="field currency-picker">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="text-input"
        role="combobox"
        aria-expanded={open && found.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && found[active] ? `${id}-${found[active].code}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={typed ?? `${value} ${chosen?.name ?? ''}`.trim()}
        placeholder={L('Currency or country', 'मुद्रा या देश')}
        onClick={(event) => {
          show()
          // The keyboard covers the lower half of a phone, and the list opens below the box.
          if (window.matchMedia('(pointer: coarse)').matches)
            event.currentTarget.closest('.currency-picker')?.scrollIntoView({ block: 'start' })
        }}
        onChange={(event) => {
          // The first key pressed replaces the name of the chosen currency.
          setTyped(open ? event.target.value : event.target.value.replace(`${value} ${chosen?.name ?? ''}`.trim(), ''))
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setTyped(null)}
      />
      <ul
        id={`${id}-list`}
        ref={list}
        className="currency-list"
        role="listbox"
        aria-label={label}
        hidden={!open || !found.length}
      >
        {open
          ? found.map(({ code, name }, index) => (
              <li
                key={code}
                id={`${id}-${code}`}
                role="option"
                aria-selected={code === value}
                data-active={index === active}
                // Keeps the box focused, so the list does not close before the press counts.
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(code)}
              >
                <strong>{code}</strong> <span>{name === code ? '' : name}</span>
              </li>
            ))
          : null}
      </ul>
      {open && !found.length ? (
        <p className="hint currency-none" role="status">
          {L('No currency found. Try the name of the country.', 'कोई मुद्रा नहीं मिली। देश का नाम लिखकर देखें।')}
        </p>
      ) : null}
    </div>
  )
}
