import { useEffect, useRef, useState } from 'react'
import { KeyRound, Pencil, Trash2 } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { KeepNotice } from '../../components/KeepNotice'
import { useCopied } from '../../lib/useCopied'
import { useUndo } from '../../lib/undo'
import { useI18n } from '../../lib/i18n'
import { hasOtpLink } from '../../lib/otpauth'
import { decodeBase32, otpSettings, STANDARD_OTP, totpCode, totpSecondsLeft } from '../../lib/totp'
import { LockError, type Account } from '../../lib/totpLock'
import { useHandoff } from '../../lib/useHandoff'
import { AddAccount } from './AddAccount'
import { EditAccount } from './EditAccount'
import { PassphrasePanel, UnlockPanel } from './PassphrasePanel'
import { useAccounts } from './useAccounts'
import { describeSettings } from './words'
import './totp.css'

/** "123 456", "1234 5678": two halves are easier to type over. */
const spaced = (code: string) =>
  `${code.slice(0, Math.floor(code.length / 2))} ${code.slice(Math.floor(code.length / 2))}`

export default function TotpTool() {
  const { push } = useUndo()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { state, accounts, count, lock, unlock, change, setPassphrase, check, forget } = useAccounts()
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [now, setNow] = useState(() => Date.now())
  const [editing, setEditing] = useState<Account | null>(null)
  /** A setup link that was scanned or pasted in another tool. */
  const [arrived, setArrived] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState(false)
  const { copied, copy } = useCopied()
  /** An undo that was pressed after the accounts were locked. */
  const waitingUndo = useRef<((list: Account[]) => Account[]) | null>(null)

  useHandoff((payload) => {
    if (payload.text && hasOtpLink(payload.text)) setArrived(payload.text)
  })

  useEffect(() => {
    let cancel = false
    const tick = async () => {
      const now = Date.now()
      if (!cancel) setNow(now)
      const next: Record<string, string> = {}
      for (const account of accounts) {
        try {
          const how = otpSettings(account)
          if (!how) throw new Error('unknown settings')
          next[account.id] = await totpCode(decodeBase32(account.secret), now, how.period, how.digits, how.algorithm)
        } catch {
          next[account.id] = '------'
        }
      }
      if (!cancel) setCodes(next)
    }
    void tick()
    const id = window.setInterval(() => void tick(), 1000)
    return () => {
      cancel = true
      window.clearInterval(id)
    }
  }, [accounts])

  const save = async (edit: (list: Account[]) => Account[]): Promise<boolean> => {
    try {
      await change(edit)
      setError(null)
      return true
    } catch (err) {
      setError(
        err instanceof LockError && err.kind === 'locked'
          ? L('Unlock your accounts first, then try again.', 'पहले अपने खाते खोलें, फिर कोशिश करें।')
          : L(
              'That change could not be saved in this browser. Keep your setup key somewhere safe and try again.',
              'यह बदलाव इस ब्राउज़र में सेव नहीं हो सका। अपनी सेटअप कुंजी संभालकर रखें और फिर कोशिश करें।',
            ),
      )
      return false
    }
  }

  // A message belongs to the screen it was said on. An undo that had to wait is done now.
  const saveLatest = useRef(save)
  saveLatest.current = save
  useEffect(() => {
    setError(null)
    if (state === 'locked') setEditing(null)
    const waiting = waitingUndo.current
    if (state !== 'open' && state !== 'plain') return
    waitingUndo.current = null
    if (waiting) void saveLatest.current(waiting)
  }, [state])

  /** Undo is offered once, so an account must not be lost because the lock closed in between. */
  const undoRemoval = async (edit: (list: Account[]) => Account[]) => {
    try {
      await change(edit)
      setError(null)
    } catch (err) {
      if (!(err instanceof LockError) || err.kind !== 'locked') {
        await save(edit)
        return
      }
      waitingUndo.current = edit
      setError(
        L('Unlock your accounts, and the one you removed comes back.', 'अपने खाते खोलें, हटाया हुआ खाता वापस आ जाएगा।'),
      )
    }
  }

  const deleteLocked = async () => {
    const sure = window.confirm(
      L(
        `Delete the ${count} locked ${count === 1 ? 'account' : 'accounts'} from this browser?`,
        `इस ब्राउज़र से ${count} बंद ${count === 1 ? 'खाता' : 'खाते'} मिटाएँ?`,
      ),
    )
    if (!sure) return
    try {
      waitingUndo.current = null
      const putBack = await forget()
      push({
        label: L('Deleted the locked accounts', 'बंद खाते मिटाए गए'),
        undo: async () => {
          if (await putBack().catch(() => false)) return
          setError(
            L(
              'The locked accounts could not come back, because something new was saved here since.',
              'बंद खाते वापस नहीं आ सके, क्योंकि इस बीच यहाँ कुछ नया सेव हुआ।',
            ),
          )
        },
      })
    } catch {
      setError(L('They could not be deleted. Try again.', 'ये मिट नहीं सके। दोबारा कोशिश करें।'))
    }
  }

  const add = async (list: Account[]) => {
    const done = await save((saved) => [...saved, ...list])
    if (done) setAdded(true)
    return done
  }
  const replace = (account: Account) => save((list) => list.map((item) => (item.id === account.id ? account : item)))

  const periods = new Set(accounts.map((account) => otpSettings(account)?.period ?? STANDARD_OTP.period))
  /** One clock for all, unless the accounts keep different times. */
  const together = periods.size === 1 ? [...periods][0] : null
  const timer = (period: number) => {
    const left = totpSecondsLeft(now, period)
    return (
      <span className="totp-timer" role="img" aria-label={L(`${left} seconds left`, `${left} सेकंड बाकी`)}>
        <span className="totp-timer-bar" aria-hidden="true">
          <i style={{ width: `${(left / period) * 100}%` }} data-low={left <= 5} />
        </span>
        {L(`${left}s`, `${left} से॰`)}
      </span>
    )
  }

  return (
    <ToolLayout
      title="Authenticator"
      lede={L(
        'Sign-in codes for two-step login. The keys stay in this browser, under a passphrase if you set one. A backup from Data & settings holds them only if you give the file a password or choose to put them in.',
        'दो चरणों वाले लॉगिन के कोड। कुंजियाँ इसी ब्राउज़र में रहती हैं, चाहें तो पासफ़्रेज़ के साथ। डेटा और सेटिंग के बैकअप में वे तभी जाती हैं जब आप फ़ाइल पर पासवर्ड लगाएँ या उन्हें डालना चुनें।',
      )}
    >
      {state === 'locked' ? (
        <>
          {arrived ? (
            <p className="hint" role="status">
              {L('Unlock your accounts to add the new one.', 'नया खाता जोड़ने के लिए अपने खाते खोलें।')}
            </p>
          ) : null}
          <UnlockPanel count={count} onUnlock={unlock} onForget={() => void deleteLocked()} />
          <ErrorText>{error}</ErrorText>
        </>
      ) : null}
      {state === 'plain' || state === 'open' ? (
        <div className="split">
          <section className="panel">
            <div className="panel-title">
              <h2>{L('Codes', 'कोड')}</h2>
              {accounts.length && together ? timer(together) : null}
            </div>
            {!accounts.length ? (
              <div className="empty-state">
                <KeyRound size={40} strokeWidth={1.4} aria-hidden="true" />
                <p>
                  {L(
                    'No accounts yet. Add a QR code or a setup key to see its codes here.',
                    'अभी कोई खाता नहीं। कोड देखने के लिए QR कोड या सेटअप कुंजी जोड़ें।',
                  )}
                </p>
              </div>
            ) : (
              <ul className="totp-list">
                {accounts.map((account) => {
                  const code = codes[account.id]
                  const ready = Boolean(code && code !== '------')
                  const how = otpSettings(account)
                  const note = how ? describeSettings(how, language) : ''
                  return (
                    <li key={account.id} className="totp-item">
                      <span className="totp-name">
                        <span title={account.label}>{account.label}</span>
                        {note ? <small>{note}</small> : null}
                        {how && !together ? timer(how.period) : null}
                        {!ready && code ? (
                          <small className="status-bad">
                            {how
                              ? L('This key cannot be read.', 'यह कुंजी पढ़ी नहीं जा सकती।')
                              : L('Unknown code settings. Press Edit.', 'कोड की सेटिंग समझ नहीं आई। “बदलें” दबाएँ।')}
                          </small>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="totp-code"
                        disabled={!ready}
                        title={L('Copy code', 'कोड कॉपी करें')}
                        onClick={() => void copy(code ?? '', account.id)}
                      >
                        {ready ? spaced(code!) : '--- ---'}
                      </button>
                      <span className="totp-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!ready}
                          onClick={() => void copy(code ?? '', account.id)}
                        >
                          {copied === account.id ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी')}
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label={L(`Edit ${account.label}`, `${account.label} बदलें`)}
                          title={L('Edit', 'बदलें')}
                          onClick={() => setEditing(account)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label={L(`Remove ${account.label}`, `${account.label} हटाएँ`)}
                          title={L('Remove', 'हटाएँ')}
                          onClick={() => {
                            const sure = window.confirm(
                              L(
                                `Remove ${account.label}? Its secret is deleted from this browser.`,
                                `${account.label} हटाएँ? इसका सीक्रेट इस ब्राउज़र से मिट जाएगा।`,
                              ),
                            )
                            if (!sure) return
                            const at = accounts.indexOf(account)
                            void save((list) => list.filter((item) => item.id !== account.id)).then((saved) => {
                              if (!saved) return
                              push({
                                label: L(`Removed ${account.label}`, `${account.label} हटाया गया`),
                                undo: () =>
                                  undoRemoval((list) =>
                                    list.some((item) => item.id === account.id)
                                      ? list
                                      : [...list.slice(0, at), account, ...list.slice(at)],
                                  ),
                              })
                            })
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <aside className="panel">
            <AddAccount
              accounts={accounts}
              arrived={arrived}
              onTaken={() => setArrived(null)}
              onAdd={add}
              problem={error}
            />
            <PassphrasePanel locked={state === 'open'} check={check} onSave={setPassphrase} onLock={lock} />
            <p className="hint" style={{ marginTop: '1rem' }}>
              {L(
                'Anyone who has a setup key, its QR code, or a backup with the keys in it can make the same codes.',
                'जिसके पास सेटअप कुंजी, उसका QR कोड या कुंजियों वाला बैकअप हो, वह वही कोड बना सकता है।',
              )}
            </p>
          </aside>
        </div>
      ) : null}
      <KeepNotice saved={added} />
      {editing && (state === 'plain' || state === 'open') ? (
        <EditAccount account={editing} onSave={replace} onClose={() => setEditing(null)} />
      ) : null}
    </ToolLayout>
  )
}
