import { useId, useRef, useState, type FormEvent } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { passwordHint } from '../../lib/fileCrypt'
import { useI18n } from '../../lib/i18n'
import { PASSPHRASE_MIN } from '../../lib/totpLock'

type FieldProps = {
  label: string
  value: string
  visible: boolean
  current?: boolean
  onChange: (value: string) => void
}

function SecretField({ label, value, visible, current = false, onChange }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        autoComplete={current ? 'current-password' : 'new-password'}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function ShowBox({ visible, onChange }: { visible: boolean; onChange: (visible: boolean) => void }) {
  const { language } = useI18n()
  return (
    <label className="totp-check">
      <input type="checkbox" checked={visible} onChange={(event) => onChange(event.target.checked)} />
      <span>{language === 'hi' ? 'पासफ़्रेज़ दिखाएँ' : 'Show what I type'}</span>
    </label>
  )
}

type UnlockProps = {
  count: number
  /** Rejects when the passphrase is wrong. */
  onUnlock: (passphrase: string) => Promise<void>
  onForget: () => void
}

export function UnlockPanel({ count, onUnlock, onForget }: UnlockProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [passphrase, setPassphrase] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useRef<HTMLFormElement>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!passphrase) return setError(L('Type your passphrase first.', 'पहले अपना पासफ़्रेज़ लिखें।'))
    setBusy(true)
    setError(null)
    try {
      await onUnlock(passphrase)
    } catch {
      setBusy(false)
      setError(
        L(
          'That passphrase does not open your accounts. Check capital letters and try again.',
          'यह पासफ़्रेज़ आपके खाते नहीं खोलता। बड़े-छोटे अक्षर जाँचें और दोबारा कोशिश करें।',
        ),
      )
      form.current?.querySelector('input')?.focus()
    }
    return undefined
  }

  return (
    <section className="panel totp-unlock">
      <h2>{L('Your accounts are locked', 'आपके खाते बंद हैं')}</h2>
      <p>
        {L(
          `${count} ${count === 1 ? 'account is' : 'accounts are'} saved here under your passphrase.`,
          `यहाँ ${count} ${count === 1 ? 'खाता' : 'खाते'} आपके पासफ़्रेज़ से बंद ${count === 1 ? 'है' : 'हैं'}।`,
        )}
      </p>
      <form ref={form} onSubmit={(event) => void submit(event)}>
        <SecretField
          label={L('Passphrase', 'पासफ़्रेज़')}
          value={passphrase}
          visible={visible}
          current
          onChange={setPassphrase}
        />
        <ShowBox visible={visible} onChange={setVisible} />
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? L('Opening…', 'खुल रहा है…') : L('Unlock', 'खोलें')}
        </button>
      </form>
      <details className="totp-forgot">
        <summary>{L('I forgot the passphrase', 'मैं पासफ़्रेज़ भूल गया/गई')}</summary>
        <p>
          {L(
            'Nobody can recover it, BitKit included. If you have a backup from before, delete the accounts here and restore it in Data & settings. Without one, set up two-step login again on each site.',
            'इसे कोई वापस नहीं ला सकता, BitKit भी नहीं। अगर पहले का बैकअप है, तो यहाँ के खाते मिटाएँ और उसे डेटा और सेटिंग में वापस लाएँ। बैकअप न हो तो हर साइट पर दो चरणों वाला लॉगिन फिर से सेट करें।',
          )}
        </p>
        <button type="button" className="btn btn-danger" onClick={onForget}>
          {L('Delete the locked accounts', 'बंद खाते मिटाएँ')}
        </button>
      </details>
    </section>
  )
}

type Mode = 'set' | 'change' | 'remove'

type PassphraseProps = {
  /** True when the accounts are already under a passphrase. */
  locked: boolean
  check: (passphrase: string) => Promise<boolean>
  /** Null takes the passphrase off. */
  onSave: (passphrase: string | null) => Promise<void>
  onLock: () => void
}

export function PassphrasePanel({ locked, check, onSave, onLock }: PassphraseProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const headId = useId()
  const [mode, setMode] = useState<Mode | null>(null)
  const [current, setCurrent] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [again, setAgain] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const strength = passwordHint(passphrase)

  const open = (next: Mode | null) => {
    setMode(next)
    setCurrent('')
    setPassphrase('')
    setAgain('')
    setVisible(false)
    setError(null)
    setStatus(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !mode) return
    setError(null)
    if (mode !== 'set' && !current) {
      return setError(L('Type the passphrase you use now.', 'अभी वाला पासफ़्रेज़ लिखें।'))
    }
    if (mode !== 'remove') {
      if ([...passphrase].length < PASSPHRASE_MIN) {
        return setError(L(`Use at least ${PASSPHRASE_MIN} characters.`, `कम से कम ${PASSPHRASE_MIN} अक्षर रखें।`))
      }
      if (passphrase !== again) {
        return setError(L('The two passphrases are not the same.', 'दोनों पासफ़्रेज़ एक जैसे नहीं हैं।'))
      }
    }
    setBusy(true)
    try {
      if (mode !== 'set' && !(await check(current))) {
        setError(L('That is not the passphrase you use now.', 'यह अभी वाला पासफ़्रेज़ नहीं है।'))
        return
      }
      await onSave(mode === 'remove' ? null : passphrase)
      const done = mode
      open(null)
      setStatus(
        done === 'set'
          ? L('Your accounts have a passphrase now.', 'आपके खाते अब पासफ़्रेज़ से सुरक्षित हैं।')
          : done === 'change'
            ? L('Passphrase changed.', 'पासफ़्रेज़ बदल गया।')
            : L('Passphrase taken off.', 'पासफ़्रेज़ हटा दिया गया।'),
      )
    } catch {
      setError(
        L(
          'That could not be saved in this browser, so nothing was changed. Try again.',
          'यह इस ब्राउज़र में सेव नहीं हो सका, इसलिए कुछ नहीं बदला। दोबारा कोशिश करें।',
        ),
      )
    } finally {
      setBusy(false)
    }
    return undefined
  }

  return (
    <section className="totp-lock" aria-labelledby={headId}>
      <h2 id={headId}>{L('Passphrase', 'पासफ़्रेज़')}</h2>
      {mode ? null : (
        <>
          <p className="hint">
            {locked
              ? L(
                  'Your accounts are encrypted. They lock again after five minutes without use, and when you leave this page.',
                  'आपके खाते एन्क्रिप्ट हैं। पाँच मिनट इस्तेमाल न होने पर और यह पेज छोड़ने पर वे फिर बंद हो जाते हैं।',
                )
              : L(
                  'Without one, anyone who can use this browser can see your codes.',
                  'इसके बिना, यह ब्राउज़र इस्तेमाल करने वाला कोई भी आपके कोड देख सकता है।',
                )}
          </p>
          <div className="row">
            {locked ? (
              <>
                <button type="button" className="btn btn-primary" onClick={onLock}>
                  {L('Lock now', 'अभी बंद करें')}
                </button>
                <button type="button" className="btn" onClick={() => open('change')}>
                  {L('Change', 'बदलें')}
                </button>
                <button type="button" className="btn" onClick={() => open('remove')}>
                  {L('Take it off', 'हटाएँ')}
                </button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => open('set')}>
                {L('Set a passphrase', 'पासफ़्रेज़ लगाएँ')}
              </button>
            )}
          </div>
        </>
      )}
      {mode ? (
        <form onSubmit={(event) => void submit(event)}>
          {mode === 'set' ? null : (
            <SecretField
              label={L('Passphrase you use now', 'अभी वाला पासफ़्रेज़')}
              value={current}
              visible={visible}
              current
              onChange={setCurrent}
            />
          )}
          {mode === 'remove' ? (
            <p className="hint">
              {L(
                'Your accounts will then be saved without encryption, as before.',
                'इसके बाद आपके खाते पहले की तरह बिना एन्क्रिप्शन के सेव रहेंगे।',
              )}
            </p>
          ) : (
            <>
              <SecretField
                label={L('New passphrase', 'नया पासफ़्रेज़')}
                value={passphrase}
                visible={visible}
                onChange={setPassphrase}
              />
              <SecretField
                label={L('New passphrase again', 'नया पासफ़्रेज़ दोबारा')}
                value={again}
                visible={visible}
                onChange={setAgain}
              />
              {passphrase && strength.tone !== 'ok' ? (
                <p className="hint">
                  {strength.tone === 'bad'
                    ? L(
                        'This is easy to guess. Four or more unrelated words are much safer.',
                        'इसका अंदाज़ा लगाना आसान है। चार या ज़्यादा अलग-अलग शब्द कहीं ज़्यादा सुरक्षित हैं।',
                      )
                    : L('A few more letters or words would be safer.', 'कुछ और अक्षर या शब्द जोड़ना बेहतर रहेगा।')}
                </p>
              ) : null}
              <p className="hint">
                {L(
                  'Write it down somewhere safe. If you forget it, nobody can open these accounts again.',
                  'इसे किसी सुरक्षित जगह लिख लें। भूल गए तो ये खाते फिर कोई नहीं खोल सकता।',
                )}
              </p>
            </>
          )}
          <ShowBox visible={visible} onChange={setVisible} />
          <ErrorText>{error}</ErrorText>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy
                ? L('Working…', 'हो रहा है…')
                : mode === 'set'
                  ? L('Lock my accounts', 'मेरे खाते बंद करें')
                  : mode === 'change'
                    ? L('Change passphrase', 'पासफ़्रेज़ बदलें')
                    : L('Take it off', 'हटाएँ')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => open(null)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </form>
      ) : null}
      <StatusText>{status}</StatusText>
    </section>
  )
}
