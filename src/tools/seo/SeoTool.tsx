import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { SERP_DESC_PX, SERP_TITLE_PX, canonicalTag, jsonLd, robotsTxt, serpFit, sitemapXml } from '../../lib/seo'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'

const MODE_IDS = ['robots', 'canonical', 'sitemap', 'schema', 'serp'] as const
type Mode = (typeof MODE_IDS)[number]
type SchemaKind = 'faq' | 'howto' | 'article'

function measure(text: string, size: number): number {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text.length * size * 0.5
  ctx.font = `${size}px Arial, sans-serif`
  return ctx.measureText(text).width
}

export default function SeoTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'robots')
  const [agent, setAgent] = useState('*')
  const [allow, setAllow] = useState('/')
  const [disallow, setDisallow] = useState('/admin')
  const [sitemap, setSitemap] = useState('')
  const [canonical, setCanonical] = useState('https://example.com/page')
  const [urls, setUrls] = useState('https://example.com/\nhttps://example.com/about')
  const [schema, setSchema] = useState<SchemaKind>('faq')
  const [question, setQuestion] = useState('Where does this run?')
  const [answer, setAnswer] = useState('In the browser. Nothing is uploaded.')
  const [name, setName] = useState('How to export')
  const [steps, setSteps] = useState('Open the tool\nFill the form\nCopy the result')
  const [headline, setHeadline] = useState('A local tool')
  const [author, setAuthor] = useState('')
  const [date, setDate] = useState('')
  const [title, setTitle] = useState('A title that fits a search result')
  const [description, setDescription] = useState('A short description under the title.')
  useDraft(
    'seo',
    { allow, disallow, sitemap, canonical, urls, question, answer, name, steps, headline, author, title, description },
    (saved) => {
      setAllow(saved.allow)
      setDisallow(saved.disallow)
      setSitemap(saved.sitemap)
      setCanonical(saved.canonical)
      setUrls(saved.urls)
      setQuestion(saved.question)
      setAnswer(saved.answer)
      setName(saved.name)
      setSteps(saved.steps)
      setHeadline(saved.headline)
      setAuthor(saved.author)
      setTitle(saved.title)
      setDescription(saved.description)
    },
  )
  const { copied, copy } = useCopied()

  const output = useMemo(() => {
    try {
      if (mode === 'robots') return { text: robotsTxt({ userAgent: agent, allow, disallow, sitemap }), error: null }
      if (mode === 'canonical') return { text: canonicalTag(canonical), error: null }
      if (mode === 'sitemap') return { text: sitemapXml(urls), error: null }
      if (mode === 'schema') {
        const text =
          schema === 'faq'
            ? jsonLd({ kind: 'faq', questions: [{ q: question, a: answer }] })
            : schema === 'howto'
              ? jsonLd({ kind: 'howto', name, steps: steps.split('\n') })
              : jsonLd({ kind: 'article', headline, author, date })
        return { text, error: null }
      }
      return { text: '', error: null }
    } catch (err) {
      return { text: '', error: err instanceof Error ? err.message : 'Could not build that.' }
    }
  }, [
    mode,
    agent,
    allow,
    disallow,
    sitemap,
    canonical,
    urls,
    schema,
    question,
    answer,
    name,
    steps,
    headline,
    author,
    date,
  ])

  const titlePx = measure(title, 20)
  const descPx = measure(description, 14)

  return (
    <ToolLayout
      title="SEO tags"
      lede="robots.txt, a canonical tag, a sitemap from a pasted list, JSON-LD, and a search-result width check. Nothing is fetched."
    >
      <div className="dev-seg">
        <Segmented
          label="Tag"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'robots', label: 'robots.txt' },
            { value: 'canonical', label: 'Canonical' },
            { value: 'sitemap', label: 'Sitemap' },
            { value: 'schema', label: 'JSON-LD' },
            { value: 'serp', label: 'Preview' },
          ]}
        />
      </div>
      <div className="split dev-split">
        <section className="panel">
          {mode === 'robots' ? (
            <>
              <label className="field">
                <span>User-agent</span>
                <input className="text-input" value={agent} onChange={(e) => setAgent(e.target.value)} />
              </label>
              <label className="field">
                <span>Allow, one path per line</span>
                <textarea className="code-area" rows={3} value={allow} onChange={(e) => setAllow(e.target.value)} />
              </label>
              <label className="field">
                <span>Disallow, one path per line</span>
                <textarea
                  className="code-area"
                  rows={3}
                  value={disallow}
                  onChange={(e) => setDisallow(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Sitemap URL</span>
                <input className="text-input" value={sitemap} onChange={(e) => setSitemap(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === 'canonical' ? (
            <label className="field">
              <span>Canonical URL</span>
              <input className="text-input" value={canonical} onChange={(e) => setCanonical(e.target.value)} />
            </label>
          ) : null}
          {mode === 'sitemap' ? (
            <label className="field">
              <span>URLs, one per line</span>
              <textarea className="code-area" rows={8} value={urls} onChange={(e) => setUrls(e.target.value)} />
            </label>
          ) : null}
          {mode === 'schema' ? (
            <>
              <div className="dev-seg">
                <Segmented
                  label="Schema"
                  value={schema}
                  onChange={setSchema}
                  options={[
                    { value: 'faq', label: 'FAQ' },
                    { value: 'howto', label: 'HowTo' },
                    { value: 'article', label: 'Article' },
                  ]}
                />
              </div>
              {schema === 'faq' ? (
                <>
                  <label className="field">
                    <span>Question</span>
                    <input className="text-input" value={question} onChange={(e) => setQuestion(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Answer</span>
                    <textarea
                      className="code-area"
                      rows={3}
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                    />
                  </label>
                </>
              ) : null}
              {schema === 'howto' ? (
                <>
                  <label className="field">
                    <span>Name</span>
                    <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Steps, one per line</span>
                    <textarea className="code-area" rows={4} value={steps} onChange={(e) => setSteps(e.target.value)} />
                  </label>
                </>
              ) : null}
              {schema === 'article' ? (
                <>
                  <label className="field">
                    <span>Headline</span>
                    <input className="text-input" value={headline} onChange={(e) => setHeadline(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Author</span>
                    <input className="text-input" value={author} onChange={(e) => setAuthor(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Date</span>
                    <DateField value={date} onChange={setDate} />
                  </label>
                </>
              ) : null}
            </>
          ) : null}
          {mode === 'serp' ? (
            <>
              <label className="field">
                <span>Title</span>
                <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea
                  className="code-area seo-prose"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            </>
          ) : null}
        </section>
        <aside className="panel">
          {mode === 'serp' ? (
            <>
              <h3>Search result</h3>
              <div className="seo-serp">
                <div className="seo-serp-url">example.com › page</div>
                <div className="seo-serp-title">{title || 'Page title'}</div>
                <div className="seo-serp-desc">{description || 'A description of the page.'}</div>
              </div>
              <div className="seo-fit">
                {(
                  [
                    ['Title', titlePx, SERP_TITLE_PX],
                    ['Description', descPx, SERP_DESC_PX],
                  ] as const
                ).map(([label, px, limit]) => (
                  <div key={label} className="seo-fit-row">
                    <div className="seo-fit-head">
                      <span>{label}</span>
                      <span className={serpFit(px, limit) === 'fits' ? 'status-ok' : 'status-bad'}>
                        {Math.round(px)} / {limit} px · {serpFit(px, limit) === 'fits' ? 'fits' : 'too wide'}
                      </span>
                    </div>
                    <div className="meter">
                      <div
                        className="meter-fill"
                        data-score={serpFit(px, limit) === 'fits' ? '4' : '0'}
                        style={{ width: `${Math.min(100, (px / limit) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="hint">Measured in Arial, which is what the result page uses.</p>
            </>
          ) : (
            <>
              <label className="field">
                <span>
                  {mode === 'robots'
                    ? 'robots.txt'
                    : mode === 'canonical'
                      ? 'Tag for the <head>'
                      : mode === 'sitemap'
                        ? 'sitemap.xml'
                        : 'Script tag for the <head>'}
                </span>
                <textarea className="code-area" rows={12} readOnly value={output.text} />
              </label>
              {output.error ? <ErrorText>{output.error}</ErrorText> : null}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!output.text}
                onClick={() => void copy(output.text, 'tag')}
              >
                {copied === 'tag' ? 'Copied ✓' : 'Copy'}
              </button>
            </>
          )}
        </aside>
      </div>
    </ToolLayout>
  )
}
