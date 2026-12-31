type Options = {
  container?: Pick<ServiceWorkerContainer, 'getRegistration' | 'addEventListener'>
  reload?: () => void
  /** How long to wait for the new version to take over before reloading anyway. */
  patience?: number
}

/**
 * Lets the waiting version in and reloads this tab once it is in charge.
 *
 * Call this only from a press of "Reload": the page is replaced and anything
 * unsaved on it is lost. The updater in vite-plugin-pwa is not used for this
 * because it ignores the press in a tab that was open before the first service
 * worker was installed.
 */
export async function applyUpdate({
  container = navigator.serviceWorker,
  reload = () => window.location.reload(),
  patience = 4000,
}: Options = {}): Promise<void> {
  const registration = await container.getRegistration().catch(() => undefined)
  const waiting = registration?.waiting
  // Another tab has already let it in, so a plain reload gets the new version.
  if (!waiting) return reload()

  let done = false
  const finish = () => {
    if (done) return
    done = true
    reload()
  }
  container.addEventListener('controllerchange', finish)
  setTimeout(finish, patience)
  waiting.postMessage({ type: 'SKIP_WAITING' })
}
