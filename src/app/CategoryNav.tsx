import { useEffect, useRef, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { LayoutGrid } from 'lucide-react'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { useI18n } from '../lib/i18n'
import { CATEGORIES, CATEGORY_META, type ToolCategory } from '../registry'

type Props = {
  current?: ToolCategory
  /** What is typed in the search box, so choosing a category narrows that search. */
  text?: string
}

/** One link per category. On phones the row scrolls sideways. */
export function CategoryNav({ current, text = '' }: Props) {
  const { t, language } = useI18n()
  const hidden = useHiddenCategories()
  const search = text.trim() ? `?q=${encodeURIComponent(text.trim())}` : ''

  // Keep the page you are on in view in the row.
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const box = row.current
    const pill = box?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!box || !pill || box.scrollWidth <= box.clientWidth) return
    const left = pill.offsetLeft - box.offsetLeft
    if (left < box.scrollLeft || left + pill.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollTo({ left: Math.max(0, left - 16) })
    }
  }, [current])

  return (
    <nav ref={row} className="filter-row" aria-label={language === 'hi' ? 'श्रेणियाँ' : 'Categories'}>
      <Link
        className={current ? 'filter-pill' : 'filter-pill is-on'}
        to={`/${search}`}
        aria-current={current ? undefined : 'page'}
      >
        <LayoutGrid size={15} aria-hidden="true" />
        {t('home.all')}
      </Link>
      {CATEGORIES.filter((category) => category === current || !hidden.has(category)).map((category) => {
        const { icon: Icon, color, path } = CATEGORY_META[category]
        const on = category === current
        return (
          <Link
            key={category}
            className={on ? 'filter-pill is-on' : 'filter-pill'}
            style={{ '--cat': color } as CSSProperties}
            to={path + search}
            aria-current={on ? 'page' : undefined}
          >
            <Icon size={15} aria-hidden="true" />
            {t(`category.${category}`)}
          </Link>
        )
      })}
    </nav>
  )
}
