import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { OfflineMark } from '../components/OfflineMark'
import { ToolIcon } from '../components/ToolIcon'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { isNewTool } from '../lib/newTool'
import { usePins } from '../lib/usePins'
import { CATEGORY_META, type ToolMeta } from '../registry'
import './toolList.css'

type CardProps = {
  tool: ToolMeta
  /** Names the category, where the cards around it come from several. */
  showTag?: boolean
  /** Small signs after the title, such as "good on a phone". */
  marks?: ReactNode
  onOpen?: (tool: ToolMeta) => void
}

function ToolCard({ tool, showTag, marks, onOpen }: CardProps) {
  const { isPinned, toggle } = usePins()
  const { t, language } = useI18n()
  const copy = toolText(language, tool)
  const pinned = isPinned(tool.id)
  return (
    <div className="tool-card" style={{ '--cat': CATEGORY_META[tool.category].color } as CSSProperties}>
      <Link
        className="tool-card-link"
        to={tool.path}
        onClick={(event) => {
          // Opened in another tab, this one stays as it is.
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onOpen?.(tool)
        }}
      >
        <ToolIcon icon={tool.icon} category={tool.category} />
        <span className="tool-card-text">
          <h3>
            {copy.title}
            {isNewTool(tool) ? <span className="badge badge-new">{t('nav.new')}</span> : null}
            {marks}
            <OfflineMark toolId={tool.id} />
          </h3>
          <p>{copy.blurb}</p>
          {showTag ? <span className="tool-tag">{t(`category.${tool.category}`)}</span> : null}
        </span>
      </Link>
      <button
        type="button"
        className="pin-btn"
        aria-pressed={pinned}
        aria-label={pinned ? `${t('nav.unpin')} ${copy.title}` : `${t('nav.pin')} ${copy.title}`}
        onClick={() => toggle(tool.id)}
      >
        <Star size={15} aria-hidden="true" />
      </button>
    </div>
  )
}

type GridProps = {
  tools: ToolMeta[]
  showTag?: boolean
  marks?: (tool: ToolMeta) => ReactNode
  id?: string
  /** Runs just before a tool opens, to hand it something. */
  onOpen?: (tool: ToolMeta) => void
}

/** Tool cards: a grid on a wide screen, one tidy list on a phone. */
export function ToolGrid({ tools, showTag, marks, id, onOpen }: GridProps) {
  return (
    <div className="grid-tools tool-list" id={id}>
      {tools.map((tool) => (
        <ToolCard key={tool.id} tool={tool} showTag={showTag} marks={marks?.(tool)} onOpen={onOpen} />
      ))}
    </div>
  )
}
