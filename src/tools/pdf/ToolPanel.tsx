import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  Link as LinkIcon,
  MessageSquare,
  MousePointer2,
  Pen,
  Signature,
  Slash,
  Square,
  SquareDashedBottom,
  Strikethrough,
  TextCursorInput,
  Type,
  Underline,
  type LucideIcon,
} from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import type { Annotation, LinkAnnotation, PageState } from '../../lib/pdfEdit'
import { useI18n } from '../../lib/i18n'
import { linkAddress } from '../../lib/linkAddress'
import { useTouch } from '../../lib/useMedia'
import { markName, type Look, type Say, type ToolMode } from './types'

const TOOLS: { id: ToolMode; icon: LucideIcon; en: string; hi: string }[] = [
  { id: 'select', icon: MousePointer2, en: 'Select', hi: 'चुनें' },
  { id: 'edit', icon: TextCursorInput, en: 'Edit words', hi: 'शब्द बदलें' },
  { id: 'text', icon: Type, en: 'Text', hi: 'टेक्स्ट' },
  { id: 'sign', icon: Signature, en: 'Sign', hi: 'हस्ताक्षर' },
  { id: 'pen', icon: Pen, en: 'Pen', hi: 'पेन' },
  { id: 'highlight', icon: Highlighter, en: 'Highlight', hi: 'हाइलाइट' },
  { id: 'underline', icon: Underline, en: 'Underline', hi: 'रेखांकन' },
  { id: 'strike', icon: Strikethrough, en: 'Strike out', hi: 'काटें' },
  { id: 'line', icon: Slash, en: 'Line', hi: 'लाइन' },
  { id: 'arrow', icon: ArrowUpRight, en: 'Arrow', hi: 'तीर' },
  { id: 'box', icon: Square, en: 'Box', hi: 'चौकोर' },
  { id: 'oval', icon: Circle, en: 'Oval', hi: 'गोल' },
  { id: 'image', icon: ImageIcon, en: 'Picture', hi: 'तस्वीर' },
  { id: 'link', icon: LinkIcon, en: 'Link', hi: 'लिंक' },
  { id: 'note', icon: MessageSquare, en: 'Comment', hi: 'टिप्पणी' },
  { id: 'whiteout', icon: Eraser, en: 'Whiteout', hi: 'सफ़ेद बॉक्स' },
  { id: 'redact', icon: SquareDashedBottom, en: 'Redact', hi: 'काला बॉक्स' },
]

export function ToolPicker({ tool, onTool }: { tool: ToolMode; onTool: (tool: ToolMode) => void }) {
  const { language } = useI18n()
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // On a phone the tools are one long row, and the chosen one may be out of sight.
    const strip = row.current?.querySelector<HTMLElement>('[role="radiogroup"]')
    const button = strip?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!strip || !button) return
    const [outer, inner] = [strip.getBoundingClientRect(), button.getBoundingClientRect()]
    if (inner.left < outer.left || inner.right > outer.right) {
      strip.scrollLeft += inner.left + inner.width / 2 - (outer.left + outer.width / 2)
    }
  }, [tool])
  return (
    <div className="pdf-tools" ref={row}>
      <Segmented
        label={language === 'hi' ? 'टूल' : 'Tool'}
        value={tool}
        options={TOOLS.map(({ id, icon: Icon, en, hi }) => ({
          value: id,
          label: (
            <>
              <Icon size={18} aria-hidden="true" />
              <span>{language === 'hi' ? hi : en}</span>
            </>
          ),
        }))}
        onChange={onTool}
      />
    </div>
  )
}

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field pdf-colour">
      <span>{label}</span>
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

type SliderProps = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}

function Slider({ label, value, min, max, step = 1, onChange }: SliderProps) {
  return (
    <label className="field">
      <span>
        {label}: {value} pt
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

function Fill({ L, value, onChange }: { L: Say; value: string | null; onChange: (value: string | null) => void }) {
  return (
    <div className="pdf-fill">
      <label className="pdf-check">
        <input
          type="checkbox"
          checked={value !== null}
          onChange={(event) => onChange(event.target.checked ? '#ffffff' : null)}
        />
        <span>{L('Fill it', 'अंदर रंग भरें')}</span>
      </label>
      {value !== null ? <Colour label={L('Fill colour', 'भरने का रंग')} value={value} onChange={onChange} /> : null}
    </div>
  )
}

/** Colours and sizes for the next mark. */
export function LookFields({
  tool,
  look,
  onLook,
}: {
  tool: ToolMode
  look: Look
  onLook: (look: Partial<Look>) => void
}) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  if (tool === 'highlight') {
    return (
      <Colour
        label={L('Highlight colour', 'हाइलाइट का रंग')}
        value={look.highlight}
        onChange={(highlight) => onLook({ highlight })}
      />
    )
  }
  if (tool === 'text') {
    return (
      <>
        <Colour
          label={L('Text colour', 'टेक्स्ट का रंग')}
          value={look.textColour}
          onChange={(textColour) => onLook({ textColour })}
        />
        <Slider
          label={L('Size', 'आकार')}
          min={6}
          max={72}
          value={look.textSize}
          onChange={(textSize) => onLook({ textSize })}
        />
      </>
    )
  }
  const drawn: ToolMode[] = ['pen', 'underline', 'strike', 'line', 'arrow', 'box', 'oval']
  if (!drawn.includes(tool)) return null
  const follows = tool === 'underline' || tool === 'strike'
  return (
    <>
      <Colour label={L('Colour', 'रंग')} value={look.colour} onChange={(colour) => onLook({ colour })} />
      {follows ? null : (
        <Slider
          label={L('Thickness', 'मोटाई')}
          min={0.5}
          max={12}
          step={0.5}
          value={look.width}
          onChange={(width) => onLook({ width })}
        />
      )}
      {tool === 'box' || tool === 'oval' ? (
        <Fill L={L} value={look.fill} onChange={(fill) => onLook({ fill })} />
      ) : null}
    </>
  )
}

type LinkFieldsProps = {
  ann: LinkAnnotation
  pages: PageState[]
  L: Say
  onSet: (part: Partial<LinkAnnotation>, what: string) => void
}

/** Where a link leads. */
function LinkFields({ ann, pages, L, onSet }: LinkFieldsProps) {
  const id = useId()
  const address = linkAddress(ann.url)
  const wrong = ann.url.trim() !== '' && !address
  const toPage = ann.page !== undefined
  const gone = toPage && !pages.some((page) => page.id === ann.page)
  return (
    <>
      <Segmented
        label={L('It opens', 'यह खोलता है')}
        value={toPage ? 'page' : 'web'}
        options={[
          { value: 'web', label: L('A web address', 'वेब पता') },
          { value: 'page', label: L('A page here', 'इसी फ़ाइल का पेज') },
        ]}
        onChange={(kind) => {
          const here = pages.findIndex((page) => page.annotations.some((other) => other.id === ann.id))
          onSet({ page: kind === 'page' ? (pages[here + 1] ?? pages[0]).id : undefined }, 'goal')
        }}
      />
      {toPage ? (
        <label className="field">
          <span>{L('Page to open', 'खुलने वाला पेज')}</span>
          <select
            className="text-input"
            value={gone ? '' : ann.page}
            onChange={(event) => onSet({ page: event.target.value }, 'goal')}
          >
            {gone ? <option value="">{L('Choose a page', 'पेज चुनें')}</option> : null}
            {pages.map((page, index) => (
              <option key={page.id} value={page.id}>
                {L(`Page ${index + 1}`, `पेज ${index + 1}`)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="field">
          <span>{L('Address, email or phone', 'पता, ईमेल या फ़ोन')}</span>
          <input
            className="text-input"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            placeholder="example.com"
            value={ann.url}
            aria-invalid={wrong || undefined}
            aria-describedby={id}
            data-first-field
            onChange={(event) => onSet({ url: event.target.value }, 'goal')}
          />
        </label>
      )}
      <p className="hint pdf-link-goal" id={id} role="status">
        {gone
          ? L(
              'The page it opened was deleted. Choose another one.',
              'जो पेज यह खोलता था, वह हटा दिया गया। दूसरा चुनें।',
            )
          : toPage
            ? null
            : address
              ? L(`Opens ${address}`, `यह खोलेगा: ${address}`)
              : wrong
                ? L('This is not an address that can be opened.', 'यह ऐसा पता नहीं है जो खुल सके।')
                : L('Type where the link should lead.', 'लिखें कि लिंक कहाँ ले जाए।')}
      </p>
    </>
  )
}

type MarkFieldsProps = {
  ann: Annotation
  pages: PageState[]
  onChange: (ann: Annotation, tag: string) => void
}

/** What can be changed about a mark that is already there. */
export function MarkFields({ ann, pages, onChange }: MarkFieldsProps) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const fields = useRef<HTMLDivElement>(null)
  const empty = (ann.kind === 'note' && !ann.text) || (ann.kind === 'link' && !ann.url && ann.page === undefined)
  const askFor = empty ? ann.id : null
  useEffect(() => {
    // A link or a comment that was just put down is nothing until something is typed.
    if (askFor) fields.current?.querySelector<HTMLElement>('[data-first-field]')?.focus()
  }, [askFor])
  const set = (part: object, what: string) => onChange({ ...ann, ...part } as Annotation, `${what}-${ann.id}`)
  return (
    <div className="pdf-mark-fields" ref={fields}>
      <span className="field-label">{markName(ann, L)}</span>
      {ann.kind === 'link' ? <LinkFields ann={ann} pages={pages} L={L} onSet={set} /> : null}
      {ann.kind === 'note' ? (
        <label className="field">
          <span>{L('Comment', 'टिप्पणी')}</span>
          <textarea
            className="text-input"
            rows={4}
            dir="auto"
            value={ann.text}
            data-first-field
            placeholder={L('What readers will see', 'पढ़ने वालों को जो दिखेगा')}
            onChange={(event) => set({ text: event.target.value }, 'words')}
          />
        </label>
      ) : null}
      {ann.kind === 'text' ? (
        <>
          <label className="field">
            <span>{L('Words', 'शब्द')}</span>
            <textarea
              className="text-input"
              rows={Math.min(5, ann.text.split('\n').length + 1)}
              dir="auto"
              value={ann.text}
              onChange={(event) => set({ text: event.target.value }, 'words')}
            />
          </label>
          <Slider
            label={L('Size', 'आकार')}
            min={4}
            max={Math.max(72, Math.ceil(ann.size))}
            value={ann.size}
            onChange={(size) => set({ size }, 'size')}
          />
        </>
      ) : null}
      {ann.kind !== 'image' && ann.kind !== 'link' && ann.kind !== 'redact' && ann.kind !== 'whiteout' ? (
        <Colour label={L('Colour', 'रंग')} value={ann.color} onChange={(color) => set({ color }, 'colour')} />
      ) : null}
      {ann.kind === 'pen' || ann.kind === 'line' || ann.kind === 'shape' ? (
        <Slider
          label={L('Thickness', 'मोटाई')}
          min={0.5}
          max={Math.max(12, Math.ceil(ann.width))}
          step={0.1}
          value={ann.width}
          onChange={(width) => set({ width }, 'width')}
        />
      ) : null}
      {ann.kind === 'shape' ? (
        <Fill L={L} value={ann.fill ?? null} onChange={(fill) => set({ fill: fill ?? undefined }, 'fill')} />
      ) : null}
    </div>
  )
}

/** On a phone the tools sit at the foot of the screen, over the page, so their settings can be folded away. */
export function ToolDock({ tool, picker, children }: { tool: ToolMode; picker: ReactNode; children: ReactNode }) {
  const { language } = useI18n()
  const touch = useTouch()
  // On a short phone they would hide the whole page right after a file is opened, for one line of help.
  const [open, setOpen] = useState(() => tool !== 'select' || window.innerHeight > 700)
  const before = useRef(tool)
  useEffect(() => {
    if (before.current === tool) return
    before.current = tool
    setOpen(true)
  }, [tool])
  const words = open
    ? language === 'hi'
      ? 'सेटिंग छिपाएँ'
      : 'Hide settings'
    : language === 'hi'
      ? 'सेटिंग दिखाएँ'
      : 'Show settings'
  return (
    <aside
      className="panel pdf-toolbox"
      data-open={open}
      aria-label={language === 'hi' ? 'टूल' : 'Tools'}
      // While someone types, the menu at the foot of the screen is away. It would come back as soon as the box loses the
      // keyboard, push the tools up, and the press would miss its button.
      onMouseDown={(event) => {
        if (touch && event.target instanceof Element && event.target.closest('button')) event.preventDefault()
      }}
    >
      <div className="pdf-dock-row">
        {picker}
        <button
          type="button"
          className="icon-btn pdf-dock-fold"
          aria-expanded={open}
          aria-label={words}
          title={words}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronUp size={18} aria-hidden="true" />}
        </button>
      </div>
      <div className="pdf-options">{children}</div>
    </aside>
  )
}
