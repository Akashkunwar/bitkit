import { useDeferredValue, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { lengthFor, PLATFORMS, statusFor, type Platform } from '../../lib/platforms'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'
import './counter.css'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { formatDuration } from '../../lib/readability'
import { countText, READING_WPM, SPEAKING_WPM } from '../../lib/textCount'
import { useQueryMode } from '../../lib/useQueryMode'
import { FIELD_HI, GROUP_HI, NOTE_HI } from './hindi'
import { RepeatsPanel } from './RepeatsPanel'
import { showNumber } from '../../lib/numberStyle'

const GROUPS = ['Social', 'Search', 'Messaging', 'Store'] as const

export default function CounterTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<'limits' | 'repeats'>(['limits', 'repeats'], 'limits')
  const takeOut = useRemoval()
  const [text, setText] = useState('')
  useDraft('counter', text, setText)
  useShareLink({ text: [text, setText] })
  const [pinned, setPinned] = useState<string[]>(['x-post', 'meta-title', 'meta-desc'])
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setText)
  })

  // Counting a whole book takes a moment; typing must not wait for it.
  const settled = useDeferredValue(text)
  const counts = useMemo(() => countText(settled), [settled])
  const minutes = (wpm: number) => (counts.words ? formatDuration((counts.words / wpm) * 60, language) : '0')
  const figures: [string, string][] = [
    [L('Words', 'शब्द'), showNumber(counts.words)],
    [L('Characters', 'अक्षर'), showNumber(counts.graphemes)],
    [L('Without spaces', 'स्पेस के बिना'), showNumber(counts.graphemesNoSpaces)],
    [L('Sentences', 'वाक्य'), showNumber(counts.sentences)],
    [L('Paragraphs', 'पैराग्राफ़'), showNumber(counts.paragraphs)],
    [L('Lines', 'पंक्तियाँ'), showNumber(counts.lines)],
    [L('To read', 'पढ़ने में'), minutes(READING_WPM)],
    [L('To say aloud', 'बोलने में'), minutes(SPEAKING_WPM)],
  ]

  const row = (platform: Platform) => {
    const used = lengthFor(text, platform)
    const status = statusFor(used, platform.limit)
    const percent = Math.min(100, (used / platform.limit) * 100)
    const isPinned = pinned.includes(platform.id)
    const field = language === 'hi' ? (FIELD_HI[platform.field] ?? platform.field) : platform.field
    return (
      <div key={platform.id} className="limit-row" data-status={status}>
        <div className="limit-head">
          <button
            type="button"
            className="pin-btn"
            aria-pressed={isPinned}
            aria-label={
              isPinned
                ? L(`Unpin ${platform.name} ${platform.field}`, `${platform.name} ${field} को पिन से हटाएँ`)
                : L(`Pin ${platform.name} ${platform.field}`, `${platform.name} ${field} को पिन करें`)
            }
            onClick={() =>
              setPinned((current) =>
                current.includes(platform.id) ? current.filter((id) => id !== platform.id) : [...current, platform.id],
              )
            }
          >
            {isPinned ? '★' : '☆'}
          </button>
          <strong>{platform.name}</strong>
          <span className="muted">{field}</span>
          <span className="limit-count">
            {used} / {platform.limit}
          </span>
        </div>
        <div className="limit-track">
          <div className="limit-bar" data-status={status} style={{ width: `${percent}%` }} />
        </div>
        {status === 'over' ? (
          <p className="limit-note">
            {L(`${used - platform.limit} too many. `, `${used - platform.limit} ज़्यादा। `)}
            {platform.behaviour === 'truncates'
              ? L('The end will be cut off.', 'आख़िरी हिस्सा कट जाएगा।')
              : platform.behaviour === 'penalised'
                ? L('It may not show in full.', 'शायद पूरा न दिखे।')
                : L('It will not be accepted.', 'यह स्वीकार नहीं होगा।')}
          </p>
        ) : platform.note ? (
          <p className="limit-note muted">{L(platform.note, NOTE_HI[platform.id] ?? platform.note)}</p>
        ) : null}
      </div>
    )
  }

  const pinnedPlatforms = PLATFORMS.filter((p) => pinned.includes(p.id))

  return (
    <ToolLayout
      title="Word & character counter"
      lede="Count words, characters and sentences as you type, and check a post or a page title against its limit."
    >
      <label className="field">
        <span>{L('Your text', 'आपका टेक्स्ट')}</span>
        <textarea
          className="text-input"
          dir="auto"
          rows={7}
          value={text}
          placeholder={L('Type or paste here', 'यहाँ लिखें या पेस्ट करें')}
          onChange={(e) => setText(e.target.value)}
        />
      </label>

      <dl className="count-grid">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {text ? (
        <>
          <p className="hint">
            {L(`${showNumber(counts.bytes)} bytes`, `${showNumber(counts.bytes)} बाइट`)}
            {counts.emoji ? L(`, ${counts.emoji} emoji`, `, ${counts.emoji} इमोजी`) : null}
            {counts.urls
              ? L(`, ${counts.urls} ${counts.urls === 1 ? 'link' : 'links'}`, `, ${counts.urls} लिंक`)
              : null}
            {counts.graphemes !== counts.characters
              ? L(
                  `. An emoji or a letter with its marks is one character here. Some software counts ${showNumber(counts.characters)}.`,
                  `। यहाँ इमोजी या मात्रा समेत अक्षर एक गिना जाता है। कुछ सॉफ़्टवेयर ${showNumber(counts.characters)} गिनते हैं।`,
                )
              : null}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => void copy(text, 'text')}>
              {copied === 'text' ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
            </button>
            <button type="button" className="btn" onClick={() => takeOut(text, setText, '')}>
              {L('Clear', 'हटाएँ')}
            </button>
          </div>
        </>
      ) : null}

      <Segmented
        label={L('Look at', 'देखें')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'limits', label: L('Limits', 'सीमाएँ') },
          { value: 'repeats', label: L('Repeated words', 'दोहराए शब्द') },
        ]}
      />
      {mode === 'repeats' ? <RepeatsPanel text={text} total={counts.words} /> : null}

      {mode === 'limits' && pinnedPlatforms.length ? (
        <>
          <p className="field-label" style={{ marginTop: '1.4rem' }}>
            {L('Pinned', 'पिन किए')}
          </p>
          <div className="limit-list">{pinnedPlatforms.map(row)}</div>
        </>
      ) : null}

      {GROUPS.map((group) => {
        if (mode !== 'limits') return null
        const list = PLATFORMS.filter((p) => p.group === group && !pinned.includes(p.id))
        if (!list.length) return null
        return (
          <div key={group}>
            <p className="field-label" style={{ marginTop: '1.4rem' }}>
              {L(group, GROUP_HI[group])}
            </p>
            <div className="limit-list">{list.map(row)}</div>
          </div>
        )
      })}

      <SendTo from="counter" text={text} />
    </ToolLayout>
  )
}
