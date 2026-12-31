/**
 * The picture shown when a page's link is shared: the tool's icon, its name
 * and one line about it. scripts/share-images.ts turns it into a PNG at the end
 * of a build, once for every page and language.
 */
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Logo } from '../app/Brand'
import type { Language } from '../lib/i18n'
import { SHARE_IMAGE } from '../lib/pageMeta'
import type { ToolCategory } from '../registry'
import tokens from '../styles/tokens.css?raw'

type Weight = 400 | 700

/**
 * Writes text as an outline: SVG path data at a size of 1000, standing on y = 0
 * with up as positive, and its width. Outlines because the renderer sets Hindi
 * letters on top of each other when it is given plain text.
 */
export type Pen = (text: string, weight: Weight) => { d: string; width: number }

type Card = {
  title: string
  blurb: string
  icon?: LucideIcon
  category?: ToolCategory
  language: Language
}

const { width: WIDTH, height: HEIGHT } = SHARE_IMAGE
const MARGIN = 84
const ROOM = WIDTH - MARGIN * 2
/** The words sit between these, with a gap between the name and the sentence. */
const TOP = 264
const BOTTOM = 584
const GAP = 30

/** A colour of the Dark theme, by its token name. */
function dark(name: string): string {
  const theme = tokens.slice(tokens.indexOf("[data-theme='dark']"))
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{3,8})`, 'i').exec(theme)
  if (!found) throw new Error(`tokens.css has no --${name} in its dark theme, so the share images cannot be drawn.`)
  return found[1]
}

/** The page title without the site's name, which the card shows by itself. */
export function shortTitle(title: string): string {
  return title.replace(/ \| BitKit$/, '').replace(/^BitKit: /, '')
}

/** Breaks text into lines no wider than the card. */
export function wrap(text: string, size: number, weight: Weight, pen: Pen): string[] {
  const lines: string[] = []
  // A number stays with its unit, so no line starts with a lone "KB".
  for (const word of text.match(/\d+\s+(?:KB|MB)\S*|\S+/g) ?? []) {
    const last = lines.length - 1
    const longer = `${lines[last]} ${word}`
    if (last >= 0 && (pen(longer, weight).width * size) / 1000 <= ROOM) lines[last] = longer
    else lines.push(word)
  }
  return lines
}

type Block = { size: number; lines: string[]; leading: number }

const heightOf = ({ size, lines, leading }: Block) => size + (lines.length - 1) * size * leading

/** The largest sizes at which the name and the sentence both fit under the icon. */
function layOut(title: string, blurb: string, language: Language, pen: Pen): [Block, Block] {
  // Devanagari has marks above and below the letters, so its lines need more room.
  const extra = language === 'hi' ? 0.2 : 0
  let best: [Block, Block] | null = null
  for (const size of [88, 76, 64, 54]) {
    const name = { size, lines: wrap(title, size, 700, pen), leading: 1.18 + extra }
    if (name.lines.length > 2) continue
    for (const small of [38, 34, 30]) {
      const about = { size: small, lines: wrap(blurb, small, 400, pen), leading: 1.4 + extra }
      best = [name, about]
      if (heightOf(name) + GAP + heightOf(about) <= BOTTOM - TOP) return best
    }
  }
  if (!best) throw new Error(`"${title}" is too long for a share image.`)
  // Too much to say: keep as much of the sentence as there is room for.
  const [name, about] = best
  while (heightOf(name) + GAP + heightOf(about) > BOTTOM - TOP) about.lines.pop()
  about.lines[about.lines.length - 1] = about.lines[about.lines.length - 1].replace(/[\s,;:]*\S+$/, '…')
  return [name, about]
}

function drawLines({ size, lines, leading }: Block, top: number, weight: Weight, fill: string, pen: Pen): ReactNode {
  return lines.map((line, index) => (
    <path
      key={line}
      d={pen(line, weight).d}
      transform={`translate(${MARGIN} ${top + size * (0.82 + index * leading)}) scale(${size / 1000} ${-size / 1000})`}
      fill={fill}
    />
  ))
}

/** A square picture of a tool's icon, for the installed app's menu. */
export function iconTile(Icon: LucideIcon, category: ToolCategory): string {
  return renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={192} height={192} viewBox="0 0 192 192">
      <rect width={192} height={192} fill={dark('bg')} />
      <Icon x={48} y={48} width={96} height={96} color={dark(`cat-${category.toLowerCase()}`)} strokeWidth={2} />
    </svg>,
  )
}

export function shareCard({ title, blurb, icon: Icon, category, language }: Card, pen: Pen): string {
  const colour = category ? dark(`cat-${category.toLowerCase()}`) : dark('ink')
  const [name, about] = layOut(title, blurb, language, pen)
  return renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <rect width={WIDTH} height={HEIGHT} fill={dark('bg')} />
      <rect width={WIDTH} height={10} fill={colour} />
      {Icon ? (
        <>
          <rect x={MARGIN} y={84} width={136} height={136} rx={30} fill={colour} fillOpacity={0.16} />
          <Icon x={MARGIN + 32} y={116} width={72} height={72} color={colour} strokeWidth={2} />
        </>
      ) : (
        <svg x={MARGIN} y={84} width={136} height={136} viewBox="0 0 64 64">
          <Logo size={64} />
        </svg>
      )}
      {drawLines(name, TOP, 700, dark('ink'), pen)}
      {drawLines(about, TOP + heightOf(name) + GAP, 400, dark('muted'), pen)}
      <svg x={WIDTH - MARGIN - 192} y={84} width={56} height={56} viewBox="0 0 64 64">
        <Logo size={64} />
      </svg>
      <path
        d={pen('BitKit', 700).d}
        transform={`translate(${WIDTH - MARGIN - 118} 126) scale(0.042 -0.042)`}
        fill={dark('ink')}
      />
    </svg>,
  )
}
