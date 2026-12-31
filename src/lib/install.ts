import { useSyncExternalStore } from 'react'

/**
 * Installing BitKit as an app. The browser offers this once, in an event that
 * is gone unless something holds on to it, so it is kept here for the install
 * bar, Data & settings and the command palette alike.
 */

type InstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** 'ready': the browser's own window can be opened. 'manual': it has to be done from the browser's menu. */
export type InstallState = 'ready' | 'manual' | 'installed'

const DISMISSED = 'bitkit-install-dismissed'

let offered: InstallPrompt | null = null
let installed = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

export const runsAsApp = () =>
  Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** An app that is installed must not lose its data, or its share menu, because the disk is full. */
function keepStorage(): void {
  void navigator.storage?.persist?.().catch(() => false)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Chrome fires this and then throws it away unless preventDefault is called.
    event.preventDefault()
    offered = event as InstallPrompt
    changed()
  })
  window.addEventListener('appinstalled', () => {
    offered = null
    installed = true
    keepStorage()
    changed()
  })
  if (runsAsApp()) keepStorage()
}

export function installState(): InstallState {
  if (typeof window === 'undefined') return 'manual'
  if (installed || runsAsApp()) return 'installed'
  return offered ? 'ready' : 'manual'
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    installState,
    () => 'manual',
  )
}

/** Opens the browser's install window. False when it was declined or there is none to open. */
export async function install(): Promise<boolean> {
  const event = offered
  if (!event) return false
  // The browser lets each offer be used once.
  offered = null
  await event.prompt()
  const accepted = (await event.userChoice).outcome === 'accepted'
  if (accepted) installed = true
  changed()
  return accepted
}

export function installDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

export function dismissInstall(): void {
  try {
    localStorage.setItem(DISMISSED, '1')
  } catch {
    /* private mode */
  }
}

type Words = { en: string; hi: string }

/** An iPad says it is a Mac, but a Mac has no touch screen. */
export const isIos = (agent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): boolean =>
  /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)

/**
 * A page opened inside another app, such as from a chat or a social post. There
 * is no Home Screen command there, so the steps would lead nowhere.
 */
export const insideAnotherApp = (agent = navigator.userAgent): boolean =>
  /\b(?:FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|Line|musical_ly|BytedanceWebview)\b/.test(agent) ||
  // Safari and the other iPhone browsers all end in "Safari/"; a bare web view does not.
  (/iPhone|iPad|iPod/.test(agent) && !/Safari\//.test(agent))

/** Where the browser hides its install command. */
export function installSteps(agent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): Words {
  if (insideAnotherApp(agent)) {
    return {
      en: 'You opened BitKit inside another app, which cannot install it. Open this page in Safari or Chrome first.',
      hi: 'BitKit किसी दूसरे ऐप के अंदर खुला है, जो इसे इंस्टॉल नहीं कर सकता। पहले यह पेज Safari या Chrome में खोलें।',
    }
  }
  if (isIos(agent, touchPoints)) {
    return {
      en: 'Press Share, then Add to Home Screen. If you see no Share button, press ••• first.',
      hi: 'Share दबाएँ, फिर Add to Home Screen चुनें। Share बटन न दिखे तो पहले ••• दबाएँ।',
    }
  }
  if (/Android/.test(agent)) {
    return {
      en: 'Open the browser’s menu, then press Install app or Add to Home screen.',
      hi: 'ब्राउज़र का मेन्यू खोलें, फिर Install app या Add to Home screen दबाएँ।',
    }
  }
  if (/Firefox\//.test(agent)) {
    return {
      en: 'Firefox can install sites only on Windows, from the button at the end of the address bar. Elsewhere, use Chrome, Edge or Safari.',
      hi: 'Firefox सिर्फ़ Windows पर साइट इंस्टॉल कर सकता है, एड्रेस बार के आख़िर वाले बटन से। बाकी जगह Chrome, Edge या Safari इस्तेमाल करें।',
    }
  }
  if (/Macintosh/.test(agent) && !/Chrome\//.test(agent)) {
    return {
      en: 'In Safari, open the File menu and press Add to Dock.',
      hi: 'Safari में File मेन्यू खोलें और Add to Dock दबाएँ।',
    }
  }
  return {
    en: 'Press the install icon at the end of the address bar, or open the browser’s menu and look for Install. If it is not there, BitKit may already be installed.',
    hi: 'एड्रेस बार के आख़िर में इंस्टॉल का निशान दबाएँ, या ब्राउज़र के मेन्यू में Install ढूँढें। वह न दिखे तो हो सकता है BitKit पहले से इंस्टॉल हो।',
  }
}
