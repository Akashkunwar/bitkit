import { useState, type DragEvent } from 'react'
import { ChevronDown, ChevronUp, Download, Plus, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { useUnsavedWork } from '../../lib/unsaved'
import { useRemoval } from '../../lib/useRemoval'
import { CopyImageButton } from '../../components/CopyImageButton'
import { canvasPicture } from '../../lib/copyImage'

const TIERS = ['S', 'A', 'B', 'C', 'D'] as const
const POOL = 'pool'

type Tier = (typeof TIERS)[number]
type Slot = Tier | typeof POOL
type Item = { id: number; label: string; tier: Slot }

const TIER_COLORS: Record<Tier, string> = {
  S: '#ff7f7f',
  A: '#ffbf7f',
  B: '#ffdf7f',
  C: '#bfff7f',
  D: '#7fbfff',
}

const ORDER: Slot[] = [...TIERS, POOL]

function drawBoard(items: Item[]): HTMLCanvasElement | null {
  const width = 960
  const labelW = 96
  const pad = 12
  const chipH = 44
  const gap = 8
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const font = '500 17px ui-sans-serif, system-ui, sans-serif'
  ctx.font = font
  // Lay chips out per tier first so each row grows to fit its labels.
  const rows = TIERS.map((tier) => {
    const chips: { x: number; y: number; w: number; label: string }[] = []
    let x = labelW + pad
    let y = pad
    for (const item of items.filter((i) => i.tier === tier)) {
      const label = item.label.length > 40 ? `${item.label.slice(0, 39)}…` : item.label
      const w = Math.min(width - labelW - pad * 2, ctx.measureText(label).width + 28)
      if (x + w > width - pad && x > labelW + pad) {
        x = labelW + pad
        y += chipH + gap
      }
      chips.push({ x, y, w, label })
      x += w + gap
    }
    return { tier, chips, height: Math.max(88, y + chipH + pad) }
  })
  canvas.width = width
  canvas.height = rows.reduce((sum, r) => sum + r.height, 0) + (rows.length - 1) * 2
  ctx.fillStyle = '#1a1a17'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  let top = 0
  for (const row of rows) {
    ctx.fillStyle = TIER_COLORS[row.tier]
    ctx.fillRect(0, top, labelW, row.height)
    ctx.fillStyle = '#262622'
    ctx.fillRect(labelW, top, width - labelW, row.height)
    ctx.fillStyle = '#1a1a17'
    ctx.font = '700 34px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(row.tier, labelW / 2, top + row.height / 2)
    ctx.font = font
    ctx.textAlign = 'left'
    for (const chip of row.chips) {
      ctx.fillStyle = '#f4f1ea'
      ctx.beginPath()
      ctx.roundRect(chip.x, top + chip.y, chip.w, chipH, 8)
      ctx.fill()
      ctx.fillStyle = '#1c1915'
      ctx.fillText(chip.label, chip.x + 14, top + chip.y + chipH / 2 + 1)
    }
    top += row.height + 2
  }
  return canvas
}

export default function TierTool() {
  const takeOut = useRemoval()
  const [draft, setDraft] = useState('')
  const [items, setItems] = useState<Item[]>([
    { id: 1, label: 'Local only', tier: 'S' },
    { id: 2, label: 'No account', tier: 'A' },
    { id: 3, label: 'Works offline', tier: POOL },
  ])
  useUnsavedWork(items)
  const [nextId, setNextId] = useState(4)
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<Slot | null>(null)

  const add = () => {
    const labels = draft
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!labels.length) return
    setItems([...items, ...labels.map((label, i) => ({ id: nextId + i, label, tier: POOL as Slot }))])
    setNextId(nextId + labels.length)
    setDraft('')
  }

  const moveTo = (id: number, tier: Slot) => setItems((list) => list.map((i) => (i.id === id ? { ...i, tier } : i)))

  const step = (item: Item, dir: -1 | 1) => {
    const index = ORDER.indexOf(item.tier)
    const next = ORDER[Math.min(ORDER.length - 1, Math.max(0, index + dir))]
    moveTo(item.id, next)
  }

  const download = () => {
    const canvas = drawBoard(items)
    canvas?.toBlob((blob) => blob && void downloadNamed(blob, 'tier-list.png'), 'image/png')
  }

  const dropProps = (slot: Slot) => ({
    onDragOver: (e: DragEvent) => {
      if (dragId === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (over !== slot) setOver(slot)
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      if (dragId !== null) moveTo(dragId, slot)
      setDragId(null)
      setOver(null)
    },
  })

  const chip = (item: Item) => (
    <li
      key={item.id}
      className="tier-chip"
      draggable
      data-dragging={dragId === item.id || undefined}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', item.label)
        setDragId(item.id)
      }}
      onDragEnd={() => {
        setDragId(null)
        setOver(null)
      }}
    >
      <span className="tier-chip-label">{item.label}</span>
      <span className="tier-chip-actions">
        <button
          type="button"
          className="tier-chip-btn"
          aria-label={`Move ${item.label} up a tier`}
          disabled={item.tier === 'S'}
          onClick={() => step(item, -1)}
        >
          <ChevronUp size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="tier-chip-btn"
          aria-label={`Move ${item.label} down a tier`}
          disabled={item.tier === POOL}
          onClick={() => step(item, 1)}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="tier-chip-btn"
          aria-label={`Remove ${item.label}`}
          onClick={() =>
            takeOut(
              items,
              setItems,
              items.filter((row) => row.id !== item.id),
              { name: item.label },
            )
          }
        >
          <X size={14} aria-hidden="true" />
        </button>
      </span>
    </li>
  )

  const pool = items.filter((i) => i.tier === POOL)
  const ranked = items.length - pool.length

  return (
    <ToolLayout title="Tier list" lede="Rank your own labels from best to worst, then save the board as a picture.">
      <form
        className="tier-add"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <label className="field tier-add-field">
          <span>New label</span>
          <input
            value={draft}
            placeholder="One label, or several split by commas"
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button type="submit" className="btn" disabled={!draft.trim()}>
          <Plus size={16} aria-hidden="true" />
          Add
        </button>
        <button type="button" className="btn btn-primary" disabled={!ranked} onClick={download}>
          <Download size={16} aria-hidden="true" />
          Download PNG{' '}
        </button>
        <CopyImageButton image={ranked ? () => canvasPicture(drawBoard(items)) : null} />
      </form>

      <div className="tier-board" role="list" aria-label="Tiers">
        {TIERS.map((tier) => (
          <div
            key={tier}
            className="tier-row"
            role="listitem"
            data-over={over === tier || undefined}
            {...dropProps(tier)}
          >
            <div className="tier-label" style={{ background: TIER_COLORS[tier] }}>
              {tier}
            </div>
            <ul className="tier-items" aria-label={`Tier ${tier}`}>
              {items.filter((i) => i.tier === tier).map(chip)}
            </ul>
          </div>
        ))}
      </div>

      <section className="tier-pool" data-over={over === POOL || undefined} {...dropProps(POOL)}>
        <h3 className="tier-pool-title">
          Unranked <span className="muted">· {pool.length}</span>
        </h3>
        {pool.length ? (
          <ul className="tier-items">{pool.map(chip)}</ul>
        ) : (
          <p className="hint">New labels land here. Drag them onto a tier, or use the arrows.</p>
        )}
      </section>
    </ToolLayout>
  )
}
