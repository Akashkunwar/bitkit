import { useDeferredValue, useMemo } from 'react'
import { ImageDown, Play, ShieldCheck, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { htmlPreview, PREVIEW_SANDBOX } from '../../lib/htmlPreview'
import { useI18n } from '../../lib/i18n'
import { readText } from '../../lib/textEncoding'
import './safePreview.css'

/** `allowed` holds the sites the visitor let this page load from. It belongs to the page, so another one starts empty. */
export type LookedAt = { html: string; allowed: readonly string[] }

/** This many sites are named; a newsletter can use dozens. */
const NAMED = 4
/** More than this at once was not typed. */
const LONGEST_WORD = 30
let drawn = 0

type Props = {
  page: LookedAt
  onChange: (page: LookedAt) => void
  onClear: () => void
  onRun: () => void
}

/** Somebody else's HTML, looked at without telling them: nothing runs, and nothing loads until it is asked for. */
export function SafePreview({ page, onChange, onClear, onRun }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const settled = useDeferredValue(page)
  const { hosts, remote, turn, doc } = useMemo(() => {
    const sealed = htmlPreview(settled.html)
    const remote = sealed.hosts.length > 0 && sealed.hosts.every((host) => settled.allowed.includes(host))
    return {
      hosts: sealed.hosts,
      remote,
      // A frame of its own each time: a new page in the same frame adds a step to the Back button.
      turn: (drawn += 1),
      doc: remote ? htmlPreview(settled.html, { remote: true }).page : sealed.page,
    }
  }, [settled])

  const more = hosts.length - NAMED
  const sites = hosts.slice(0, NAMED).join(', ') + (more > 0 ? L(` and ${more} more`, ` और ${more} और`) : '')
  const open = async (files: File[]) => {
    const { text } = await readText(files[0])
    onChange({ html: text, allowed: [] })
  }

  return (
    <div className="safe-look">
      <DropZone
        compact
        accept=".html,.htm,text/html"
        sample={false}
        label={L('Open an HTML file, or paste the code below', 'HTML फ़ाइल खोलें, या नीचे कोड पेस्ट करें')}
        onFiles={(files) => void open(files)}
      />
      <label className="field">
        <span>{L('HTML of the email or page', 'ईमेल या पेज का HTML')}</span>
        <textarea
          className="code-area"
          rows={8}
          value={page.html}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          onChange={(event) => {
            const { inputType, data } = event.nativeEvent as InputEvent
            // What is pasted or dropped may be another email, and a yes for the last one does not cover it.
            // A phone keyboard with a clipboard of its own says that it was typed.
            const arrived = inputType?.startsWith('insertFrom') || (data?.length ?? 0) > LONGEST_WORD
            const allowed = arrived ? [] : page.allowed
            onChange({ html: event.target.value, allowed })
          }}
        />
      </label>

      <div className="safe-look-remote" data-shown={hosts.length > 0 || undefined}>
        <p role="status">
          {!hosts.length
            ? ''
            : remote
              ? L(
                  `Pictures and styles are loaded from ${sites}.`,
                  `इन साइटों से तस्वीरें और स्टाइल लोड हो रहे हैं: ${sites}।`,
                )
              : L(
                  `Pictures and styles from other sites are blocked: ${sites}. Loading them shows those sites your IP address, and tells the sender of an email that you opened it.`,
                  `दूसरी साइटों की तस्वीरें और स्टाइल रोके गए हैं: ${sites}। लोड करने पर उन साइटों को आपका IP पता दिखेगा, और ईमेल भेजने वाले को पता चलेगा कि आपने उसे खोला।`,
                )}
        </p>
        {hosts.length ? (
          <button
            type="button"
            className="btn"
            onClick={() => onChange({ html: page.html, allowed: remote ? [] : hosts })}
          >
            {remote ? <ShieldCheck size={16} aria-hidden="true" /> : <ImageDown size={16} aria-hidden="true" />}
            {remote ? L('Block them again', 'फिर से रोकें') : L('Load remote images', 'बाहर की तस्वीरें लोड करें')}
          </button>
        ) : null}
      </div>

      {settled.html.trim() ? (
        <div className="safe-look-frame">
          <iframe
            key={turn}
            title={L('Preview of the HTML', 'HTML का प्रीव्यू')}
            sandbox={PREVIEW_SANDBOX}
            referrerPolicy="no-referrer"
            srcDoc={doc}
          />
        </div>
      ) : (
        <p className="safe-look-empty">{L('The page will show here.', 'पेज यहाँ दिखेगा।')}</p>
      )}
      <p className="hint">
        {L(
          'Scripts, forms, video and embedded pages stay off here. Links open in a new tab.',
          'यहाँ स्क्रिप्ट, फ़ॉर्म, वीडियो और अंदर जोड़े गए पेज बंद रहते हैं। लिंक नए टैब में खुलते हैं।',
        )}
      </p>
      {page.html ? (
        <div className="row">
          <button type="button" className="btn" onClick={onRun}>
            <Play size={16} aria-hidden="true" /> {L('Edit and run as code', 'कोड की तरह बदलें और चलाएँ')}
          </button>
          <button type="button" className="btn" onClick={onClear}>
            <X size={16} aria-hidden="true" /> {L('Clear', 'साफ़ करें')}
          </button>
        </div>
      ) : null}
    </div>
  )
}
