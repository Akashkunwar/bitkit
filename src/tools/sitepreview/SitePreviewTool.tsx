import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, RotateCcw } from 'lucide-react'
import { ColourInput } from '../../components/ColourInput'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { flatten, parseColour, readColourList } from '../../lib/colourText'
import { parseHex, ratioText, rgbToHex } from '../../lib/contrast'
import { downloadNamed } from '../../lib/download'
import { FONT_PAIRS } from '../../lib/fontPairs'
import { useI18n } from '../../lib/i18n'
import { isColour } from '../../lib/prefs'
import {
  assignRoles,
  darkFrom,
  fontsIn,
  PLACES,
  ROLES,
  SAMPLE_COLOURS,
  siteCss,
  siteWarnings,
  type Place,
  type Role,
  type SiteColours,
} from '../../lib/siteColours'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'
import { SamplePage } from './SamplePage'
import './sitepreview.css'

const VIEWS = ['both', 'light', 'dark'] as const
type View = (typeof VIEWS)[number]
type Side = 'light' | 'dark'
type OwnFont = { file: string; family: string; use: 'heading' | 'body' | 'both' }

const FONT_FILE = /\.(?:ttf|otf|woff2?)$/i
const allColours = (colours: { [name: string]: unknown }) => ROLES.every((role) => isColour(colours[role]))
let fonts = 0

export default function SitePreviewTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [view, setView] = useState<View>('both')
  const [side, setSide] = useState<Side>('light')
  const [light, setLight] = useState<SiteColours>(SAMPLE_COLOURS)
  /** Dark colours follow the light ones until one of them is changed by hand. */
  const [own, setOwn] = useState(false)
  const [ownDark, setOwnDark] = useState<SiteColours>(() => darkFrom(SAMPLE_COLOURS))
  const [heading, setHeading] = useState(FONT_PAIRS[0].heading)
  const [body, setBody] = useState(FONT_PAIRS[0].body)
  const [pasted, setPasted] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [font, setFont] = useState<OwnFont | null>(null)
  /** Text in a colour box that is not a colour yet. */
  const [typing, setTyping] = useState<{ side: Side; role: Role; text: string } | null>(null)
  const face = useRef<FontFace | null>(null)
  useEffect(() => () => void (face.current && document.fonts.delete(face.current)), [])

  const reset = useRemembered('sitepreview', {
    view: [view, setView, VIEWS],
    light: [light, setLight as (value: { [name: string]: string | number | boolean }) => void, allColours],
    own: [own, setOwn],
    dark: [ownDark, setOwnDark as (value: { [name: string]: string | number | boolean }) => void, allColours],
    heading: [heading, setHeading, (value: string) => value.length <= 300],
    body: [body, setBody, (value: string) => value.length <= 300],
  })

  const dark = useMemo(() => (own ? ownDark : darkFrom(light)), [own, ownDark, light])
  const sides: Record<Side, SiteColours> = { light, dark }
  const shown: Side[] = view === 'both' ? ['light', 'dark'] : [view]

  const change = (where: Side, role: Role, hex: string) => {
    if (where === 'light') return setLight((now) => ({ ...now, [role]: hex }))
    setOwnDark({ ...dark, [role]: hex })
    setOwn(true)
  }

  const takeText = (text: string): boolean => {
    const roles = assignRoles(readColourList(text).colours)
    const named = fontsIn(text)
    if (roles) {
      setLight(roles)
      setOwn(false)
      setTyping(null)
    }
    if (named.heading) setHeading(named.heading)
    if (named.body) setBody(named.body)
    return !!roles || !!named.heading || !!named.body
  }

  const openFont = async (files: File[]) => {
    const file = files.find((item) => FONT_FILE.test(item.name))
    setProblem(null)
    if (!file) return setProblem(L('Choose a TTF, OTF, WOFF or WOFF2 file.', 'TTF, OTF, WOFF या WOFF2 फ़ाइल चुनें।'))
    try {
      const family = `bitkit-site-${(fonts += 1)}`
      const next = await new FontFace(family, await file.arrayBuffer()).load()
      if (face.current) document.fonts.delete(face.current)
      face.current = next
      document.fonts.add(next)
      setFont({ file: file.name, family, use: 'heading' })
    } catch {
      setProblem(L('This font could not be opened.', 'यह फ़ॉन्ट नहीं खुल सका।'))
    }
  }

  useHandoff((payload) => {
    if (payload.text) takeText(payload.text)
    const file = payload.files?.find((item) => FONT_FILE.test(item.name))
    if (file) void openFont([file])
    else
      void payload.files
        ?.find((item) => item.size < 1_000_000)
        ?.text()
        .then(takeText)
  })

  const withFont = (stack: string, use: 'heading' | 'body') =>
    font && (font.use === use || font.use === 'both') ? `'${font.family}', ${stack}` : stack
  const pair = FONT_PAIRS.find((item) => item.heading === heading && item.body === body)

  const ROLE: Record<Role, string> = {
    background: L('Background', 'पृष्ठभूमि'),
    surface: L('Cards', 'कार्ड'),
    text: L('Text', 'टेक्स्ट'),
    primary: L('Buttons and links', 'बटन और लिंक'),
    accent: L('Accent', 'दूसरा रंग'),
  }
  const PLACE: Record<Place, string> = {
    words: L('Text on the background', 'पृष्ठभूमि पर टेक्स्ट'),
    cardWords: L('Text on a card', 'कार्ड पर टेक्स्ट'),
    quiet: L('Small grey text on a card', 'कार्ड पर छोटा हल्का टेक्स्ट'),
    links: L('Links on the background', 'पृष्ठभूमि पर लिंक'),
    button: L('Words on the main button', 'मुख्य बटन पर शब्द'),
    chart: L('Accent colour in the chart', 'चार्ट में दूसरा रंग'),
  }
  const sideName = (which: Side) => (which === 'light' ? L('Light', 'हल्का') : L('Dark', 'गहरा'))
  const css = siteCss(light, dark, heading, body)
  const warnings = { light: siteWarnings(light), dark: siteWarnings(dark) }
  const weak = shown.reduce((sum, which) => sum + warnings[which].length, 0)

  return (
    <ToolLayout
      title="Sample website"
      lede="See your colours and fonts on a small website, light and dark, before you build it."
    >
      <div className="split">
        <div className="stack">
          <Segmented
            label={L('Show', 'दिखाएँ')}
            value={view}
            onChange={(next) => {
              setView(next)
              if (next !== 'both') setSide(next)
            }}
            options={[
              { value: 'both', label: L('Both', 'दोनों') },
              { value: 'light', label: L('Light', 'हल्का') },
              { value: 'dark', label: L('Dark', 'गहरा') },
            ]}
          />
          <div className="site-frames">
            {shown.map((which) => (
              <figure key={which}>
                <figcaption>{sideName(which)}</figcaption>
                <SamplePage
                  colours={sides[which]}
                  heading={withFont(heading, 'heading')}
                  body={withFont(body, 'body')}
                  weak={warnings[which].map((item) => item.place)}
                  dark={which === 'dark'}
                />
              </figure>
            ))}
          </div>
          <section className="panel stack pf-stack">
            <h2>{L('Easy to read?', 'पढ़ने में आसान?')}</h2>
            <p role="status">
              {weak
                ? L(
                    `${weak} ${weak === 1 ? 'place is' : 'places are'} hard to read. The numbers show where.`,
                    `${weak} ${weak === 1 ? 'जगह' : 'जगहों'} पर पढ़ना मुश्किल है। अंक बताते हैं कि कहाँ।`,
                  )
                : L('Yes. Every colour passes the WCAG AA check.', 'हाँ। हर रंग WCAG AA जाँच में पास है।')}
            </p>
            {shown.map((which) =>
              warnings[which].length ? (
                <div key={which} className="stack">
                  {shown.length > 1 ? <h3>{sideName(which)}</h3> : null}
                  <ul className="site-warnings">
                    {warnings[which].map(({ place, ratio, need, role, fix }) => (
                      <li key={place}>
                        <b className="site-mark">{PLACES.indexOf(place) + 1}</b>
                        <span>
                          {PLACE[place]}: {ratioText(ratio)} : 1. {L(`It needs ${need} : 1.`, `${need} : 1 चाहिए।`)}
                        </span>
                        {fix ? (
                          <button type="button" className="btn btn-sm" onClick={() => change(which, role, fix)}>
                            <span className="site-dot" style={{ background: fix }} aria-hidden="true" />
                            {L(`Use ${fix} for ${ROLE[role].toLowerCase()}`, `${ROLE[role]} के लिए ${fix} लें`)}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
          </section>
        </div>

        <aside className="panel stack pf-stack">
          <h2>{L('Colours', 'रंग')}</h2>
          <Segmented
            label={L('Change', 'बदलें')}
            value={side}
            onChange={(next) => {
              setSide(next)
              setTyping(null)
              if (view !== 'both') setView(next)
            }}
            block
            options={[
              { value: 'light', label: L('Light', 'हल्का') },
              { value: 'dark', label: L('Dark', 'गहरा') },
            ]}
          />
          {ROLES.map((role) => (
            <ColourInput
              key={`${side}-${role}`}
              label={ROLE[role]}
              value={typing?.role === role && typing.side === side ? typing.text : sides[side][role]}
              fallback={sides[side][role]}
              onChange={(text) => {
                const colour = parseColour(text)
                // A half-typed colour stays in the box, and the page keeps the last good one.
                setTyping(isColour(text) ? null : { side, role, text })
                const below = parseHex(role === 'background' ? '#ffffff' : sides[side].background)
                if (colour && below) change(side, role, rgbToHex(flatten(colour, below)))
              }}
            />
          ))}
          {typing?.side === side && (parseColour(typing.text)?.alpha ?? 1) < 1 ? (
            <p className="hint" role="status">
              {L(
                `That colour is see-through, so the page and the CSS use ${sides[side][typing.role]}, the way it looks here.`,
                `यह रंग पारदर्शी है, इसलिए पेज और CSS में ${sides[side][typing.role]} लगा है, जैसा यह यहाँ दिखता है।`,
              )}
            </p>
          ) : null}
          {side === 'dark' ? (
            own ? (
              <button type="button" className="btn btn-block" onClick={() => setOwn(false)}>
                {L('Make them from the light colours again', 'इन्हें फिर से हल्के रंगों से बनाएँ')}
              </button>
            ) : (
              <p className="hint">
                {L(
                  'These are made from the light colours. Change any of them.',
                  'ये हल्के रंगों से बने हैं। कोई भी बदल सकते हैं।',
                )}
              </p>
            )
          ) : null}
          <label className="field">
            <span>{L('Or paste a palette', 'या पैलेट पेस्ट करें')}</span>
            <textarea
              className="code-area"
              rows={3}
              spellCheck={false}
              value={pasted}
              placeholder={'#fbfaf5, #1f2421, #1c5e41'}
              onChange={(event) => {
                setPasted(event.target.value)
                setProblem(null)
              }}
            />
          </label>
          <button
            type="button"
            className="btn btn-block"
            onClick={() =>
              setProblem(
                takeText(pasted)
                  ? null
                  : L(
                      'No colours found. Paste codes such as #1c5e41.',
                      'कोई रंग नहीं मिला। #1c5e41 जैसे कोड पेस्ट करें।',
                    ),
              )
            }
          >
            {L('Use these colours', 'ये रंग लगाएँ')}
          </button>
          {problem ? <ErrorText report={false}>{problem}</ErrorText> : null}

          <h2>{L('Fonts', 'फ़ॉन्ट')}</h2>
          <label className="field">
            <span>{L('Font pair', 'फ़ॉन्ट की जोड़ी')}</span>
            <select
              value={pair?.id ?? ''}
              onChange={(event) => {
                const next = FONT_PAIRS.find((item) => item.id === event.target.value)
                if (next) {
                  setHeading(next.heading)
                  setBody(next.body)
                }
              }}
            >
              {pair ? null : <option value="">{L('My own', 'मेरे अपने')}</option>}
              {FONT_PAIRS.map((item) => (
                <option key={item.id} value={item.id}>
                  {L(item.label, item.hi)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{L('Heading font', 'शीर्षक का फ़ॉन्ट')}</span>
            <input
              className="text-input"
              spellCheck={false}
              maxLength={300}
              value={heading}
              onChange={(event) => setHeading(event.target.value)}
            />
          </label>
          <label className="field">
            <span>{L('Text font', 'टेक्स्ट का फ़ॉन्ट')}</span>
            <input
              className="text-input"
              spellCheck={false}
              maxLength={300}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <DropZone
            compact
            sample={false}
            accept=".ttf,.otf,.woff,.woff2"
            label={font ? font.file : L('Try a font file of your own', 'अपनी फ़ॉन्ट फ़ाइल आज़माएँ')}
            buttonLabel={L('Choose font', 'फ़ॉन्ट चुनें')}
            onFiles={(files) => void openFont(files)}
          />
          {font ? (
            <Segmented
              label={L('Use it for', 'इसे लगाएँ')}
              value={font.use}
              onChange={(use) => setFont({ ...font, use })}
              block
              options={[
                { value: 'heading', label: L('Headings', 'शीर्षक') },
                { value: 'body', label: L('Text', 'टेक्स्ट') },
                { value: 'both', label: L('Both', 'दोनों') },
              ]}
            />
          ) : null}

          <h2>CSS</h2>
          <textarea className="code-area" rows={8} readOnly value={css} aria-label="CSS" />
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(css, 'css')}>
              {copied === 'css' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied === 'css' ? L('Copied', 'कॉपी हो गया') : L('Copy CSS', 'CSS कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void downloadNamed(new Blob([css], { type: 'text/css' }), 'site-colours.css')}
            >
              {L('Download', 'डाउनलोड करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                reset()
                setFont(null)
                setPasted('')
                setTyping(null)
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              {L('Start again', 'फिर से शुरू करें')}
            </button>
          </div>
          <SendTo from="sitepreview" text={css} />
        </aside>
      </div>
    </ToolLayout>
  )
}
