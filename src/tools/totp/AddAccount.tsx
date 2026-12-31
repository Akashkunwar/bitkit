import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { Camera } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { useI18n } from '../../lib/i18n'
import { hasOtpLink, readOtpLinks, type OtpAccount, type OtpProblem } from '../../lib/otpauth'
import { decodeQrFromBlob } from '../../lib/qrDecode'
import { decodeBase32, STANDARD_OTP } from '../../lib/totp'
import type { Account } from '../../lib/totpLock'
import { qrProblemOf, useQrCamera, type QrProblem } from '../../lib/useQrCamera'
import { CodeSettings } from './CodeSettings'
import { describeSettings, isStandard, storedSettings } from './words'

/** decodeBase32 speaks English, so its messages are matched to Hindi here. */
const KEY_ERRORS_HI: Record<string, string> = {
  'Paste the secret from the authenticator setup.': 'सेटअप में मिली कुंजी पेस्ट करें।',
  'That secret is not Base32. Use the letters and digits from the setup screen.':
    'यह सही सेटअप कुंजी नहीं है। सेटअप स्क्रीन पर दिए अक्षर और अंक लिखें।',
  'That secret is too short to be a one-time password key.': 'यह सेटअप कुंजी बहुत छोटी है। पूरी कुंजी पेस्ट करें।',
}

const plainKey = (secret: string) => secret.toUpperCase().replace(/[\s=-]/g, '')

type Props = {
  accounts: readonly Account[]
  /** Text from another tool that holds a link. */
  arrived: string | null
  /** The form has it now. */
  onTaken: () => void
  /** False when it could not be saved; the page then says why in `problem`. */
  onAdd: (accounts: Account[]) => Promise<boolean>
  problem: string | null
}

/** A form for one account, filled in by hand, from a link or from a QR code. Many at once are shown to choose from. */
export function AddAccount({ accounts, arrived, onTaken, onAdd, problem }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [label, setLabel] = useState('')
  const [secret, setSecret] = useState('')
  const [settings, setSettings] = useState(STANDARD_OTP)
  const [open, setOpen] = useState(false)
  const [many, setMany] = useState<{ account: OtpAccount; chosen: boolean }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const adding = useRef(false)
  /** Which codes of a list that is split over several were read, by the number of the list. */
  const read = useRef(new Map<number, Set<number>>())
  const button = useRef<HTMLButtonElement>(null)

  const clearMessages = () => {
    setError(null)
    setStatus(null)
  }
  const saved = (key: string) => accounts.find((account) => plainKey(account.secret) === plainKey(key))

  const alreadySaved = (name: string) =>
    L(
      `This key is already saved as ${name}. To change its settings, press Edit beside it.`,
      `यह कुंजी पहले से ${name} नाम से सेव है। उसकी सेटिंग बदलने के लिए उसके पास “बदलें” दबाएँ।`,
    )

  const why: Record<OtpProblem, string> = {
    broken: L(
      'A setup link is incomplete or damaged. Copy it again.',
      'एक सेटअप लिंक अधूरा या ख़राब है। उसे फिर से कॉपी करें।',
    ),
    counter: L(
      'This account uses codes that count up instead of following the clock (HOTP). BitKit cannot make those.',
      'यह खाता घड़ी के बजाय गिनती से चलने वाले कोड (HOTP) इस्तेमाल करता है। BitKit ऐसे कोड नहीं बना सकता।',
    ),
    settings: L(
      'This account makes its codes in a way BitKit does not know.',
      'यह खाता कोड ऐसे तरीके से बनाता है जो BitKit नहीं जानता।',
    ),
  }

  /** Takes setup links out of a text. False when there are none in it. */
  const take = (text: string): boolean => {
    const links = readOtpLinks(text)
    if (!links) return false
    clearMessages()
    const problems = [...new Set(links.problems)].map((kind) => why[kind])
    // The same account twice in one list is one account.
    const found = links.accounts.filter(
      (account, at) => links.accounts.findIndex(({ secret: key }) => key === account.secret) === at,
    )
    for (const { batch, index } of links.parts) {
      read.current.set(batch, (read.current.get(batch) ?? new Set()).add(index))
    }
    const part = links.parts.at(-1)
    const missing = part
      ? Array.from({ length: part.count }, (_, i) => i + 1).filter((n) => !read.current.get(part.batch)?.has(n))
      : []
    const more =
      part && missing.length
        ? L(
            `This list is split over ${part.count} codes. Scan the rest too: code ${missing.join(', ')}.`,
            `यह सूची ${part.count} कोड में बँटी है। बाकी भी स्कैन करें: कोड ${missing.join(', ')}।`,
          )
        : ''
    if (problems.length) setError(problems.join(' '))
    if (!found.length) return true
    if (found.length > 1 || part || many) {
      // One code after another: what was found before stays in the list.
      const before = many ?? []
      const fresh = found.filter(({ secret: key }) => !before.some(({ account }) => account.secret === key))
      const all = [...before, ...fresh.map((account) => ({ account, chosen: !saved(account.secret) }))]
      setMany(all)
      setStatus(
        [
          all.length === 1
            ? L('Found 1 account.', '1 खाता मिला।')
            : L(`Found ${all.length} accounts.`, `${all.length} खाते मिले।`),
          more,
        ]
          .filter(Boolean)
          .join(' '),
      )
      return true
    }
    const [only] = found
    const same = saved(only.secret)
    if (same) {
      setError(alreadySaved(same.label))
      return true
    }
    setLabel(only.label)
    setSecret(only.secret)
    setSettings({ algorithm: only.algorithm, digits: only.digits, period: only.period })
    setOpen(!isStandard(only))
    setStatus(
      L('Filled in. Check the name, then press Add account.', 'भर दिया गया। नाम देख लें, फिर “खाता जोड़ें” दबाएँ।'),
    )
    window.requestAnimationFrame(() => button.current?.focus())
    return true
  }

  const readCode = (value: string) => {
    if (take(value)) return
    setStatus(null)
    setError(
      L(
        'This QR code is not for two-step login. Use the one shown when you set up an authenticator app.',
        'यह QR कोड दो चरणों वाले लॉगिन का नहीं है। वह कोड लें जो ऑथेंटिकेटर ऐप सेट करते समय दिखता है।',
      ),
    )
  }
  const showProblem = (kind: QrProblem | 'none') => {
    setStatus(null)
    setError(
      {
        none: L(
          'No QR code found in that picture. Try a sharper one with the whole code in it.',
          'इस तस्वीर में QR कोड नहीं मिला। साफ़ तस्वीर लें जिसमें पूरा कोड हो।',
        ),
        load: L(
          'The QR reader did not load. Check your connection and reload the page.',
          'QR रीडर लोड नहीं हुआ। इंटरनेट देखें और पेज रीलोड करें।',
        ),
        picture: L('Could not read that picture.', 'यह तस्वीर नहीं खुली।'),
        camera: L(
          'The camera is not allowed or not available. You can add a picture of the code instead.',
          'कैमरे की अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है। इसकी जगह कोड की तस्वीर डाल सकते हैं।',
        ),
      }[kind],
    )
  }
  const camera = useQrCamera({ onRead: readCode, onProblem: showProblem })

  const readPictures = async (files: File[]) => {
    clearMessages()
    const texts: string[] = []
    let worst: QrProblem | 'none' | null = null
    for (const file of files) {
      try {
        const value = await decodeQrFromBlob(file)
        if (value) texts.push(value)
        else worst = 'none'
      } catch (err) {
        worst = qrProblemOf(err)
      }
    }
    if (texts.length) readCode(texts.join('\n'))
    if (worst && (worst !== 'none' || !texts.length)) showProblem(worst)
    else if (worst) {
      setError(L('One picture had no QR code in it.', 'एक तस्वीर में QR कोड नहीं था।'))
    }
  }

  const takeArrived = useRef((text: string) => void text)
  takeArrived.current = (text) => {
    take(text)
    onTaken()
  }
  useEffect(() => {
    if (arrived) takeArrived.current(arrived)
  }, [arrived])

  const paste = (event: ClipboardEvent) => {
    const text = event.clipboardData.getData('text')
    // A box of one line would join the links of a list into one.
    if (hasOtpLink(text) && take(text)) event.preventDefault()
  }

  const store = async (list: Account[]) => {
    // Pressed twice before the fields are emptied, it would add the same account twice.
    if (adding.current) return false
    adding.current = true
    try {
      return await onAdd(list)
    } finally {
      adding.current = false
    }
  }

  const addOne = async () => {
    if (hasOtpLink(secret)) {
      take(secret)
      return
    }
    clearMessages()
    try {
      decodeBase32(secret)
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      setError(L(message, KEY_ERRORS_HI[message] ?? 'यह सेटअप कुंजी पढ़ी नहीं जा सकी।'))
      return
    }
    const same = saved(secret)
    if (same) {
      setError(alreadySaved(same.label))
      return
    }
    const name = label.trim() || L('Account', 'खाता')
    const account: Account = {
      id: crypto.randomUUID(),
      label: name,
      secret: secret.replace(/\s+/g, ''),
      ...storedSettings(settings),
    }
    if (!(await store([account]))) return
    setLabel('')
    setSecret('')
    setSettings(STANDARD_OTP)
    setOpen(false)
    setStatus(L(`Added ${name}.`, `${name} जोड़ा गया।`))
  }

  const addMany = async () => {
    const list = (many ?? []).filter(({ account, chosen }) => chosen && !saved(account.secret))
    if (!list.length) return
    clearMessages()
    const added = list.map(({ account }): Account => ({
      id: crypto.randomUUID(),
      label: account.label || L('Account', 'खाता'),
      secret: account.secret,
      ...storedSettings(account),
    }))
    if (!(await store(added))) return
    setMany(null)
    setStatus(
      added.length === 1
        ? L('Added 1 account.', '1 खाता जोड़ा गया।')
        : L(`Added ${added.length} accounts.`, `${added.length} खाते जोड़े गए।`),
    )
  }

  const chosen = many?.filter((item) => item.chosen && !saved(item.account.secret)).length ?? 0
  const shownError = error ?? problem

  return (
    <div className="totp-add" onPaste={paste}>
      <h2>{L('Add an account', 'खाता जोड़ें')}</h2>
      <video
        ref={camera.videoRef}
        playsInline
        muted
        className="qr-video"
        hidden={!camera.on}
        aria-label={L('Camera picture', 'कैमरे की तस्वीर')}
      />
      <canvas ref={camera.canvasRef} className="visually-hidden" />
      <DropZone
        compact
        multiple
        accept="image/*"
        sample={false}
        camera={false}
        label={L('Picture of the QR code', 'QR कोड की तस्वीर')}
        buttonLabel={L('Choose picture', 'तस्वीर चुनें')}
        onFiles={(files) => void readPictures(files)}
        actions={
          camera.on ? (
            <button type="button" className="btn" onClick={camera.stop}>
              {L('Stop camera', 'कैमरा बंद करें')}
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => {
                clearMessages()
                void camera.start()
              }}
            >
              <Camera size={16} aria-hidden="true" /> {L('Scan', 'स्कैन करें')}
            </button>
          )
        }
      />
      {many ? (
        <div className="totp-many">
          <ul>
            {many.map(({ account, chosen: on }, at) => {
              const here = saved(account.secret)
              const note = here
                ? L(`Already saved as ${here.label}`, `पहले से ${here.label} नाम से सेव है`)
                : describeSettings(account, language)
              return (
                <li key={account.secret}>
                  <label className="totp-check">
                    <input
                      type="checkbox"
                      checked={on && !here}
                      disabled={!!here}
                      onChange={(event) =>
                        setMany(many.map((item, i) => (i === at ? { ...item, chosen: event.target.checked } : item)))
                      }
                    />
                    <span>
                      {account.label || L('Account', 'खाता')}
                      {note ? <small>{note}</small> : null}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <StatusText tone="quiet">{status}</StatusText>
          <ErrorText>{shownError}</ErrorText>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={!chosen} onClick={() => void addMany()}>
              {chosen === 1
                ? L('Add 1 account', '1 खाता जोड़ें')
                : L(`Add ${chosen} accounts`, `${chosen} खाते जोड़ें`)}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                read.current.clear()
                setMany(null)
                clearMessages()
              }}
            >
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (secret.trim()) void addOne()
          }}
        >
          <label className="field">
            <span>{L('Name', 'नाम')}</span>
            <input
              value={label}
              maxLength={200}
              onChange={(event) => setLabel(event.target.value)}
              placeholder={L('Bank, email…', 'बैंक, ईमेल…')}
            />
          </label>
          <label className="field">
            <span>{L('Setup key or otpauth link', 'सेटअप कुंजी या otpauth लिंक')}</span>
            <input
              className="totp-key"
              value={secret}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="none"
              placeholder="JBSW Y3DP EHPK 3PXP"
              onChange={(event) => {
                setSecret(event.target.value)
                clearMessages()
              }}
            />
          </label>
          <details
            className="totp-more"
            open={open}
            onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}
          >
            <summary>
              {L('Code settings', 'कोड की सेटिंग')}
              <small>{describeSettings(settings, language) || L('6 digits, 30 seconds', '6 अंक, 30 सेकंड')}</small>
            </summary>
            <p className="hint">
              {L(
                'Change these only if the site names other values. A wrong one gives codes the site refuses.',
                'इन्हें तभी बदलें जब साइट दूसरे मान बताए। ग़लत सेटिंग से ऐसे कोड बनते हैं जो साइट नहीं मानती।',
              )}
            </p>
            <CodeSettings value={settings} onChange={setSettings} />
          </details>
          <StatusText>{status}</StatusText>
          <ErrorText>{shownError}</ErrorText>
          <button ref={button} type="submit" className="btn btn-primary btn-block" disabled={!secret.trim()}>
            {L('Add account', 'खाता जोड़ें')}
          </button>
        </form>
      )}
    </div>
  )
}
