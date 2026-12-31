/** Used by the background script and by every page of the extension. */

const DEFAULT_ORIGIN = 'https://bitkit.pages.dev'
/** Large enough for a long PDF, small enough to keep the browser responsive. */
const MAX_BYTES = 200 * 1024 * 1024

const t = (key, ...values) => chrome.i18n.getMessage(key, values) || key

/** The BitKit address. Kept on this computer only, never in the browser's sync account. */
async function getOrigin() {
  const { origin } = await chrome.storage.local.get('origin')
  return typeof origin === 'string' && origin ? origin : DEFAULT_ORIGIN
}

/** 'https://example.com' for an address the extension could fetch, otherwise ''. */
function webOrigin(address) {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : ''
  } catch {
    return ''
  }
}

/** What to ask permission for. Without the port, since Firefox refuses a pattern that has one. */
const sitePattern = (address) => {
  const { protocol, hostname } = new URL(address)
  return `${protocol}//${hostname}/*`
}

const isPdfAddress = (address) => /^https?:\/\/[^?#]+\.pdf(?:[?#]|$)/i.test(address || '')

/* ---------- Files waiting to be handed over ---------- */

/** Kept in the extension's own database: the message and session stores are too small for a PDF. */
function store(mode, work) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('bitkit-extension', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const base = open.result
      const change = base.transaction('files', mode)
      const request = work(change.objectStore('files'))
      change.oncomplete = () => {
        base.close()
        resolve(request.result)
      }
      change.onabort = change.onerror = () => {
        base.close()
        reject(change.error)
      }
    }
  })
}

const files = {
  put: (id, blob) => store('readwrite', (box) => box.put(blob, id)),
  get: (id) => store('readonly', (box) => box.get(id)),
  remove: (id) => store('readwrite', (box) => box.delete(id)),
  clear: () => store('readwrite', (box) => box.clear()),
}

/* ---------- Finding a tool ---------- */

let toolList = null

async function loadTools() {
  if (!toolList) toolList = (await (await fetch(chrome.runtime.getURL('tools.json'))).json()).tools
  return toolList
}

const hindi = () => chrome.i18n.getUILanguage().toLowerCase().startsWith('hi')
const toolTitle = (tool) => (hindi() && tool.hi) || tool.title

const words = (text) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)

/** Every word has to be found somewhere. A word in the title counts most. */
function scoreTool(tool, wanted) {
  const title = words(`${tool.title} ${tool.hi || ''}`)
  const others = words(tool.words)
  let total = 0
  for (const word of wanted) {
    if (title.includes(word)) total += 10
    else if (title.some((entry) => entry.startsWith(word))) total += 7
    else if (others.includes(word)) total += 5
    else if (others.some((entry) => entry.startsWith(word))) total += 3
    else return 0
  }
  return total - title.length / 10
}

async function findTools(query, limit = 8) {
  const wanted = words(query)
  if (!wanted.length) return []
  return (await loadTools())
    .map((tool) => ({ tool, score: scoreTool(tool, wanted) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.tool)
}
