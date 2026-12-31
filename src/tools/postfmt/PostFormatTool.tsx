import { useMemo, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  FILLERS,
  THREAD_PLATFORMS,
  buildHashtags,
  hashtagAdvice,
  keepLineBreaks,
  splitThread,
  weightedLength,
  type BlankFiller,
  type CountRule,
  type Numbering,
} from '../../lib/postFormat'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink, within } from '../../lib/shareLink'

const TABS = ['thread', 'breaks', 'tags'] as const
type Tab = (typeof TABS)[number]

const SAMPLE_THREAD =
  'Local-first tools keep your files on your own device. Nothing is uploaded, so there is nothing to leak.\n\nThis matters most for documents you would never email to a stranger: tax forms, contracts, medical letters.\n\nEverything runs in the browser tab. Close it and the work is gone, unless you saved it. Read more at https://example.com/local-first #privacy'

function CopyButton({ text, id, label }: { text: string; id: string; label: string }) {
  const { copied, copy } = useCopied()
  return (
    <button type="button" className="btn btn-sm" onClick={() => void copy(text, id)} aria-label={label}>
      {copied === id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      {copied === id ? 'Copied' : 'Copy'}
    </button>
  )
}

function ThreadTab({ text, setText }: { text: string; setText: (v: string) => void }) {
  const [platform, setPlatform] = useState('x')
  const [custom, setCustom] = useState(500)
  const [numbering, setNumbering] = useState<Numbering>('slash')
  const [position, setPosition] = useState<'start' | 'end'>('end')
  useShareLink({
    platform: [platform, setPlatform, [...THREAD_PLATFORMS.map((p) => p.id as string), 'custom']],
    custom: [custom, setCustom, within(10, 100_000)],
    numbering: [numbering, setNumbering, ['slash', 'paren', 'dot', 'none']],
    position: [position, setPosition, ['start', 'end']],
  })
  const spec = THREAD_PLATFORMS.find((p) => p.id === platform)
  const limit = spec ? spec.limit : Math.max(10, custom)
  const rule: CountRule = spec ? spec.rule : 'graphemes'
  const posts = useMemo(
    () => splitThread(text, { limit, rule, numbering, position }),
    [text, limit, rule, numbering, position],
  )
  const all = posts.join('\n\n')

  return (
    <div className="split">
      <section className="panel stack pf-stack">
        <label className="field">
          <span>Text</span>
          <textarea className="text-input" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="toolbar">
          <h2 className="soc-h-inline">
            {posts.length} {posts.length === 1 ? 'post' : 'posts'}
          </h2>
          {posts.length > 1 ? <CopyButton text={all} id="all" label="Copy all posts" /> : null}
        </div>
        <ol className="soc-posts">
          {posts.map((post, i) => {
            const used = weightedLength(post, rule)
            const over = used > limit
            return (
              <li key={i} className="soc-post" data-over={over || undefined}>
                <p className="soc-post-text">{post}</p>
                <div className="toolbar soc-post-foot">
                  <span className={over ? 'status-bad' : 'muted'}>
                    {used} / {limit}
                    {over ? ' · a link or tag is too long to split' : ''}
                  </span>
                  <CopyButton text={post} id={`p${i}`} label={`Copy post ${i + 1}`} />
                </div>
              </li>
            )
          })}
        </ol>
      </section>
      <aside className="panel stack pf-stack">
        <label className="field">
          <span>Platform</span>
          <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {THREAD_PLATFORMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} · {p.limit}
              </option>
            ))}
            <option value="custom">Custom limit</option>
          </select>
        </label>
        {spec ? (
          <p className="hint">{spec.note}</p>
        ) : (
          <label className="field">
            <span>Characters per post</span>
            <input
              className="text-input"
              type="number"
              min={10}
              max={100000}
              value={custom}
              onChange={(e) => setCustom(Number(e.target.value) || 0)}
            />
          </label>
        )}
        <label className="field">
          <span>Numbering</span>
          <select value={numbering} onChange={(e) => setNumbering(e.target.value as Numbering)}>
            <option value="slash">1/7</option>
            <option value="paren">(1/7)</option>
            <option value="dot">1.</option>
            <option value="none">None</option>
          </select>
        </label>
        <Segmented
          label="Number goes at the"
          value={position}
          onChange={setPosition}
          block
          options={[
            { value: 'start', label: 'Start' },
            { value: 'end', label: 'End' },
          ]}
        />
        <p className="hint">
          Breaks fall between paragraphs first, then sentences, then words. Links, @mentions and #hashtags are never
          cut. The number counts toward the limit.
        </p>
      </aside>
    </div>
  )
}

function BreaksTab({ text, setText }: { text: string; setText: (v: string) => void }) {
  const [filler, setFiller] = useState<BlankFiller>('braille')
  const [trimTrailing, setTrim] = useState(true)
  const [hashtagBlock, setBlock] = useState(true)
  useShareLink({
    filler: [filler, setFiller, Object.keys(FILLERS) as BlankFiller[]],
    trimTrailing: [trimTrailing, setTrim],
    hashtagBlock: [hashtagBlock, setBlock],
  })
  const out = useMemo(
    () => keepLineBreaks(text, { filler, trimTrailing, hashtagBlock }),
    [text, filler, trimTrailing, hashtagBlock],
  )
  return (
    <div className="split">
      <section className="panel stack pf-stack">
        <label className="field">
          <span>Caption</span>
          <textarea className="text-input" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="toolbar">
          <h2 className="soc-h-inline">Ready to paste</h2>
          <CopyButton text={out} id="breaks" label="Copy formatted caption" />
        </div>
        <pre className="soc-out">{out}</pre>
      </section>
      <aside className="panel stack pf-stack">
        <label className="field">
          <span>Blank lines get</span>
          <select value={filler} onChange={(e) => setFiller(e.target.value as BlankFiller)}>
            {(Object.keys(FILLERS) as BlankFiller[]).map((k) => (
              <option key={k} value={k}>
                {FILLERS[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="row soc-check">
          <input type="checkbox" checked={trimTrailing} onChange={(e) => setTrim(e.target.checked)} />
          Trim spaces at line ends
        </label>
        <label className="row soc-check">
          <input type="checkbox" checked={hashtagBlock} onChange={(e) => setBlock(e.target.checked)} />
          Keep closing hashtags as one block
        </label>
        <p className="hint">
          Instagram and LinkedIn can merge empty lines. A blank Braille character or a mark plus a space holds each one
          open. Some apps show a dot as a dot.
        </p>
      </aside>
    </div>
  )
}

function TagsTab() {
  const [input, setInput] = useState('social media tips, Travel, travel, food blog\nsmall business')
  const [order, setOrder] = useState<'keep' | 'az'>('keep')
  const [layout, setLayout] = useState<'line' | 'lines'>('line')
  useShareLink({
    tags: [input, setInput],
    order: [order, setOrder, ['keep', 'az']],
    layout: [layout, setLayout, ['line', 'lines']],
  })
  const result = useMemo(() => buildHashtags(input, order), [input, order])
  const out = result.tags.join(layout === 'line' ? ' ' : '\n')
  const advice = hashtagAdvice(result.tags.length)
  return (
    <div className="split">
      <section className="panel stack pf-stack">
        <label className="field">
          <span>Words or phrases</span>
          <textarea className="text-input" rows={6} value={input} onChange={(e) => setInput(e.target.value)} />
        </label>
        <p className="hint">Separate phrases with commas or new lines. Otherwise each word becomes a tag.</p>
        <div className="toolbar">
          <h2 className="soc-h-inline">
            {result.tags.length} {result.tags.length === 1 ? 'hashtag' : 'hashtags'}
          </h2>
          <CopyButton text={out} id="tags" label="Copy hashtags" />
        </div>
        <pre className="soc-out">{out}</pre>
        {result.duplicates ? (
          <p className="hint">
            Removed {result.duplicates} {result.duplicates === 1 ? 'duplicate' : 'duplicates'}.
          </p>
        ) : null}
        {result.dropped.length ? <p className="hint">Skipped (no letters left): {result.dropped.join(', ')}</p> : null}
        {advice.map((note) => (
          <ErrorText key={note}>{note}</ErrorText>
        ))}
      </section>
      <aside className="panel stack pf-stack">
        <Segmented
          label="Order"
          value={order}
          onChange={setOrder}
          block
          options={[
            { value: 'keep', label: 'As typed' },
            { value: 'az', label: 'A to Z' },
          ]}
        />
        <Segmented
          label="Output"
          value={layout}
          onChange={setLayout}
          block
          options={[
            { value: 'line', label: 'One line' },
            { value: 'lines', label: 'One per line' },
          ]}
        />
        <p className="hint">Instagram allows up to 30 hashtags. LinkedIn and X work best with 3 to 5.</p>
      </aside>
    </div>
  )
}

export default function PostFormatTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'thread')
  const [text, setText] = useState(SAMPLE_THREAD)
  useDraft('postfmt', text, setText)
  useShareLink({ text: [text, setText] })
  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
  })
  return (
    <ToolLayout title="Post formatter" lede="Split a thread, keep line breaks, and tidy hashtags.">
      <div className="img-seg-grid img-seg-top">
        <Segmented
          label="Task"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'thread', label: 'Thread splitter' },
            { value: 'breaks', label: 'Line breaks' },
            { value: 'tags', label: 'Hashtags' },
          ]}
        />
      </div>
      {tab === 'thread' ? <ThreadTab text={text} setText={setText} /> : null}
      {tab === 'breaks' ? <BreaksTab text={text} setText={setText} /> : null}
      {tab === 'tags' ? <TagsTab /> : null}
    </ToolLayout>
  )
}
