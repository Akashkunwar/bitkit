import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { otpSettings, STANDARD_OTP } from '../../lib/totp'
import type { Account } from '../../lib/totpLock'
import { CodeSettings } from './CodeSettings'
import { storedSettings } from './words'

type Props = {
  account: Account
  /** False when it could not be saved. */
  onSave: (account: Account) => Promise<boolean>
  onClose: () => void
}

/** The name of a saved account and how its codes are made. The key itself is never shown again. */
export function EditAccount({ account, onSave, onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [label, setLabel] = useState(account.label)
  const [settings, setSettings] = useState(() => otpSettings(account) ?? STANDARD_OTP)
  const [failed, setFailed] = useState(false)

  return (
    <Dialog title={L(`Edit ${account.label}`, `${account.label} बदलें`)} onClose={onClose}>
      <form
        className="totp-edit"
        onSubmit={(event) => {
          event.preventDefault()
          const { algorithm: _a, digits: _d, period: _p, ...rest } = account
          void onSave({ ...rest, label: label.trim() || account.label, ...storedSettings(settings) }).then((saved) =>
            saved ? onClose() : setFailed(true),
          )
        }}
      >
        <label className="field">
          <span>{L('Name', 'नाम')}</span>
          <input
            className="text-input"
            value={label}
            maxLength={200}
            data-autofocus
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <CodeSettings value={settings} onChange={setSettings} />
        <p className="hint">
          {L(
            'If a site refuses your codes, compare these with its setup page, and let your device set its clock by itself.',
            'अगर साइट आपके कोड नहीं मानती, तो इन्हें उसके सेटअप पेज से मिलाएँ, और डिवाइस की घड़ी अपने आप सेट होने दें।',
          )}
        </p>
        {failed ? (
          <ErrorText>
            {L(
              'That could not be saved in this browser. Try again.',
              'यह इस ब्राउज़र में सेव नहीं हो सका। दोबारा कोशिश करें।',
            )}
          </ErrorText>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            {L('Cancel', 'रद्द करें')}
          </button>
          <button type="submit" className="btn btn-primary">
            {L('Save', 'सहेजें')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
