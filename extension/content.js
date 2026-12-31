/**
 * Put into the one BitKit tab opened for a parcel, and only there. It gathers
 * the parcel from the extension and offers it to the page until the page says
 * it has arrived, because the page may still be starting.
 */
;(() => {
  if (globalThis.bitkitBridge) return
  globalThis.bitkitBridge = true

  const port = chrome.runtime.connect({ name: 'bitkit-parcel' })
  const parts = []
  let start = null

  const bytesOf = (base64) => {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  }

  const tell = (message) => window.postMessage({ source: 'bitkit-extension', ...message }, location.origin)

  const offer = (message) => {
    let tries = 0
    const send = () => {
      tries += 1
      if (tries > 120) stop()
      else tell(message)
    }
    const timer = setInterval(send, 250)
    const stop = () => {
      clearInterval(timer)
      window.removeEventListener('message', onAnswer)
    }
    const onAnswer = (event) => {
      if (event.source !== window || event.data?.source !== 'bitkit-page' || event.data.got !== message.id) return
      stop()
      port.postMessage({ done: true })
    }
    window.addEventListener('message', onAnswer)
    send()
  }

  port.onMessage.addListener((message) => {
    if (message.start) start = message.start
    else if (message.piece) parts.push(bytesOf(message.piece))
    else if (message.failed) offer({ id: 'failed', failed: true })
    else if (message.end && start) {
      const { id, text, to, name, type, pieces } = start
      offer({ id, text, to, name, file: pieces ? new Blob(parts, { type }) : null })
    }
  })
})()
