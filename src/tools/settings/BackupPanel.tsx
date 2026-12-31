import { useCallback, useEffect, useId, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import {
  backupBlob,
  backupFilename,
  createBackup,
  lockedBackupBlob,
  privateItems,
  summarise,
  type Backup,
} from '../../lib/backup'
import type { MergeLine } from '../../lib/backupMerge'
import {
  chooseBackupFolder,
  daysAgo,
  forgetBackupFolder,
  noteBackup,
  readBackupFolder,
  readBackupState,
  saveToFolder,
  setReminder,
  type BackupState,
} from '../../lib/backupState'
import { triggerDownload } from '../../lib/download'
import { passwordHint } from '../../lib/fileCrypt'
import { FOLDER_SUPPORTED } from '../../lib/folder'
import { useI18n } from '../../lib/i18n'
import { describeLine } from './restoreLabels'
import { dateLocale } from '../../lib/numberStyle'

type Guard = 'none' | 'password'

/** Saves everything to one file, with or without a password, and says when that was last done. */
export function BackupPanel({ version }: { version: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [state, setState] = useState<BackupState | null>(null)
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null)
  const [found, setFound] = useState<MergeLine[]>([])
  const [guard, setGuard] = useState<Guard>('none')
  const [withPrivate, setWithPrivate] = useState(false)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const passwordId = useId()
  const againId = useId()

  const load = useCallback(async () => {
    const [nextState, nextFolder, items] = await Promise.all([
      readBackupState(),
      FOLDER_SUPPORTED ? readBackupFolder() : null,
      privateItems(),
    ])
    setState(nextState)
    setFolder(nextFolder)
    setFound(items)
  }, [])
  useEffect(() => void load(), [load, version])

  // Counts are enough here. The names of accounts and clients need not be on screen.
  const things = found
    .map((line) => describeLine({ ...line, names: [] }, language))
    .filter(Boolean)
    .join(', ')
  const locked = guard === 'password'
  const strength = passwordHint(password)

  const save = async (put: (blob: Blob, name: string) => Promise<string | null>) => {
    setStatus(null)
    setError(null)
    if (locked && !password) return setError(L('Type a password first.', 'पहले पासवर्ड लिखें।'))
    if (locked && password !== again) {
      return setError(L('The two passwords are not the same.', 'दोनों पासवर्ड एक जैसे नहीं हैं।'))
    }
    setBusy(true)
    try {
      const backup: Backup = await createBackup({ withPrivate: locked || withPrivate })
      const blob = locked ? await lockedBackupBlob(backup, password) : backupBlob(backup)
      const name = await put(blob, locked ? `${backupFilename()}.enc` : backupFilename())
      if (!name) return
      await noteBackup()
      const { notes, prefs, local } = summarise(backup)
      setStatus(
        L(
          `Saved ${name}: ${notes} ${notes === 1 ? 'note' : 'notes'} and ${prefs + local} settings.`,
          `${name} सेव हुई: ${notes} नोट और ${prefs + local} सेटिंग।`,
        ) + (backup.leftOut ? ` ${L(`Not in it: ${things}.`, `इसमें नहीं है: ${things}।`)}` : ''),
      )
      setPassword('')
      setAgain('')
      await load()
    } catch (err) {
      const why = err instanceof Error && err.message ? ` (${err.message})` : ''
      setError(L(`The backup could not be saved${why}.`, `बैकअप सेव नहीं हो सका${why}।`))
    } finally {
      setBusy(false)
    }
    return undefined
  }

  const download = () =>
    save(async (blob, name) => {
      triggerDownload(blob, name)
      return name
    })

  const intoFolder = async (pickNew: boolean) => {
    // The folder window has to open straight from the click, before anything slow.
    let target = pickNew ? null : folder
    if (!target) {
      try {
        target = await chooseBackupFolder()
      } catch {
        setError(L('That folder could not be opened.', 'वह फ़ोल्डर नहीं खुल सका।'))
        return
      }
      if (!target) return
      setFolder(target)
    }
    const chosen = target
    await save(async (blob, name) => {
      const saved = await saveToFolder(chosen, blob, name)
      if (!saved) {
        setError(
          L(
            `The browser did not allow saving to “${chosen.name}”. Allow it when asked, or download the file.`,
            `ब्राउज़र ने “${chosen.name}” में सेव करने नहीं दिया। पूछे जाने पर अनुमति दें, या फ़ाइल डाउनलोड करें।`,
          ),
        )
      }
      return saved
    })
  }

  const last = state?.at ?? null
  const days = last === null ? 0 : daysAgo(last)
  const field = (id: string, label: string, value: string, change: (value: string) => void) => (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        className="text-input"
        type={visible ? 'text' : 'password'}
        autoComplete="new-password"
        value={value}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  )

  return (
    <section className="panel" id="backup" aria-labelledby="backup-title">
      <h2 id="backup-title">{L('Back up', 'बैकअप')}</h2>
      <p>
        {L(
          'One file with your notes, pinned tools, settings, pipelines, game scores and playground code.',
          'एक फ़ाइल में आपके नोट, पिन किए टूल, सेटिंग, पाइपलाइन, गेम के स्कोर और प्लेग्राउंड का कोड।',
        )}
      </p>
      <p className="hint">
        {last === null
          ? L('No backup has been made on this device yet.', 'इस डिवाइस पर अभी तक बैकअप नहीं बना है।')
          : `${L('Last backup:', 'पिछला बैकअप:')} ${new Date(last).toLocaleDateString(dateLocale(language), {
              dateStyle: 'long',
            })} (${days ? L(`${days} ${days === 1 ? 'day' : 'days'} ago`, `${days} दिन पहले`) : L('today', 'आज')})`}
      </p>

      <fieldset className="settings-choice">
        <legend>{L('Who can open the file', 'फ़ाइल कौन खोल सकता है')}</legend>
        <label className="settings-check">
          <input type="radio" name="backup-guard" checked={!locked} onChange={() => setGuard('none')} />
          <span>
            {L('Anyone who has it', 'जिसके पास फ़ाइल हो')}
            <span className="hint">{L('A plain file, without a password.', 'सादी फ़ाइल, बिना पासवर्ड।')}</span>
          </span>
        </label>
        <label className="settings-check">
          <input type="radio" name="backup-guard" checked={locked} onChange={() => setGuard('password')} />
          <span>
            {L('Only someone with the password', 'सिर्फ़ जिसे पासवर्ड पता हो')}
            <span className="hint">
              {L(
                'Has everything in it. Nobody can open it if the password is lost, so write it down.',
                'इसमें सब कुछ रहता है। पासवर्ड खो जाए तो इसे कोई नहीं खोल सकता, इसलिए लिखकर रखें।',
              )}
            </span>
          </span>
        </label>
      </fieldset>

      {locked ? (
        <div className="settings-password">
          {field(passwordId, L('Password', 'पासवर्ड'), password, setPassword)}
          {field(againId, L('Password again', 'पासवर्ड दोबारा'), again, setAgain)}
          <label className="settings-check">
            <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
            <span>{L('Show the password', 'पासवर्ड दिखाएँ')}</span>
          </label>
          {password && strength.tone !== 'ok' ? (
            <p className="hint">
              {strength.tone === 'bad'
                ? L(
                    'This is easy to guess. Four or more unrelated words are much safer.',
                    'इसका अंदाज़ा लगाना आसान है। चार या ज़्यादा अलग-अलग शब्द कहीं ज़्यादा सुरक्षित हैं।',
                  )
                : L('A few more letters or words would be safer.', 'कुछ और अक्षर या शब्द जोड़ना बेहतर रहेगा।')}
            </p>
          ) : null}
        </div>
      ) : things ? (
        <div className="settings-private">
          <p>
            {withPrivate
              ? L(`Anyone who opens this file will see: ${things}.`, `यह फ़ाइल खोलने वाला यह सब देख सकेगा: ${things}।`)
              : L(
                  `Left out, because anyone can open a plain file: ${things}.`,
                  `छोड़ा गया, क्योंकि सादी फ़ाइल कोई भी खोल सकता है: ${things}।`,
                )}
          </p>
          <label className="settings-check">
            <input type="checkbox" checked={withPrivate} onChange={(event) => setWithPrivate(event.target.checked)} />
            <span>{L('Put them in anyway', 'फिर भी इसमें रखें')}</span>
          </label>
        </div>
      ) : null}

      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download()}>
          {L('Download backup', 'बैकअप डाउनलोड करें')}
        </button>
        {FOLDER_SUPPORTED ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void intoFolder(false)}>
            {folder
              ? L(`Save to “${folder.name}”`, `“${folder.name}” में सेव करें`)
              : L('Save to a folder…', 'किसी फ़ोल्डर में सेव करें…')}
          </button>
        ) : null}
        {folder ? (
          <>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void intoFolder(true)}>
              {L('Other folder…', 'दूसरा फ़ोल्डर…')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void forgetBackupFolder().then(() => setFolder(null))}
            >
              {L('Forget folder', 'फ़ोल्डर भूल जाएँ')}
            </button>
          </>
        ) : null}
      </div>
      <StatusText busy={busy && L('Saving…', 'सेव हो रहा है…')}>{status}</StatusText>
      <ErrorText>{error}</ErrorText>

      <label className="settings-check settings-remind">
        <input
          type="checkbox"
          checked={state?.remind ?? true}
          onChange={(event) => {
            const remind = event.target.checked
            setState((now) => now && { ...now, remind })
            void setReminder(remind).then(setState)
          }}
        />
        <span>
          {L('Remind me once a month', 'महीने में एक बार याद दिलाएँ')}
          <span className="hint">
            {L(
              'A line on the home page, and only when there are notes or accounts to lose.',
              'होम पेज पर एक पंक्ति, और सिर्फ़ तब जब खोने लायक नोट या खाते हों।',
            )}
          </span>
        </span>
      </label>

      <details className="settings-guide">
        <summary>{L('Move to another device', 'दूसरे डिवाइस पर ले जाएँ')}</summary>
        <ol>
          <li>
            {L(
              'Here, choose the password, then download the backup. With a password it holds everything.',
              'यहाँ पासवर्ड वाला विकल्प चुनें और बैकअप डाउनलोड करें। पासवर्ड के साथ इसमें सब कुछ रहता है।',
            )}
          </li>
          <li>
            {L(
              'Send the file to the other device by cable, AirDrop, Quick Share, email or a memory stick.',
              'फ़ाइल दूसरे डिवाइस पर भेजें: केबल, AirDrop, Quick Share, ईमेल या पेन ड्राइव से।',
            )}
          </li>
          <li>
            {L(
              'There, open BitKit, then Data & settings, and choose the file under Restore.',
              'वहाँ BitKit खोलें, फिर डेटा और सेटिंग में जाकर “वापस लाएँ” के नीचे फ़ाइल चुनें।',
            )}
          </li>
          <li>
            {L(
              'Check that your notes are there before you clear this device.',
              'इस डिवाइस को साफ़ करने से पहले देख लें कि नोट वहाँ पहुँच गए हैं।',
            )}
          </li>
        </ol>
        <p className="hint">
          {L(
            'Downloaded engines are not in the file. The other device fetches them again when you use them.',
            'डाउनलोड किए इंजन फ़ाइल में नहीं होते। दूसरा डिवाइस उन्हें इस्तेमाल के समय फिर लाता है।',
          )}
        </p>
      </details>
    </section>
  )
}
