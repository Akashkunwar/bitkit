import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import {
  isLockedBackup,
  NOTES_LINE,
  openLockedBackup,
  parseBackup,
  restoreBackup,
  summarise,
  takeFromBackup,
  type Backup,
  type RestoreMode,
} from '../../lib/backup'
import type { MergeLine, MergeOutcome } from '../../lib/backupMerge'
import { FileCryptError } from '../../lib/fileCrypt'
import { getPref } from '../../lib/db'
import { useI18n } from '../../lib/i18n'
import { isLocked, TOTP_KEY } from '../../lib/totpLock'
import { useUndo } from '../../lib/undo'
import { describeLine, reportRows, type ReportRow } from './restoreLabels'
import { dateLocale } from '../../lib/numberStyle'

type Words = { en: string; hi: string }
type Report = {
  backup: Backup
  mode: RestoreMode
  headline: Words
  lines: MergeLine[]
  /** Which side has its authenticator accounts under a passphrase, so that they could not be joined. */
  locked: 'here' | 'backup' | null
}

/** parseBackup speaks English, so its messages are matched to Hindi here. */
const FILE_ERRORS_HI: Record<string, string> = {
  'That file is not valid JSON.': 'यह बैकअप फ़ाइल नहीं है, या फ़ाइल ख़राब हो गई है।',
  'That file is not a BitKit backup.': 'यह BitKit की बैकअप फ़ाइल नहीं है।',
  'That file was not exported by BitKit.': 'यह फ़ाइल BitKit से नहीं बनी है।',
  'That backup came from a newer version of BitKit. Update first, then import.':
    'यह बैकअप BitKit के नए संस्करण का है। पहले BitKit अपडेट करें, फिर फ़ाइल चुनें।',
}

/** Reads a backup file, asks how to apply it, then says exactly what was and was not brought in. */
export function RestorePanel({ onRestored }: { onRestored: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const undo = useUndo()
  const passwordId = useId()
  const [incoming, setIncoming] = useState<Backup | null>(null)
  const [locked, setLocked] = useState<Uint8Array | null>(null)
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<RestoreMode>('merge')
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const headline = useRef<HTMLParagraphElement>(null)

  // The button that was pressed is gone by now, so the result takes the focus.
  useEffect(() => {
    if (report) headline.current?.focus()
  }, [report])

  const refuse = (err: unknown) => {
    const message = err instanceof Error ? err.message : 'Could not read that file.'
    setError(L(message, FILE_ERRORS_HI[message] ?? 'यह फ़ाइल पढ़ी नहीं जा सकी।'))
  }

  const stage = async (file: File) => {
    setReport(null)
    setIncoming(null)
    setLocked(null)
    setPassword('')
    setError(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (isLockedBackup(bytes)) setLocked(bytes)
      else setIncoming(parseBackup(new TextDecoder().decode(bytes)))
    } catch (err) {
      refuse(err)
    }
  }

  const unlock = async (event: FormEvent) => {
    event.preventDefault()
    if (!locked || busy) return
    setBusy(true)
    setError(null)
    try {
      setIncoming(await openLockedBackup(locked, password))
      setLocked(null)
      setPassword('')
    } catch (err) {
      if (err instanceof FileCryptError && err.kind === 'input') {
        setError(L('Type the password first.', 'पहले पासवर्ड लिखें।'))
      } else if (err instanceof FileCryptError && err.kind === 'password') {
        setError(
          L(
            'That password does not open this file. If you are sure of it, the file may be damaged.',
            'यह पासवर्ड इस फ़ाइल को नहीं खोलता। पासवर्ड सही है तो हो सकता है फ़ाइल ख़राब हो गई हो।',
          ),
        )
      } else refuse(err)
    } finally {
      setBusy(false)
    }
  }

  const restore = async () => {
    if (!incoming || busy) return
    setBusy(true)
    try {
      const lockedHere = isLocked(await getPref<unknown>(TOTP_KEY, null))
      const lockedThere = incoming.prefs.some((row) => row.key === TOTP_KEY && isLocked(row.value))
      const result = await restoreBackup(incoming, mode)
      const has = (outcome: MergeOutcome) => reportRows(result.lines, outcome, 'en').length > 0
      const leftOut = has('kept') || has('full') || has('unreadable')
      setReport({
        backup: incoming,
        mode,
        lines: result.lines,
        locked: lockedThere ? 'backup' : lockedHere ? 'here' : null,
        headline:
          mode === 'replace'
            ? {
                en: `Replaced everything with ${result.notesAdded} ${result.notesAdded === 1 ? 'note' : 'notes'} and ${result.prefsWritten} settings.`,
                hi: `सब कुछ बदल दिया गया: ${result.notesAdded} नोट और ${result.prefsWritten} सेटिंग।`,
              }
            : leftOut
              ? { en: 'Merged, with some things left out.', hi: 'मिला दिया गया, पर कुछ चीज़ें नहीं जोड़ी गईं।' }
              : has('added') || has('updated')
                ? { en: 'Merged. Nothing was left out.', hi: 'मिला दिया गया। कुछ भी नहीं छूटा।' }
                : {
                    en: 'Everything in this backup is already on this device.',
                    hi: 'इस बैकअप की हर चीज़ इस डिवाइस पर पहले से है।',
                  },
      })
      setIncoming(null)
      setError(null)
      onRestored()
    } catch (err) {
      const why = err instanceof Error && err.message ? ` (${err.message})` : ''
      setError(
        L(
          `The backup could not be restored${why}. Your notes and settings are as they were.`,
          `बैकअप वापस नहीं लाया जा सका${why}। आपके नोट और सेटिंग पहले जैसे हैं।`,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const swapIn = async (row: ReportRow) => {
    if (!report) return
    const before = report
    try {
      const putBack: (() => Promise<void>)[] = []
      for (const key of row.keys) putBack.push(await takeFromBackup(report.backup, key))
      setReport({
        ...report,
        headline: {
          en: `Now using the backup's version: ${row.text}.`,
          hi: `अब बैकअप वाला रूप लिया गया: ${row.text}।`,
        },
        lines: report.lines.map((line) =>
          line.outcome === 'kept' && row.keys.includes(line.key) ? { ...line, outcome: 'updated' } : line,
        ),
      })
      setError(null)
      onRestored()
      undo.push({
        label: L("Backup's version used", 'बैकअप वाला रूप लिया गया'),
        undo: async () => {
          for (const restoreMine of putBack) await restoreMine()
          setReport({
            ...before,
            headline: {
              en: `Put back this device's version: ${row.text}.`,
              hi: `इस डिवाइस वाला रूप लौटा दिया गया: ${row.text}।`,
            },
          })
          onRestored()
        },
      })
    } catch {
      setError(
        L(
          `The backup's version could not be used: ${row.text}. It is still in your backup file.`,
          `बैकअप वाला रूप नहीं लिया जा सका: ${row.text}। वह आपकी बैकअप फ़ाइल में अब भी है।`,
        ),
      )
    }
  }

  const summary = incoming ? summarise(incoming) : null
  const replaced = report?.mode === 'replace'
  const missing = (incoming?.leftOut ?? [])
    .map((key) => describeLine({ key, outcome: 'kept', count: 2, names: [] }, language)?.replace(/^2 /, ''))
    .filter(Boolean)
    .join(', ')
  const groups: { outcome: MergeOutcome; title: string }[] = [
    { outcome: 'added', title: L('Added', 'जोड़ा गया') },
    { outcome: 'updated', title: L('Updated from the backup', 'बैकअप से बदला गया') },
    {
      outcome: 'kept',
      title: replaced
        ? L('Still here, because the backup does not hold it', 'यहीं है, क्योंकि बैकअप में यह नहीं है')
        : L(
            'Left out, because this device has its own version',
            'नहीं जोड़ा गया, क्योंकि इस डिवाइस पर अपना रूप पहले से है',
          ),
    },
    {
      outcome: 'full',
      title: L(
        'Left out, because the list on this device is full',
        'नहीं जोड़ा गया, क्योंकि इस डिवाइस की सूची भर चुकी है',
      ),
    },
    {
      outcome: 'unreadable',
      title: L('Left out, because it is damaged in the file', 'नहीं जोड़ा गया, क्योंकि फ़ाइल में यह ख़राब है'),
    },
    { outcome: 'same', title: L('Already here', 'पहले से मौजूद') },
  ]

  return (
    <section className="panel" id="restore" aria-labelledby="restore-title">
      <h2 id="restore-title">{L('Restore', 'वापस लाएँ')}</h2>
      <DropZone
        sample={false}
        accept="application/json,.json,.enc"
        label={L('Drop a BitKit backup file.', 'BitKit की बैकअप फ़ाइल यहाँ छोड़ें।')}
        hint={L('Nothing is written until you confirm below.', 'नीचे पुष्टि करने तक कुछ भी नहीं बदलता।')}
        buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
        onFiles={(files) => {
          if (files[0]) void stage(files[0])
        }}
      />

      {locked ? (
        <form className="settings-password" onSubmit={(event) => void unlock(event)}>
          <label className="field" htmlFor={passwordId}>
            <span>{L('This backup has a password', 'इस बैकअप पर पासवर्ड है')}</span>
            <input
              id={passwordId}
              className="text-input"
              type="password"
              autoComplete="off"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? L('Opening…', 'खुल रहा है…') : L('Open', 'खोलें')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setLocked(null)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </form>
      ) : null}

      {summary ? (
        <>
          <div className="pill-row">
            <span className="pill">
              {L(`${summary.notes} ${summary.notes === 1 ? 'note' : 'notes'}`, `${summary.notes} नोट`)}
            </span>
            <span className="pill">
              {L(`${summary.prefs + summary.local} settings`, `${summary.prefs + summary.local} सेटिंग`)}
            </span>
            <span className="pill">
              {L('Exported', 'बनाया गया')}{' '}
              {summary.exportedAt
                ? new Date(summary.exportedAt).toLocaleString(dateLocale(language))
                : L('on an unknown date', 'तारीख़ पता नहीं')}
            </span>
          </div>
          {missing ? (
            <p>
              {L(
                `This file was made without a password, so it does not hold: ${missing}. They stay on the device it came from.`,
                `यह फ़ाइल बिना पासवर्ड बनी थी, इसलिए इसमें यह नहीं है: ${missing}। वह उसी डिवाइस पर है जहाँ से यह आई।`,
              )}
            </p>
          ) : null}
          <Segmented
            label={L('How to apply it', 'इसे कैसे लागू करें')}
            value={mode}
            options={[
              { value: 'merge', label: L('Merge', 'मिलाएँ') },
              { value: 'replace', label: L('Replace', 'बदलें') },
            ]}
            onChange={setMode}
          />
          {mode === 'replace' ? (
            <p className="status-bad">
              {L(
                'Replace deletes every note and setting on this device first. Back up what is here now if you are unsure.',
                'बदलने पर पहले इस डिवाइस के सारे नोट और सेटिंग मिट जाते हैं। पक्का न हों तो पहले यहाँ का बैकअप बना लें।',
              )}
            </p>
          ) : (
            <p className="hint">
              {L(
                'Merge adds what this device does not have: notes, authenticator accounts, pins, pipelines and more. Nothing here is removed. When a note is in both, the newer one stays.',
                'मिलाने पर वही जुड़ता है जो इस डिवाइस पर नहीं है: नोट, ऑथेंटिकेटर खाते, पिन, पाइपलाइन वगैरह। यहाँ से कुछ नहीं हटता। कोई नोट दोनों जगह हो तो नया वाला रहता है।',
              )}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void restore()}>
              {mode === 'replace'
                ? L('Replace everything', 'सब कुछ बदलें')
                : L('Merge into this device', 'इस डिवाइस में मिलाएँ')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setIncoming(null)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </>
      ) : null}

      <ErrorText>{error}</ErrorText>

      <div role="status">
        {report ? (
          <p ref={headline} tabIndex={-1} className="status-ok restore-headline">
            {report.headline[language]}
          </p>
        ) : null}
      </div>
      {report ? (
        <div className="restore-report">
          {groups.map(({ outcome, title }) => {
            // After Replace the headline already says what came in.
            if (replaced && outcome === 'added') return null
            const rows = reportRows(report.lines, outcome, language)
            if (!rows.length) return null
            return (
              <div key={outcome} className="restore-group">
                <h3>{title}</h3>
                <ul>
                  {rows.map((row) => (
                    <li key={row.text} className="result-row">
                      <span>
                        {row.text}
                        {!replaced && outcome === 'kept' && row.keys.includes(NOTES_LINE) ? (
                          <span className="hint restore-why">{L('Newer on this device.', 'इस डिवाइस पर नया है।')}</span>
                        ) : null}
                        {!replaced && outcome === 'kept' && report.locked && row.keys.includes(TOTP_KEY) ? (
                          <span className="hint restore-why">
                            {report.locked === 'here'
                              ? L(
                                  'Your accounts here have a passphrase. Take it off in Authenticator, restore again, then set it again.',
                                  'यहाँ आपके खातों पर पासफ़्रेज़ है। प्रमाणक में उसे हटाएँ, बैकअप फिर से लाएँ, फिर पासफ़्रेज़ दोबारा लगाएँ।',
                                )
                              : L(
                                  'They have a passphrase in the backup, so they cannot be joined. Using them replaces the accounts here.',
                                  'बैकअप में इन पर पासफ़्रेज़ है, इसलिए ये जोड़े नहीं जा सकते। इन्हें लेने पर यहाँ के खाते बदल जाएँगे।',
                                )}
                          </span>
                        ) : null}
                      </span>
                      {!replaced &&
                      outcome === 'kept' &&
                      !row.keys.includes(NOTES_LINE) &&
                      !(report.locked === 'here' && row.keys.includes(TOTP_KEY)) ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={L(`Use the backup's version of: ${row.text}`, `बैकअप वाला रूप लें: ${row.text}`)}
                          onClick={() => void swapIn(row)}
                        >
                          {L("Use the backup's", 'बैकअप वाला लें')}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
