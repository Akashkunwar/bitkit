import { Link } from 'react-router-dom'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { RangeField } from './RangeField'
import type { SplitKind } from './sheets'

type Props = {
  kind: SplitKind
  onKind: (kind: SplitKind) => void
  /** The pieces of the only file, written out. Left out when there are several files. */
  range?: { value: string; onText: (text: string) => void; onBad: (id: string, bad: boolean) => void }
  every: string
  onEvery: (value: string) => void
  everyFine: boolean
  limit: string
  onLimit: (value: string) => void
  limitFine: boolean
  /** Null while the bookmarks are being read. */
  depth: number | null
  level: number
  onLevel: (level: number) => void
  names: string[]
  /** How large the largest file is, which says whether a size limit has anything to do. */
  overLimit: boolean
}

const SHOWN = 6

/** How to cut a file into several, and what comes out. */
export function SplitSettings({
  kind,
  onKind,
  range,
  every,
  onEvery,
  everyFine,
  limit,
  onLimit,
  limitFine,
  depth,
  level,
  onLevel,
  names,
  overLimit,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <div className="doc-seg">
        <Segmented
          label={L('Make a new file', 'नई फ़ाइल कब बने')}
          value={kind}
          onChange={onKind}
          options={[
            { value: 'each', label: L('For each page', 'हर पेज की') },
            { value: 'ranges', label: L('Where I cut', 'जहाँ मैं काटूँ') },
            { value: 'every', label: L('Every few pages', 'हर कुछ पेज पर') },
            { value: 'size', label: L('By file size', 'फ़ाइल के आकार से') },
            { value: 'bookmarks', label: L('At bookmarks', 'बुकमार्क पर') },
          ]}
        />
      </div>
      {kind === 'ranges' ? (
        range ? (
          <RangeField
            label={L('Pages of each file', 'हर फ़ाइल के पेज')}
            value={range.value}
            onText={range.onText}
            onBad={range.onBad}
            placeholder="1-3, 4-6, 7-"
            hint={L(
              'Each part between commas becomes a file. You can also tap a page to cut before it.',
              'कॉमा के बीच का हर हिस्सा एक फ़ाइल बनेगा। किसी पेज को छूकर भी उसके पहले काट सकते हैं।',
            )}
          />
        ) : (
          <p className="hint">
            {L(
              'Tap a page to start a new file there, or type the pages next to each file.',
              'जहाँ से नई फ़ाइल शुरू हो उस पेज को छुएँ, या हर फ़ाइल के पास पेज लिखें।',
            )}
          </p>
        )
      ) : null}
      {kind === 'every' ? (
        <label className="field">
          <span>{L('Pages in each file', 'हर फ़ाइल में कितने पेज')}</span>
          <input
            className="text-input"
            inputMode="numeric"
            value={every}
            aria-invalid={!everyFine || undefined}
            onChange={(event) => onEvery(event.target.value)}
          />
          {everyFine ? null : (
            <ErrorText report={false}>{L('Write a number, 1 or more.', '1 या उससे बड़ी संख्या लिखें।')}</ErrorText>
          )}
        </label>
      ) : null}
      {kind === 'size' ? (
        <>
          <label className="field">
            <span>{L('Largest size of a file', 'एक फ़ाइल ज़्यादा से ज़्यादा कितनी बड़ी')}</span>
            <input
              className="text-input"
              value={limit}
              placeholder="5 MB"
              aria-invalid={!limitFine || undefined}
              onChange={(event) => onLimit(event.target.value)}
            />
          </label>
          {limitFine ? (
            <p className="hint">
              {overLimit
                ? L(
                    'As many pages go into each file as fit. The quality does not change.',
                    'हर फ़ाइल में उतने पेज जाते हैं जितने समा सकें। क्वालिटी नहीं बदलती।',
                  )
                : L('Your PDF is already smaller than this.', 'आपकी PDF पहले से इससे छोटी है।')}
            </p>
          ) : (
            <ErrorText report={false}>
              {L('Write a size such as 5 MB or 800 KB.', 'आकार ऐसे लिखें: 5 MB या 800 KB।')}
            </ErrorText>
          )}
        </>
      ) : null}
      {kind === 'bookmarks' && depth !== null ? (
        depth ? (
          depth > 1 ? (
            <Segmented
              label={L('Which bookmarks', 'कौन से बुकमार्क')}
              value={String(level)}
              onChange={(value) => onLevel(Number(value))}
              options={Array.from({ length: Math.min(3, depth) }, (_, i) => ({
                value: String(i + 1),
                label:
                  i === 0
                    ? L('Main ones', 'मुख्य')
                    : L(i === 1 ? 'One level down' : 'Two levels down', i === 1 ? 'एक स्तर नीचे' : 'दो स्तर नीचे'),
              }))}
            />
          ) : null
        ) : (
          <p className="hint">
            {L('There are no bookmarks that lead to a page. ', 'इसमें किसी पेज पर ले जाने वाला बुकमार्क नहीं है। ')}
            <Link to="/pdf-bookmarks">{L('Add some first', 'पहले बुकमार्क जोड़ें')}</Link>
          </p>
        )
      ) : null}
      {names.length ? (
        <div className="pgs-names">
          <p className="field-label">
            {L(
              `You get ${names.length} ${names.length === 1 ? 'file' : 'files'}`,
              `${names.length} ${names.length === 1 ? 'फ़ाइल मिलेगी' : 'फ़ाइलें मिलेंगी'}`,
            )}
          </p>
          <ul>
            {names.slice(0, SHOWN).map((name) => (
              <li key={name}>{name}</li>
            ))}
            {names.length > SHOWN ? (
              <li>{L(`and ${names.length - SHOWN} more`, `और ${names.length - SHOWN}`)}</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  )
}
