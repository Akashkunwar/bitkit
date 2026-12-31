import { useId, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { PolicyDrafts, TextField } from './PolicyDrafts'
import './sitecopy.css'

const MODES = ['graph', 'privacy', 'terms'] as const

type Mode = (typeof MODES)[number]

function escapeAttr(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch,
  )
}

export default function SiteCopyTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODES, 'graph')
  const [title, setTitle] = useState('')
  const [site, setSite] = useState('')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')
  useDraft('sitecopy', { title, site, description, image }, (saved) => {
    setTitle(saved.title)
    setSite(saved.site)
    setDescription(saved.description)
    setImage(saved.image)
  })
  const { copied, copy } = useCopied()
  const [copyFailed, setCopyFailed] = useState(false)
  const tagsId = useId()

  const tags = useMemo(() => {
    const filled = (
      [
        ['og:title', title],
        ['og:description', description],
        ['og:url', site],
        ['og:image', image],
      ] as const
    ).filter(([, value]) => value.trim())
    if (!filled.length) return ''
    return [
      ...filled.map(([property, value]) => `<meta property="${property}" content="${escapeAttr(value.trim())}">`),
      `<meta name="twitter:card" content="${image.trim() ? 'summary_large_image' : 'summary'}">`,
    ].join('\n')
  }, [title, site, description, image])

  return (
    <ToolLayout
      title="Open Graph & terms"
      lede="Open Graph tags for your links, plus a privacy note and terms drafted from your answers about your own site."
    >
      <Segmented
        label={L('What to write', 'क्या लिखना है')}
        value={mode}
        options={[
          { value: 'graph', label: 'Open Graph' },
          { value: 'privacy', label: L('Privacy', 'निजता') },
          { value: 'terms', label: L('Terms', 'शर्तें') },
        ]}
        onChange={setMode}
      />
      {/* Kept mounted, so looking at another tab does not lose the answers. */}
      <div hidden={mode !== 'graph'}>
        <div className="split">
          <section className="panel" aria-label={L('Page details', 'पेज की जानकारी')}>
            <TextField label={L('Title', 'शीर्षक')} value={title} onChange={setTitle} placeholder="Northwind Studio" />
            <TextField
              label={L('Description', 'विवरण')}
              value={description}
              onChange={setDescription}
              placeholder={L('Hand-made furniture from Jaipur', 'जयपुर का हाथ से बना फ़र्नीचर')}
            />
            <TextField
              label={L('Page address', 'पेज का पता')}
              value={site}
              onChange={setSite}
              placeholder="https://example.com"
              inputMode="url"
            />
            <TextField
              label={L('Image address', 'तस्वीर का पता')}
              value={image}
              onChange={setImage}
              placeholder="https://example.com/preview.png"
              inputMode="url"
            />
          </section>
          <aside className="panel">
            <label className="field-label" htmlFor={tagsId}>
              {L('Tags for the head of your page', 'आपके पेज के head के लिए टैग')}
            </label>
            <textarea
              id={tagsId}
              className="code-area sitecopy-out"
              rows={10}
              readOnly
              value={tags}
              placeholder={L('Fill in the details to get your tags.', 'टैग पाने के लिए जानकारी भरें।')}
            />
            {tags ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void copy(tags, 'tags').then((ok) => setCopyFailed(!ok))}
              >
                {copied === 'tags' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
              </button>
            ) : null}
            {copyFailed ? (
              <ErrorText>
                {L(
                  'The browser did not allow copying. Select the text and copy it yourself.',
                  'ब्राउज़र ने कॉपी नहीं करने दिया। टेक्स्ट चुनकर ख़ुद कॉपी करें।',
                )}
              </ErrorText>
            ) : null}
          </aside>
        </div>
      </div>
      <div hidden={mode === 'graph'}>
        <PolicyDrafts kind={mode === 'terms' ? 'terms' : 'privacy'} />
      </div>
    </ToolLayout>
  )
}
