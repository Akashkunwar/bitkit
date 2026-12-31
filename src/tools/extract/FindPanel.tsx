import { useMemo, useState } from 'react'
import { SendTo } from '../../components/SendTo'
import { downloadNamed } from '../../lib/download'
import { EXTRACT_TARGETS, extractTarget, listToCsv, listToText, summarize, type ExtractTarget } from '../../lib/extract'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { Switch } from './Switch'
import { showNumber } from '../../lib/numberStyle'

const TARGET_IDS = EXTRACT_TARGETS.map((target) => target.id)
const TARGET_HI: Record<ExtractTarget, string> = {
  hashtags: 'हैशटैग',
  mentions: '@नाम',
  phones: 'फ़ोन नंबर',
  numbers: 'संख्याएँ',
  emails: 'ईमेल पते',
  urls: 'वेब पते',
}

export function FindPanel({ text }: { text: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [target, setTarget] = useQueryMode<ExtractTarget>(TARGET_IDS, 'emails', 'find')
  const [unique, setUnique] = useState(true)
  const [sort, setSort] = useState(false)
  const [counts, setCounts] = useState(true)
  useShareLink({ findOnce: [unique, setUnique], findSort: [sort, setSort], findCounts: [counts, setCounts] })
  const { copied, copy } = useCopied()

  const found = useMemo(() => extractTarget(text, target), [text, target])
  const rows = useMemo(() => summarize(found, { unique, sort }), [found, unique, sort])
  const hasParsed = rows.some((row) => row.parsed != null)
  const hasKind = rows.some((row) => row.kind != null)
  const showCounts = counts && unique

  return (
    <>
      <label className="field">
        <span>{L('What to find', 'क्या खोजना है')}</span>
        <select className="text-input" value={target} onChange={(e) => setTarget(e.target.value as ExtractTarget)}>
          {EXTRACT_TARGETS.map((t) => (
            <option key={t.id} value={t.id}>
              {L(t.label, TARGET_HI[t.id])}
            </option>
          ))}
        </select>
      </label>
      {target === 'phones' ? (
        <p className="hint">
          {L(
            'Reads numbers that start with + or 00, Indian mobiles with or without +91 or 0, and US numbers such as (415) 555-0123.',
            '+ या 00 से शुरू होने वाले नंबर, +91 या 0 के साथ या बिना भारतीय मोबाइल, और (415) 555-0123 जैसे अमेरिकी नंबर पढ़ता है।',
          )}
        </p>
      ) : null}
      {target === 'numbers' ? (
        <p className="hint">
          {L(
            'Reads 1,234.5 and 1,00,000, plus and minus, money signs and %. It does not read the European 1.234,5.',
            '1,234.5 और 1,00,000, जोड़-घटाव के निशान, मुद्रा के चिह्न और % पढ़ता है। यूरोपीय 1.234,5 नहीं पढ़ता।',
          )}
        </p>
      ) : null}
      <div className="row ext-switches">
        <Switch label={L('Each one once', 'हर एक बस एक बार')} checked={unique} onChange={setUnique} />
        <Switch label={L('Sort', 'क्रम में')} checked={sort} onChange={setSort} />
        <Switch label={L('Show how many times', 'कितनी बार आया')} checked={counts} onChange={setCounts} />
      </div>
      <p className="hint" role="status">
        {!text.trim()
          ? null
          : found.length
            ? L(
                `${showNumber(found.length)} found${unique ? `, ${showNumber(rows.length)} different` : ''}.`,
                `${showNumber(found.length)} मिले${unique ? `, ${showNumber(rows.length)} अलग-अलग` : ''}।`,
              )
            : L('There are none in this text.', 'इस टेक्स्ट में एक भी नहीं है।')}
      </p>
      {rows.length ? (
        <>
          <div className="table-wrap ext-table">
            <table className="simple-table">
              <caption className="visually-hidden">{L('What was found', 'जो मिला')}</caption>
              <thead>
                <tr>
                  <th scope="col">{L('Found', 'मिला')}</th>
                  {hasParsed ? (
                    <th scope="col">
                      {target === 'phones' ? L('Full number', 'पूरा नंबर') : L('As a number', 'संख्या')}
                    </th>
                  ) : null}
                  {hasKind ? (
                    <th scope="col">{target === 'phones' ? L('Country', 'देश') : L('Unit', 'इकाई')}</th>
                  ) : null}
                  {showCounts ? (
                    <th scope="col" className="num">
                      {L('Times', 'बार')}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 1000).map((row, i) => (
                  <tr key={`${row.value}-${i}`}>
                    <td>{row.value}</td>
                    {hasParsed ? <td>{row.parsed ?? ''}</td> : null}
                    {hasKind ? <td>{row.kind ?? ''}</td> : null}
                    {showCounts ? <td className="num">{row.count}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 1000 ? (
            <p className="hint">
              {L(
                'These are the first 1,000. Copy and Download take them all.',
                'ये पहले 1,000 हैं। कॉपी और डाउनलोड में सब आएँगे।',
              )}
            </p>
          ) : null}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(listToText(rows, showCounts))}>
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(new Blob([listToText(rows, showCounts)], { type: 'text/plain' }), `${target}.txt`)
              }
            >
              {L('Download .txt', '.txt डाउनलोड करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(new Blob([listToCsv(rows, showCounts)], { type: 'text/csv' }), `${target}.csv`)
              }
            >
              {L('Download .csv', '.csv डाउनलोड करें')}
            </button>
          </div>
          <SendTo from="extract" text={listToText(rows, false)} />
        </>
      ) : null}
    </>
  )
}
