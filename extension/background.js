/* global t, getOrigin, webOrigin, sitePattern, files, findTools, toolTitle, MAX_BYTES */
if (typeof importScripts === 'function') importScripts('shared.js')

/**
 * Nothing here runs until the visitor picks a menu item, a search result or a
 * button in the pop-up. A file waits in the extension's own database, goes to
 * the one BitKit tab opened for it, and is deleted.
 */

const PDF_PAGES = ['http://*/*.pdf', 'https://*/*.pdf', 'http://*/*.pdf?*', 'https://*/*.pdf?*']
/** The browser drops messages over 64 MB. This size also divides evenly into base64. */
const PIECE = 3 * 1024 * 1024

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll()
  const add = (id, title, contexts, more = {}) => chrome.contextMenus.create({ id, title: t(title), contexts, ...more })
  add('send-selection', 'menuText', ['selection'])
  add('send-image', 'menuImage', ['image'])
  add('send-pdf', 'menuPdf', ['link'], { targetUrlPatterns: PDF_PAGES })
  add('send-pdf-page', 'menuPdf', ['page'], { documentUrlPatterns: PDF_PAGES })
  add('qr-link', 'menuQrLink', ['link'])
  add('qr-page', 'menuQrPage', ['page'], { documentUrlPatterns: ['http://*/*', 'https://*/*'] })

  await files.clear().catch(() => {})
  // Version 1.0 kept the address in the browser's sync account.
  const old = await chrome.storage.sync.get('origin').catch(() => ({}))
  if (typeof old.origin === 'string' && old.origin) {
    const { origin } = await chrome.storage.local.get('origin')
    if (!origin) await chrome.storage.local.set({ origin: old.origin })
    await chrome.storage.sync.remove('origin')
  }
})

/* ---------- Sending something to BitKit ---------- */

const waitingKey = (tabId) => `send:${tabId}`

/**
 * Opens a new BitKit tab and leaves the parcel for it. Always a new tab: an
 * open one may hold unsaved work.
 */
async function deliver({ text = '', blob = null, name = '', to = '' }, beside) {
  const origin = await getOrigin()
  const id = crypto.randomUUID()
  if (blob) await files.put(id, blob)
  const place = beside?.index === undefined ? {} : { index: beside.index + 1, windowId: beside.windowId }
  const tab = await chrome.tabs.create({ url: `${origin}/share?from=extension`, ...place })
  const parcel = { id, origin, text, to, name, type: blob?.type ?? '', size: blob?.size ?? 0, hasFile: Boolean(blob) }
  await chrome.storage.session.set({ [waitingKey(tab.id)]: parcel })
  // A saved copy of BitKit can finish loading before the parcel was stored.
  if ((await chrome.tabs.get(tab.id)).status === 'complete') await openBridge(tab.id)
}

async function openBridge(tabId) {
  const key = waitingKey(tabId)
  const parcel = (await chrome.storage.session.get(key))[key]
  if (!parcel) return
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })
  } catch {
    // The tab is showing an error page, or was sent to another site. It gets nothing.
  }
}

async function forget(tabId) {
  const key = waitingKey(tabId)
  const parcel = (await chrome.storage.session.get(key))[key]
  if (!parcel) return
  await chrome.storage.session.remove(key)
  await files.remove(parcel.id).catch(() => {})
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete') void openBridge(tabId)
})
chrome.tabs.onRemoved.addListener((tabId) => void forget(tabId))

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
}

chrome.runtime.onConnect.addListener(async (port) => {
  if (port.name !== 'bitkit-parcel' || port.sender?.id !== chrome.runtime.id) return
  const tabId = port.sender.tab?.id
  const key = waitingKey(tabId)
  const parcel = (await chrome.storage.session.get(key))[key]
  // The tab may have moved on to another site since it was opened.
  if (!parcel || webOrigin(port.sender.url) !== parcel.origin) {
    port.disconnect()
    return
  }
  port.onMessage.addListener((message) => {
    if (message?.done) void forget(tabId)
  })
  try {
    const { id, text, to, name, type, hasFile } = parcel
    const blob = hasFile ? await files.get(id) : null
    if (hasFile && !blob) throw new Error('missing')
    const pieces = blob ? Math.ceil(blob.size / PIECE) : 0
    port.postMessage({ start: { id, text, to, name, type, pieces } })
    for (let i = 0; i < pieces; i += 1) {
      port.postMessage({ piece: await toBase64(blob.slice(i * PIECE, (i + 1) * PIECE)) })
    }
    port.postMessage({ end: true })
  } catch {
    port.postMessage({ failed: true })
  }
})

/* ---------- Fetching a picture or a PDF ---------- */

/** Runs in the page that was clicked, so it can read what that page itself could. */
async function readInPage(address, limit) {
  try {
    const response = await fetch(address)
    const blob = await response.blob()
    if (!response.ok || blob.size > limit) return null
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    return data
  } catch {
    return null
  }
}

function fileName(address, type, fallback) {
  let last = ''
  try {
    if (webOrigin(address)) last = decodeURIComponent(new URL(address).pathname.split('/').pop() || '')
  } catch {
    // A malformed address has no readable name.
  }
  const name = last.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(-100)
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name
  const ending = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[type] || (type.split('/')[1] || '').split(/[;+]/)[0]
  return `${name || fallback}${ending ? `.${ending}` : ''}`
}

async function check(blob, kind) {
  if (!blob.size) throw new Error('empty')
  if (blob.size > MAX_BYTES) throw new Error('large')
  if (kind === 'pdf') {
    const head = await blob.slice(0, 1024).text()
    if (!head.includes('%PDF-')) throw new Error('kind')
    return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
  }
  if (!blob.type.startsWith('image/')) throw new Error('kind')
  return blob
}

async function fetchFile(address, kind) {
  const response = await fetch(address, { credentials: 'include' })
  if (!response.ok) throw new Error('refused')
  if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('large')
  return check(await response.blob(), kind)
}

async function sendFile(address, kind, tab, frameId = 0) {
  const name = (blob) => fileName(address, blob.type, kind === 'pdf' ? 'document' : 'image')
  const origin = webOrigin(address)
  if (address.startsWith('data:')) {
    const blob = await check(await (await fetch(address)).blob(), kind)
    return deliver({ blob, name: name(blob) }, tab)
  }
  if (tab?.id !== undefined) {
    const target = { tabId: tab.id, frameIds: [frameId] }
    const [run] = await chrome.scripting
      .executeScript({ target, func: readInPage, args: [address, 40 * 1024 * 1024] })
      .catch(() => [])
    if (run?.result) {
      const blob = await check(await (await fetch(run.result)).blob(), kind).catch(() => null)
      if (blob) return deliver({ blob, name: name(blob) }, tab)
    }
  }
  if (!origin) throw new Error('refused')
  if (await chrome.permissions.contains({ origins: [sitePattern(address)] })) {
    const blob = await fetchFile(address, kind)
    return deliver({ blob, name: name(blob) }, tab)
  }
  // The file is on another site, so the visitor decides whether that site may be read.
  await openAsk({ address, kind, why: 'ask' }, tab)
}

async function openAsk(job, tab) {
  const id = crypto.randomUUID()
  await chrome.storage.session.set({ [`ask:${id}`]: job })
  const place = tab?.index === undefined ? {} : { index: tab.index + 1, windowId: tab.windowId }
  await chrome.tabs.create({ url: chrome.runtime.getURL(`ask.html?id=${id}`), ...place })
}

const reason = (error) => {
  const why = error instanceof Error ? error.message : ''
  return ['empty', 'large', 'kind', 'refused'].includes(why) ? why : 'refused'
}

async function run(action, tab, frameId) {
  try {
    if (action.type === 'text') return await deliver({ text: action.text, to: action.to }, tab)
    return await sendFile(action.address, action.kind, tab, frameId)
  } catch (error) {
    await openAsk({ address: action.address, kind: action.kind, why: reason(error) }, tab)
  }
}

/** What a menu item asks for, or null when the page gave nothing to send. */
function actionFor(info) {
  switch (info.menuItemId) {
    case 'send-selection':
      return info.selectionText ? { type: 'text', text: info.selectionText } : null
    case 'send-image':
      return info.srcUrl ? { type: 'file', kind: 'image', address: info.srcUrl } : null
    case 'send-pdf':
      return info.linkUrl ? { type: 'file', kind: 'pdf', address: info.linkUrl } : null
    case 'send-pdf-page':
      return info.pageUrl ? { type: 'file', kind: 'pdf', address: info.pageUrl } : null
    case 'qr-link':
      return info.linkUrl ? { type: 'text', text: info.linkUrl, to: 'qr' } : null
    case 'qr-page':
      return info.pageUrl ? { type: 'text', text: info.pageUrl, to: 'qr' } : null
    default:
      return null
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const action = actionFor(info)
  if (action) void run(action, tab, info.frameId)
})

/* ---------- Requests from the extension's own pages ---------- */

async function answer(message, sender) {
  if (message.type === 'run') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    await run(message.action, tab, 0)
    return { ok: true }
  }
  if (message.type === 'fetch-allowed') {
    try {
      const blob = await fetchFile(message.address, message.kind)
      await deliver(
        { blob, name: fileName(message.address, blob.type, message.kind === 'pdf' ? 'document' : 'image') },
        sender.tab,
      )
      return { ok: true }
    } catch (error) {
      return { ok: false, why: reason(error) }
    }
  }
  return { ok: false }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Web pages cannot reach this listener, but another extension's message must not start anything either.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return undefined
  answer(message, sender).then(reply, () => reply({ ok: false }))
  return true
})

/* ---------- Search from the address bar ---------- */

const escapeXml = (text) => text.replace(/[<>&'"]/g, (sign) => `&#${sign.charCodeAt(0)};`)

chrome.omnibox.onInputChanged.addListener(async (query, suggest) => {
  const found = await findTools(query, 6)
  const [first] = found
  chrome.omnibox.setDefaultSuggestion({
    description: escapeXml(first ? t('omniboxOpen', toolTitle(first)) : t('omniboxNone')),
  })
  suggest(found.slice(1).map((tool) => ({ content: tool.path, description: escapeXml(toolTitle(tool)) })))
})

chrome.omnibox.onInputEntered.addListener(async (query, disposition) => {
  const origin = await getOrigin()
  const [found] = query.startsWith('/') ? [{ path: query }] : await findTools(query, 1)
  const url = `${origin}${found ? found.path : '/'}`
  if (disposition === 'currentTab') await chrome.tabs.update({ url })
  else await chrome.tabs.create({ url, active: disposition === 'newForegroundTab' })
})
