import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { CopyDetails } from '../components/CopyDetails'
import { applyUpdate } from '../lib/appUpdate'
import { useI18n } from '../lib/i18n'
import { dismissInstall, install, installDismissed, useInstallState } from '../lib/install'
import { forgetMissing, startAgain, usePartMissing } from '../lib/loadFailure'
import { forgetUnhandled, useUnhandled } from '../lib/problemLog'
import { markUpdated } from '../lib/updatedMark'
import { useOffline } from '../lib/useOffline'
import { IosInstall } from './IosInstall'
import { OfflineNotice } from './OfflineNotice'
import './statusBar.css'

/**
 * Offline state, update availability, a part that did not load, and the install invitation.
 *
 * All are things the browser signals but never surfaces clearly: a
 * service-worker update sits waiting until the tab is closed, and the install
 * prompt is discarded unless something calls it.
 */
export function StatusBar() {
  const { t, language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const partMissing = usePartMissing()
  const unhandled = useUnhandled()
  const { offline } = useOffline()
  const { pathname } = useLocation()
  // What failed belonged to the page before.
  useEffect(
    () => () => {
      forgetMissing()
      forgetUnhandled()
    },
    [pathname],
  )
  const installable = useInstallState() === 'ready'
  const [declined, setDeclined] = useState(installDismissed)

  // True once another tab has let the new version in. This tab still runs the
  // old one, and only the person using it can say when it is safe to reload.
  const [replaced, setReplaced] = useState(false)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
  } = useRegisterSW({
    immediate: true,
    // Without this the plugin reloads every open tab when one of them updates.
    onNeedReload: () => undefined,
  })
  const updateReady = needRefresh || replaced
  const dismissUpdate = () => {
    setNeedRefresh(false)
    setReplaced(false)
  }

  useEffect(() => {
    const container = navigator.serviceWorker
    if (!container) return
    // The first worker taking charge of a first visit is not an update.
    let controlled = Boolean(container.controller)
    const onChange = () => {
      if (controlled) setReplaced(true)
      controlled = true
    }
    container.addEventListener('controllerchange', onChange)
    return () => container.removeEventListener('controllerchange', onChange)
  }, [])

  const decline = () => {
    setDeclined(true)
    dismissInstall()
  }

  const showInstall = installable && !declined

  return (
    <div className="status-stack no-print">
      <OfflineNotice />

      {partMissing ? (
        <div className="status-chip is-failure" data-tone="update" role="status">
          <span className="status-text">
            {offline
              ? L(
                  'This part of the tool is not stored on this device. Connect to the internet, then try it again.',
                  'उपकरण का यह हिस्सा इस डिवाइस पर सेव नहीं है। इंटरनेट से जुड़ें, फिर दोबारा कोशिश करें।',
                )
              : L(
                  'A part of this page did not load. BitKit may have been updated while this tab was open. Save your work, then reload.',
                  'इस पेज का एक हिस्सा लोड नहीं हुआ। हो सकता है यह टैब खुला रहते हुए BitKit अपडेट हुआ हो। अपना काम सहेजें, फिर दोबारा लोड करें।',
                )}
          </span>
          {offline ? null : (
            <button type="button" className="btn btn-primary" onClick={() => void startAgain()}>
              {t('status.reload')}
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={forgetMissing}>
            {t('status.later')}
          </button>
        </div>
      ) : null}

      {unhandled && !partMissing ? (
        <div className="status-chip is-failure" data-tone="update" role="status">
          <span className="status-text">
            {L(
              'Something on this page did not work. Try it once more, or reload the page. Your work stays if you saved it.',
              'इस पेज पर कुछ ठीक से नहीं चला। एक बार फिर कोशिश करें, या पेज रीलोड करें। सेव किया हुआ काम बना रहेगा।',
            )}
          </span>
          <CopyDetails message={unhandled} />
          <button type="button" className="btn-ghost" onClick={forgetUnhandled}>
            {L('Close', 'बंद करें')}
          </button>
        </div>
      ) : null}

      {updateReady ? (
        <div className="status-chip" data-tone="update" role="status">
          <span className="status-text">{t('status.updateReady')}</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              markUpdated()
              void applyUpdate()
            }}
          >
            {t('status.reload')}
          </button>
          <button type="button" className="btn-ghost" onClick={dismissUpdate}>
            {t('status.later')}
          </button>
        </div>
      ) : null}

      {showInstall ? (
        <div className="status-chip" data-tone="install">
          <span className="status-text">{t('status.install')}</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              void install().then((accepted) => {
                if (!accepted) decline()
              })
            }}
          >
            {t('status.installNow')}
          </button>
          <button type="button" className="btn-ghost" onClick={decline}>
            {t('status.noThanks')}
          </button>
        </div>
      ) : null}
      {updateReady || partMissing ? null : <IosInstall />}
    </div>
  )
}
